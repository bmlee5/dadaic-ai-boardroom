// Loaded into the test server with --import. Replaces fetch so no request can leave this machine.
// The seat's model name picks the behavior: "ok", "slow" (never finishes), "silent" (never
// starts), "bad" (HTTP 500) or "partial-NAME" (like slow, but writes NAME).
import fs from 'node:fs';

const encoder = new TextEncoder();
const chunk = (data) => encoder.encode(`data: ${JSON.stringify(data)}\n\n`);
const textChunk = (content) => chunk({ choices: [{ delta: { content } }] });

globalThis.fetch = async (_url, { body, signal } = {}) => {
  const { model, messages } = JSON.parse(body);
  fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ model, messages })}\n`);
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
