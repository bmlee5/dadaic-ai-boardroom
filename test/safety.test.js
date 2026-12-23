// Who may call the app, which files it may read, and that keys never leave the server.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './helpers.js';

const TIMEOUT = { timeout: 15_000 };
let app;
before(async () => { app = await startApp(); });
after(async () => { await app?.stop(); });

test('the app answers its own pages', TIMEOUT, async () => {
  for (const name of ['127.0.0.1', 'localhost']) {
    const Host = `${name}:${app.port}`;
    assert.equal(await app.raw('GET', '/', { Host }), 200);
    assert.equal(await app.raw('GET', '/vendor/marked.esm.js', { Host }), 200);
    assert.equal(await app.raw('GET', '/vendor/purify.es.mjs', { Host }), 200);
    assert.equal(await app.raw('GET', '/api/sessions', { Host, Origin: `http://${Host}` }), 200);
  }
});

test('requests addressed to another hostname are blocked', TIMEOUT, async () => {
  for (const Host of [`evil.example:${app.port}`, `127.0.0.1.evil.example:${app.port}`, '127.0.0.1:1', '127.0.0.1']) {
    assert.equal(await app.raw('GET', '/api/sessions', { Host }), 403, Host);
    assert.equal(await app.raw('GET', '/', { Host }), 403, Host);
  }
});

test('requests sent by other sites are blocked, including paid ones', TIMEOUT, async () => {
  const session = await app.createSession('Target', ['ok']);
  const Host = `127.0.0.1:${app.port}`;
  for (const Origin of ['https://evil.example', 'null', 'http://127.0.0.1:1', `http://localhost:${app.port}`]) {
    const status = await app.raw('POST', `/api/sessions/${session.id}/compress`, {
      Host, Origin, 'Content-Type': 'text/plain', 'Content-Length': '0',
    });
    assert.equal(status, 403, Origin);
  }
});

test('secret files and paths outside the workspace cannot be attached', TIMEOUT, async () => {
  const session = await app.createSession('Files', ['ok']);
  const paths = [
    '../outside.md',
    'DADAIC Projects/../../outside.md',
    'C:/Windows/win.ini',
    '.env',
    'x/.env.local',
    'x/API-key.txt',
    'x/client_secret.json',
    'DADAIC Projects/AI Boardroom/data/sessions/a.json',
    'x/node_modules/a.js',
  ];
  for (const relativePath of paths) {
    const { status, data } = await app.api(`/api/sessions/${session.id}/context`, 'POST', {
      type: 'workspace-file', relativePath,
    });
    assert.equal(status, 400, relativePath);
    assert.notEqual(data.error, 'File not found', `${relativePath} must be refused, not looked up`);
  }
});

test('API keys are only ever returned masked', TIMEOUT, async () => {
  const { data } = await app.api('/api/config');
  assert.equal(data.keyStatus.chatgpt.hasKey, true);
  assert.ok(!JSON.stringify(data).includes('fake-key'));
});

test('every built-in team uses models offered in the model list', TIMEOUT, async () => {
  const { providers, seats } = (await app.api('/api/config')).data;
  const { domains } = (await app.api('/api/domains')).data;
  const offered = new Map(providers.map((p) => [p.id, p.modelPresets]));
  for (const p of providers) assert.ok(p.modelPresets.includes(p.defaultModel), p.id);
  for (const seat of [...seats, ...domains.flatMap((d) => d.seats)]) {
    assert.ok(offered.get(seat.providerKey).includes(seat.model), `${seat.name}: ${seat.model}`);
  }
});
