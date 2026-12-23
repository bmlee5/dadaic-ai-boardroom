// Replies in progress: nothing saved meanwhile is lost, Stop keeps partial text, failures are honest.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './helpers.js';

const TIMEOUT = { timeout: 15_000 };
let app;
before(async () => { app = await startApp(); });
after(async () => { await app?.stop(); });

const chat = (session, mode, extra = {}, options) =>
  app.stream(`/api/sessions/${session.id}/chat`, { prompt: 'question', mode, ...extra }, options);
const stop = (runId) => app.api(`/api/runs/${runId}/stop`, 'POST');

for (const mode of ['sequential', 'parallel', 'orchestrator']) {
  test(`${mode}: a rename and an attachment made during a reply are kept`, TIMEOUT, async () => {
    const session = await app.createSession(`Before ${mode}`, ['ok', 'ok']);
    const run = chat(session, mode);
    await run.waitFor(mode === 'orchestrator' ? 'council_seat_delta' : 'seat_delta');
    await app.api(`/api/sessions/${session.id}`, 'PATCH', { title: `After ${mode}` });
    await app.api(`/api/sessions/${session.id}/context`, 'POST', { type: 'note', name: 'n', content: 'keep me' });
    const events = await run.done;

    const saved = await app.getSession(session.id);
    assert.equal(saved.title, `After ${mode}`);
    assert.equal(saved.contexts.length, 1);
    assert.equal(saved.messages.length, mode === 'orchestrator' ? 2 : 3);
    assert.deepEqual(
      app.transcripts().filter((f) => f.endsWith(`_${session.id.slice(-6)}.md`)),
      [saved.transcriptFilename],
      'no stray transcript is left behind'
    );
    assert.equal(events.at(-1).data.totals.totalTokens, saved.totals.totalTokens);
  });
}

test('debate: a rename made during a reply is kept', TIMEOUT, async () => {
  const session = await app.createSession('Before debate', ['ok']);
  await chat(session, 'sequential').done;
  const run = app.stream(`/api/sessions/${session.id}/debate`, { rounds: 1 });
  await run.waitFor('seat_delta');
  await app.api(`/api/sessions/${session.id}`, 'PATCH', { title: 'After debate' });
  await run.done;
  const saved = await app.getSession(session.id);
  assert.equal(saved.title, 'After debate');
  assert.equal(saved.messages.length, 3);
});

test('compress: a rename made during compression is kept', TIMEOUT, async () => {
  const session = await app.createSession('Before compress', ['ok']);
  await chat(session, 'sequential').done;
  await chat(session, 'sequential').done;
  const callsBefore = app.providerCalls().length;
  const compressing = app.api(`/api/sessions/${session.id}/compress`, 'POST');
  while (app.providerCalls().length === callsBefore) await new Promise((r) => setTimeout(r, 10));
  await app.api(`/api/sessions/${session.id}`, 'PATCH', { title: 'After compress' });
  assert.equal((await compressing).status, 200);
  const saved = await app.getSession(session.id);
  assert.equal(saved.title, 'After compress');
  assert.equal(saved.rollingSummary, 'full answer');
  assert.equal(saved.summarizedUpToIndex, 2);
});

test('two messages sent at once are both saved with their replies', TIMEOUT, async () => {
  const session = await app.createSession('Two tabs', ['ok']);
  await Promise.all([chat(session, 'sequential').done, chat(session, 'sequential').done]);
  const roles = (await app.getSession(session.id)).messages.map((m) => m.role).sort();
  assert.deepEqual(roles, ['assistant', 'assistant', 'user', 'user']);
});

test('a session deleted during a reply stays deleted', TIMEOUT, async () => {
  const session = await app.createSession('Deleted', ['ok', 'ok']);
  const run = chat(session, 'sequential');
  await run.waitFor('seat_delta');
  await app.api(`/api/sessions/${session.id}`, 'DELETE');
  await run.done;
  assert.equal((await app.api(`/api/sessions/${session.id}`)).status, 404);
});

test('an untitled session is named after the first message', TIMEOUT, async () => {
  const session = await app.createSession('', ['ok']);
  await chat(session, 'sequential').done;
  assert.equal((await app.getSession(session.id)).title, 'question');
});

