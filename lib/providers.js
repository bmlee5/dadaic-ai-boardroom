import { GoogleGenAI } from '@google/genai';
import Anthropic from '@anthropic-ai/sdk';

function normalizeUsage(inputTokens = 0, outputTokens = 0, totalTokens = 0) {
  const inp = Number.isFinite(Number(inputTokens)) ? Number(inputTokens) : 0;
  const out = Number.isFinite(Number(outputTokens)) ? Number(outputTokens) : 0;
  const tot = Number.isFinite(Number(totalTokens)) && Number(totalTokens) > 0
    ? Number(totalTokens)
    : inp + out;
  return {
    inputTokens: inp,
    outputTokens: out,
    totalTokens: tot,
  };
}

function isAbortError(err, signal) {
  return (
    Boolean(signal?.aborted) ||
    err?.name === 'AbortError' ||
    err?.name === 'APIUserAbortError' ||
    /abort/i.test(String(err?.message || ''))
  );
}

async function streamGemini({ seat, apiKey, transcriptText, systemPrompt, onDelta, signal }) {
  const ai = new GoogleGenAI({ apiKey });
  const stream = await ai.interactions.create({
    model: seat.model,
    system_instruction: systemPrompt,
    input: transcriptText,
    stream: true,
    store: false,
  });

  let text = '';
  let usage = normalizeUsage();
  let status = '';

  for await (const event of stream) {
    if (signal?.aborted) {
      const abortErr = new Error('Generation stopped by user');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    if (event.event_type === 'step.delta') {
      if (event.delta?.type === 'text') {
        const chunk = event.delta.text ?? '';
        if (chunk) {
          text += chunk;
          onDelta(chunk);
        }
      }
    } else if (event.event_type === 'interaction.completed') {
      status = String(event.interaction?.status || '');
      const u = event.interaction?.usage;
      if (u) {
        usage = normalizeUsage(
          u.total_input_tokens ?? u.initial_input_tokens ?? 0,
          u.total_output_tokens ?? 0,
          u.total_tokens ?? 0
        );
      }
    }
  }

  return { text, usage, truncated: status === 'incomplete' };
}

async function streamAnthropic({ seat, apiKey, transcriptText, systemPrompt, onDelta, signal }) {
  const client = new Anthropic({ apiKey });
  const stream = client.messages.stream(
    {
      model: seat.model,
      max_tokens: 16384,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: transcriptText,
        },
      ],
    },
    signal ? { signal } : undefined
  );

  let text = '';
  stream.on('text', (delta) => {
    if (delta) {
      text += delta;
      onDelta(delta);
    }
  });

  const finalMessage = await stream.finalMessage();
  const usage = normalizeUsage(
    finalMessage?.usage?.input_tokens ?? 0,
    finalMessage?.usage?.output_tokens ?? 0
  );

  return { text, usage, truncated: finalMessage?.stop_reason === 'max_tokens' };
}

async function streamOpenAICompat({ seat, apiKey, transcriptText, systemPrompt, onDelta, signal }) {
  const baseUrl = String(seat.baseUrl || '').replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error(`Base URL is not configured for ${seat.name}`);
  }

  const endpoint = `${baseUrl}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: seat.model,
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: transcriptText },
      ],
    }),
    signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const snippet = errText.slice(0, 400).trim();
    throw new Error(
      `${seat.name} API error (${response.status}): ${snippet || response.statusText}`
    );
  }

  if (!response.body) {
    throw new Error(`${seat.name} returned an empty response stream`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let text = '';
  let usage = normalizeUsage();
  let finishReason = '';

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        const abortErr = new Error('Generation stopped by user');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) continue;
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;

        let payload;
        try {
          payload = JSON.parse(data);
        } catch {
          continue;
        }

        const choice = payload?.choices?.[0];
        const chunk = choice?.delta?.content;
        if (typeof chunk === 'string' && chunk) {
          text += chunk;
          onDelta(chunk);
        }
        if (choice?.finish_reason) {
          finishReason = String(choice.finish_reason);
        }

        if (payload?.usage) {
          usage = normalizeUsage(
            payload.usage.prompt_tokens ?? 0,
            payload.usage.completion_tokens ?? 0,
            payload.usage.total_tokens ?? 0
          );
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return { text, usage, truncated: finishReason === 'length' };
}

function createAbortError() {
  const err = new Error('Generation stopped by user');
  err.name = 'AbortError';
  return err;
}

// Settle as soon as the user stops, even if the provider is slow to notice.
function withAbort(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(createAbortError());
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export async function streamSeatResponse({
  seat,
  apiKey,
  transcriptText,
  systemPrompt,
  onDelta: emitDelta,
  signal,
}) {
  const onDelta = (delta) => {
    if (!signal?.aborted) emitDelta(delta);
  };
  if (signal?.aborted) throw createAbortError();
  if (!apiKey) {
    throw new Error(`No API key configured for ${seat.name} (${seat.envVar})`);
  }

  try {
    if (seat.provider === 'gemini') {
      return await withAbort(streamGemini({ seat, apiKey, transcriptText, systemPrompt, onDelta, signal }), signal);
    }
    if (seat.provider === 'anthropic') {
      return await withAbort(streamAnthropic({ seat, apiKey, transcriptText, systemPrompt, onDelta, signal }), signal);
    }
    if (seat.provider === 'openai-compat') {
      return await withAbort(streamOpenAICompat({ seat, apiKey, transcriptText, systemPrompt, onDelta, signal }), signal);
    }
    throw new Error(`Unsupported provider: ${seat.provider}`);
  } catch (err) {
    if (isAbortError(err, signal)) throw createAbortError();
    throw err;
  }
}
