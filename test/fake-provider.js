// Loaded into the test server with --import. Replaces fetch so no request can leave this machine.
// The seat's model name picks the behavior: "ok", "slow" (never finishes), "silent" (never
// starts), "bad" (HTTP 500), "partial-NAME" (like slow, but writes NAME) or "say:TEXT".
import fs from 'node:fs';

const encoder = new TextEncoder();
const chunk = (data) => encoder.encode(`data: ${JSON.stringify(data)}\n\n`);
const textChunk = (content) => chunk({ choices: [{ delta: { content } }] });

// The web steps' replies. A word in the user's question picks the behavior: "wr-..." for the
// research before the specialists, "fc-..." for the check after them.
const SEARCHED = [
  { type: 'text', text: 'Let me search.' },
  { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'q' } },
  { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [{ type: 'web_search_result', url: 'https://a.example/', title: 'A', encrypted_content: 'x' }] },
];
const cite = (url, title) => ({ type: 'web_search_result_location', url, title, cited_text: 'c', encrypted_index: 'i' });
const VERDICT = [
  { type: 'text', text: '- **Wrong** - ' },
  { type: 'text', text: 'the figure is 42.\n', citations: [cite('https://a.example/x_(y)', 'A [report]'), cite('javascript:alert(1)', 'bad')] },
  { type: 'text', text: '- **Supported** - the date.', citations: [cite('https://b.example/', 'B'), cite('https://a.example/x_(y)', 'A')] },
];

const RESEARCH = [
  { type: 'text', text: '- The current figure is 100 [7]', citations: [cite('https://r.example/report', 'R')] },
];

function webReply(messages, isResearch) {
  const question = messages[0].content.replaceAll(isResearch ? 'wr-' : 'fc-', 'do-');
  const resumed = messages.length > 1;
  const reply = (content, stop_reason = 'end_turn', searches = 0) => Response.json({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'fake', content, stop_reason,
    usage: { input_tokens: 100, output_tokens: 20, server_tool_use: { web_search_requests: searches } },
  });
  if (question.includes('do-reject')) {
    return Response.json({ type: 'error', error: { type: 'invalid_request_error', message: 'web search is not enabled' } }, { status: 400 });
  }
  if (question.includes('do-nothing')) return reply([{ type: 'text', text: 'NOTHING_TO_SEARCH' }]);
  if (question.includes('do-unsourced')) return reply([{ type: 'text', text: '- **Supported** - trust me, see https://made-up.example' }]);
  if (question.includes('do-refusal')) return reply([], 'refusal');
  if (question.includes('do-search-error')) {
    return reply([{ type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: { type: 'web_search_tool_result_error', error_code: 'unavailable' } }, { type: 'text', text: 'No luck.' }]);
  }
  if (question.includes('do-pause') && !resumed) return reply(SEARCHED, 'pause_turn', 1);
  if (question.includes('do-pause')) return reply(isResearch ? RESEARCH : VERDICT, 'end_turn', 0);
  if (question.includes('do-reuse')) {
    return reply([{ type: 'text', text: '- **Wrong** - Seat1 said 5, the research says 100 [1] [9].' }]);
  }
  return reply([...SEARCHED, ...(isResearch ? RESEARCH : VERDICT)], 'end_turn', 1);
}

globalThis.fetch = async (url, { body, signal } = {}) => {
  const { model, messages, tools, system } = JSON.parse(body);
  fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ model, messages, tools, system })}\n`);
  if (String(url).startsWith('https://api.anthropic.com/')) {
    const isResearch = system.startsWith('You are the researcher');
    if (messages[0].content.includes(isResearch ? 'wr-hang' : 'fc-hang')) {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    }
    return webReply(messages, isResearch);
  }
  if (model === 'bad') return new Response('boom', { status: 500 });

  const stream = new ReadableStream({
    async start(controller) {
      signal?.addEventListener('abort', () => {
        try { controller.error(signal.reason); } catch { /* already closed */ }
      });
      if (model === 'silent') return;
      if (model === 'slow' || model.startsWith('partial-')) {
        controller.enqueue(textChunk(model === 'slow' ? 'partial answer' : model.slice(8)));
        return;
      }
      if (model.startsWith('say:')) {
        controller.enqueue(textChunk(model.slice(4)));
        controller.close();
        return;
      }
      controller.enqueue(textChunk('full '));
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (signal?.aborted) return;
      controller.enqueue(textChunk('answer'));
      controller.enqueue(chunk({
        choices: [{ delta: {}, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
      }));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
};