for (const mode of ['sequential', 'parallel']) {
  test(`${mode}: Stop saves the partial reply and sends it back`, TIMEOUT, async () => {
    const session = await app.createSession(`Stop ${mode}`, ['slow']);
    const runId = `stop-run-${mode}`;
    const run = chat(session, mode, { runId });
    await run.waitFor('seat_delta');
    assert.equal((await stop(runId)).status, 200);
    const done = await run.waitFor('seat_done');
    assert.equal(done.message.stopped, true);
    await run.done;
    const last = (await app.getSession(session.id)).messages.at(-1);
    assert.equal(last.content, 'partial answer');
    assert.equal(last.stopped, true);
    assert.equal((await stop(runId)).status, 404, 'the finished run is forgotten');
  });
}

test('debate: Stop saves the partial reply', TIMEOUT, async () => {
  const session = await app.createSession('Stop debate', ['ok']);
  await chat(session, 'sequential').done;
  await app.api(`/api/sessions/${session.id}/seats/seat1`, 'PATCH', { model: 'slow' });
  const run = app.stream(`/api/sessions/${session.id}/debate`, { rounds: 2, runId: 'stop-debate' });
  await run.waitFor('seat_delta');
  await stop('stop-debate');
  await run.done;
  const { messages } = await app.getSession(session.id);
  assert.equal(messages.length, 3, 'round 2 does not start');
  assert.equal(messages[2].content, 'partial answer');
  assert.equal(messages[2].stopped, true);
});

test('closing the page also keeps the partial reply', TIMEOUT, async () => {
  const session = await app.createSession('Closed page', ['slow']);
  const page = new AbortController();
  const run = chat(session, 'sequential', {}, { signal: page.signal });
  await run.waitFor('seat_delta');
  page.abort();
  await run.done;
  let saved;
  do {
    await new Promise((r) => setTimeout(r, 20));
    saved = await app.getSession(session.id);
  } while (saved.messages.length < 2); // The test timeout catches a reply that is never saved
  assert.equal(saved.messages[1].content, 'partial answer');
});

test('Stop before any text saves only the question', TIMEOUT, async () => {
  const session = await app.createSession('Stop early', ['silent']);
  const run = chat(session, 'sequential', { runId: 'stop-early' });
  await run.waitFor('seat_start');
  await stop('stop-early');
  const error = await run.waitFor('seat_error');
  assert.equal(error.aborted, true);
  await run.done;
  assert.equal((await app.getSession(session.id)).messages.length, 1);
});

test('orchestrator: Stop during the specialists keeps their notes and skips the Chair', TIMEOUT, async () => {
  const session = await app.createSession('Stop council', ['ok', 'slow']);
  const callsBefore = app.providerCalls().length;
  const run = chat(session, 'orchestrator', { runId: 'stop-council' });
  await run.waitFor('council_seat_done');
  await stop('stop-council');
  await run.done;
  const last = (await app.getSession(session.id)).messages.at(-1);
  assert.equal(last.stopped, true);
  assert.deepEqual(last.councilReports.map((r) => r.content), ['full answer', 'partial answer']);
  assert.equal(last.usage.totalTokens, 14);
  assert.equal(app.providerCalls().length - callsBefore, 2);
});

test('orchestrator: Stop during the Chair keeps the partial report', TIMEOUT, async () => {
  const session = await app.createSession('Stop chair', ['ok']);
  await app.api(`/api/sessions/${session.id}`, 'PATCH', {
    orchestrator: { providerKey: 'chatgpt', model: 'partial-chair' },
  });
  const run = chat(session, 'orchestrator', { runId: 'stop-chair' });
  await run.waitFor('seat_delta');
  await stop('stop-chair');
  await run.done;
  const last = (await app.getSession(session.id)).messages.at(-1);
  assert.equal(last.content, 'chair');
  assert.equal(last.stopped, true);
  assert.equal(last.councilReports.length, 1);
});

test('orchestrator: the Chair does not run when every specialist fails', TIMEOUT, async () => {
  const session = await app.createSession('All fail', ['bad', 'bad']);
  const callsBefore = app.providerCalls().length;
  const run = chat(session, 'orchestrator');
  const error = await run.waitFor('seat_error');
  assert.match(error.error, /every specialist failed.*Seat1.*Seat2/);
  await run.done;
  assert.equal(app.providerCalls().length - callsBefore, 2);
  assert.equal((await app.getSession(session.id)).messages.length, 1);
});

test('orchestrator: the Chair still reports when only some specialists fail', TIMEOUT, async () => {
  const session = await app.createSession('Some fail', ['bad', 'ok']);
  await chat(session, 'orchestrator').done;
  const last = (await app.getSession(session.id)).messages.at(-1);
  assert.equal(last.content, 'full answer');
  assert.equal(last.councilReports.length, 1);
});
