// Live web facts: research before the specialists, a check after them, real sources, honest failures.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './helpers.js';

const TIMEOUT = { timeout: 15_000 };
const SEARCHER = 'claude-sonnet-5-6';
const R = 'https://r.example/report';
let app;
before(async () => { app = await startApp({ anthropicKey: 'fake-anthropic' }); });
after(async () => { await app?.stop(); });

async function createSession({ on = true, seats = ['ok'], chair = 'ok' } = {}) {
  const session = await app.createSession('Web', seats);
  await app.api(`/api/sessions/${session.id}`, 'PATCH', {
    factCheck: on, orchestrator: { providerKey: 'chatgpt', model: chair },
  });
  return session;
}

// Send one message; return the saved reply and the AI calls it made.
async function ask(session, prompt, mode = 'orchestrator') {
  const callsBefore = app.providerCalls().length;
  const events = await app.stream(`/api/sessions/${session.id}/chat`, { prompt, mode }).done;
  const saved = await app.getSession(session.id);
  return { events, reply: saved.messages.at(-1), calls: app.providerCalls().slice(callsBefore) };
}

test('research runs first and reaches every specialist, then the check, then the Chair', TIMEOUT, async () => {
  const session = await createSession({ seats: ['ok', 'ok'] });
  const { events, reply, calls } = await ask(session, 'my question');
  assert.deepEqual(calls.map((c) => c.model), [SEARCHER, 'ok', 'ok', SEARCHER, 'ok']);
  const [research, seat1, seat2, check, chair] = calls;

  assert.match(research.messages[0].content, /my question/);
  assert.ok(research.tools[0].max_uses + check.tools[0].max_uses <= 7, 'the advertised search limit');
  for (const seat of [seat1, seat2]) {
    assert.match(seat.messages[1].content, /Web Research[\s\S]*The current figure is 100 \[1\]/);
  }
  assert.match(check.messages[0].content, /my question[\s\S]*figure is 100 \[1\][\s\S]*Seat1[\s\S]*full answer/);
  assert.match(chair.messages[0].content, /Using the Web Facts/);
  assert.match(chair.messages[1].content, /figure is 100 \[1\][\s\S]*the figure is 42\. \[2\]/);
  for (const call of calls) assert.doesNotMatch(JSON.stringify(call.messages), /https?:/, 'AIs never see an address');

  assert.equal(reply.webResearch.content, `- The current figure is 100 [[1]](${R})`);
  assert.deepEqual(reply.webResearch.sources, [{ n: 1, url: R, title: 'R' }]);
  assert.equal(reply.factCheck.content, [
    '- **Wrong** - the figure is 42. [[2]](https://a.example/x_%28y%29)',
    '- **Supported** - the date. [[3]](https://b.example/) [[2]](https://a.example/x_%28y%29)',
  ].join('\n'));
  assert.deepEqual(reply.factCheck.sources.map((s) => [s.n, s.title]), [[2, 'A report'], [3, 'B']]);

  assert.equal(reply.usage.totalTokens, 14 * 3 + 120 * 2, 'both searches are in the token counter');
  assert.ok(events.some((e) => e.event === 'web_research_done') && events.some((e) => e.event === 'fact_check_done'));
  const { data } = await app.api(`/api/sessions/${session.id}/transcript`);
  assert.match(data.markdown, /### Web Research \(claude-sonnet-5-6, 1 searches\)[\s\S]*### Web Fact-Check/);
});

test('the app writes the links: changed addresses are fixed and invented ones removed', TIMEOUT, async () => {
  const chair = 'say:Now 100 [1], was 42 [[2]](https://a.example/WRONG). See https://made-up.example/x';
  const { reply } = await ask(await createSession({ seats: ['say:Rose to 100 [1]'], chair }), 'q');
  assert.equal(reply.content,
    `Now 100 [[1]](${R}), was 42 [[2]](https://a.example/x_%28y%29). See (link removed: not a checked source)`);
  assert.equal(reply.councilReports[0].content, `Rose to 100 [[1]](${R})`);
});

test('numbers stay valid in later messages, in every mode', TIMEOUT, async () => {
  const session = await createSession({ chair: 'say:Figure 100 [1]' });
  await ask(session, 'first');
  await app.api(`/api/sessions/${session.id}/seats/seat1`, 'PATCH', { model: 'say:Still 100 [1]' });
  const { reply, calls } = await ask(session, 'second', 'sequential');
  assert.match(calls[0].messages[1].content, /Figure 100 \[1\]/);
  assert.match(calls[0].messages[0].content, /mark web sources/);
  assert.equal(reply.content, `Still 100 [[1]](${R})`);

  await app.stream(`/api/sessions/${session.id}/debate`, { rounds: 1 }).done;
  assert.equal((await app.getSession(session.id)).messages.at(-1).content, `Still 100 [[1]](${R})`);
  const events = await app.stream(`/api/sessions/${session.id}/synthesize`, {}).done;
  assert.equal(events.at(-1).data.content, `Still 100 [[1]](${R})`);

  const third = await ask(session, 'third');
  assert.deepEqual(third.reply.webResearch.sources.map((s) => s.n), [1], 'the same page keeps its number');
});

test('the check may rely on the research without a new search, but not on unknown numbers', TIMEOUT, async () => {
  const { reply } = await ask(await createSession(), 'fc-reuse');
  assert.equal(reply.factCheck.status, 'done');
  assert.equal(reply.factCheck.content, `- **Wrong** - Seat1 said 5, the research says 100 [[1]](${R}).`);
});

for (const [step, field] of [['wr', 'webResearch'], ['fc', 'factCheck']]) {
  test(`${field}: a paused search is continued`, TIMEOUT, async () => {
    const { reply, calls } = await ask(await createSession(), `${step}-pause`);
    const searches = calls.filter((c) => c.model === SEARCHER);
    assert.equal(searches.length, 3);
    const resumed = searches.find((c) => c.messages.length > 1);
    assert.equal(resumed.messages[1].role, 'assistant');
    assert.equal(resumed.messages[1].content[1].type, 'server_tool_use');
    assert.equal(reply[field].status, 'done');
    assert.equal(reply[field].searches, 1);
  });

  for (const [word, reason] of [
    ['reject', /^web search is not enabled$/],
    ['search-error', /unavailable/],
    ['unsourced', /no sources/],
    ['refusal', /declined/],
  ]) {
    test(`${field}: "${word}" is reported as a failure and the report still arrives`, TIMEOUT, async () => {
      const { reply } = await ask(await createSession(), `${step}-${word}`);
      assert.equal(reply.content, 'full answer');
      assert.equal(reply[field].status, 'failed');
      assert.match(reply[field].error, reason);
    });
  }
}

test('everyone is told what was not verified', TIMEOUT, async () => {
  const both = (await ask(await createSession(), 'wr-reject fc-reject')).calls;
  assert.match(both[1].messages[1].content, /Web Research Unavailable/);
  assert.match(both.at(-1).messages[0].content, /Web Facts Unavailable/);
  const checkOnly = (await ask(await createSession(), 'fc-reject')).calls;
  assert.match(checkOnly.at(-1).messages[0].content, /final check of the specialists' own claims failed/);
});

test('nothing to look up is not a failure', TIMEOUT, async () => {
  const { reply, calls } = await ask(await createSession(), 'wr-nothing fc-nothing');
  assert.equal(reply.webResearch.status, 'none');
  assert.equal(reply.factCheck.status, 'none');
  assert.doesNotMatch(calls[1].messages[1].content, /Web Research/);
  assert.doesNotMatch(calls.at(-1).messages[0].content, /Web Facts/);
});

test('Stop during the research ends the run before any specialist is paid for', TIMEOUT, async () => {
  const session = await createSession();
  const callsBefore = app.providerCalls().length;
  const run = app.stream(`/api/sessions/${session.id}/chat`, { prompt: 'wr-hang', mode: 'orchestrator', runId: 'stop-research' });
  await run.waitFor('orchestrator_stage', (d) => d.stage === 'research');
  await app.api('/api/runs/stop-research/stop', 'POST');
  assert.equal((await run.waitFor('seat_error', (d) => d.seatId === 'orchestrator')).aborted, true);
  await run.done;
  assert.ok(!app.providerCalls().slice(callsBefore).some((c) => c.model === 'ok'));
});

test('Stop during the check keeps the notes and research, and skips the Chair', TIMEOUT, async () => {
  const session = await createSession();
  const callsBefore = app.providerCalls().length;
  const run = app.stream(`/api/sessions/${session.id}/chat`, { prompt: 'fc-hang', mode: 'orchestrator', runId: 'stop-check' });
  await run.waitFor('orchestrator_stage', (d) => d.stage === 'fact_check');
  await app.api('/api/runs/stop-check/stop', 'POST');
  await run.done;
  const reply = (await app.getSession(session.id)).messages.at(-1);
  assert.equal(reply.stopped, true);
  assert.equal(reply.councilReports.length, 1);
  assert.equal(reply.webResearch.status, 'done');
  assert.equal(app.providerCalls().slice(callsBefore).filter((c) => c.model === 'ok').length, 1);
});

test('no paid search when it is off or in other modes', TIMEOUT, async () => {
  const runs = [
    await ask(await createSession({ on: false }), 'q'),
    await ask(await createSession(), 'q', 'sequential'),
    await ask(await createSession(), 'q', 'parallel'),
  ];
  for (const { calls } of runs) assert.ok(!calls.some((c) => c.model === SEARCHER));
  const allFailed = await ask(await createSession({ seats: ['bad'] }), 'q');
  assert.equal(allFailed.calls.filter((c) => c.model === SEARCHER).length, 1, 'no check when there is nothing to check');
});

test('it is on by default only for investing sessions, and the choice is remembered', TIMEOUT, async () => {
  const investing = await app.createSession('I', ['ok'], { domainId: 'investing' });
  assert.equal(investing.factCheck, true);
  assert.equal((await app.createSession('B', ['ok'], { domainId: 'business' })).factCheck, false);
  await app.api(`/api/sessions/${investing.id}`, 'PATCH', { factCheck: false });
  await app.api(`/api/sessions/${investing.id}`, 'PATCH', { title: 'Renamed' });
  assert.equal((await app.getSession(investing.id)).factCheck, false);
});

test('without a Claude key nothing is searched', TIMEOUT, async () => {
  const other = await startApp();
  try {
    const session = await other.createSession('No key', ['ok'], { domainId: 'investing' });
    await other.stream(`/api/sessions/${session.id}/chat`, { prompt: 'q', mode: 'orchestrator' }).done;
    const reply = (await other.getSession(session.id)).messages.at(-1);
    assert.equal(reply.content, 'full answer');
    assert.equal(reply.webResearch, undefined);
    assert.equal(reply.factCheck, undefined);
  } finally {
    await other.stop();
  }
});
