// Runs the app from a temporary copy, so real sessions, transcripts, plans and keys are never used.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

export async function startApp({ anthropicKey = '' } = {}) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'boardroom-test-'));
  const appDir = path.join(tempRoot, 'AI Boardroom');
  fs.mkdirSync(appDir);
  // Copy by name: .env and data/ must never be copied.
  for (const item of ['server.js', 'package.json', 'lib', 'public']) {
    fs.cpSync(path.join(APP_DIR, item), path.join(appDir, item), { recursive: true });
  }
  const modulesLink = path.join(appDir, 'node_modules');
  fs.symlinkSync(path.join(APP_DIR, 'node_modules'), modulesLink, 'junction');

  const port = await getFreePort();
  const fakeLog = path.join(tempRoot, 'provider-calls.log');
  fs.writeFileSync(fakeLog, '');
  const fakeProvider = pathToFileURL(path.join(APP_DIR, 'test', 'fake-provider.js')).href;
  const child = spawn(process.execPath, ['--import', fakeProvider, 'server.js'], {
    cwd: appDir,
    env: {
      ...process.env,
      PORT: String(port),
      FAKE_LOG: fakeLog,
      OPENAI_API_KEY: 'fake-key',
      GEMINI_API_KEY: '',
      ANTHROPIC_API_KEY: anthropicKey,
      META_API_KEY: '',
    },
  });
  const exited = new Promise((resolve) => child.once('exit', resolve));

  async function stop() {
    child.kill();
    await exited;
    fs.unlinkSync(modulesLink); // Remove the link itself first, never what it points to
    fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5 });
  }

  let output = '';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Server did not start: ${output}`)), 15_000);
      const onData = (data) => {
        output += data;
        if (output.includes('running at')) {
          clearTimeout(timer);
          resolve();
        }
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.once('exit', () => {
        clearTimeout(timer);
        reject(new Error(`Server exited: ${output}`));
      });
    });
  } catch (err) {
    await stop();
    throw err;
  }

  const base = `http://127.0.0.1:${port}`;

  async function api(route, method = 'GET', body) {
    const resp = await fetch(base + route, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: resp.status, data: await resp.json() };
  }

  return {
    port,
    stop,
    api,
    transcripts: () => fs.readdirSync(path.join(tempRoot, 'Transcripts')),
    providerCalls: () => fs.readFileSync(fakeLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),

    async createSession(title, models, options = {}) {
      const seats = models.map((model, i) => ({
        id: `seat${i + 1}`, name: `Seat${i + 1}`, providerKey: 'chatgpt', model, role: 'Tester', enabled: true,
      }));
      const { data } = await api('/api/sessions', 'POST', { title, seats, ...options });
      return data.session;
    },

    async getSession(id) {
      return (await api(`/api/sessions/${id}`)).data.session;
    },

    // Start a streaming request. waitFor(name) resolves on that event; done resolves with all of them.
    stream(route, body, { signal } = {}) {
      const events = [];
      const waiters = [];
      let closed = false;
      const settle = () => {
        for (const w of [...waiters]) {
          const hit = events.find((e) => e.event === w.name && w.match(e.data));
          if (hit) w.resolve(hit.data);
          else if (closed) w.reject(new Error(`Stream ended without "${w.name}"`));
          else continue;
          waiters.splice(waiters.indexOf(w), 1);
        }
      };
      const done = (async () => {
        try {
          const resp = await fetch(base + route, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal,
          });
          const decoder = new TextDecoder();
          let buffer = '';
          for await (const part of resp.body) {
            buffer += decoder.decode(part, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop();
            for (const block of blocks) {
              const [, event, data] = block.match(/^event: (.+)\ndata: (.+)$/s);
              events.push({ event, data: JSON.parse(data) });
            }
            settle();
          }
        } catch (err) {
          if (!signal?.aborted) throw err;
        } finally {
          closed = true;
          settle();
        }
        return events;
      })();
      return {
        done,
        waitFor: (name, match = () => true) => new Promise((resolve, reject) => {
          waiters.push({ name, match, resolve, reject });
          settle();
        }),
      };
    },

    // Raw request, because fetch does not allow setting the Host header.
    raw(method, route, headers = {}) {
      return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: route, method, headers }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        });
        req.on('error', reject);
        req.end();
      });
    },
  };
}
