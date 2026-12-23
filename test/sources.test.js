// Source numbers and links: the AI writes numbers, the app writes addresses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addSource, cleanUrl, collectSources, finalizeLinks, toLinks, toNumbers } from '../lib/sources.js';

const A = 'https://a.example/q3';
const B = 'https://b.example/';
const sources = [{ n: 1, url: A, title: 'A' }, { n: 2, url: B, title: 'B' }];

test('numbers become links, in any common form', () => {
  assert.equal(toLinks('up 5% [1].', sources), `up 5% [[1]](${A}).`);
  assert.equal(toLinks('[1][2]', sources), `[[1]](${A})[[2]](${B})`);
  assert.equal(toLinks('[1, 2]', sources), `[[1]](${A}) [[2]](${B})`);
  assert.equal(toLinks('[[1]]', sources), `[[1]](${A})`);
});

test('an address the AI changed is replaced by the real one', () => {
  assert.equal(toLinks('x [[1]](https://a.example/00q3)', sources), `x [[1]](${A})`);
  assert.equal(toLinks('x [1](https://evil.example/)', sources), `x [[1]](${A})`);
});

test('linking twice changes nothing, and numbers survive the round trip', () => {
  const once = toLinks('a [1] b [2]', sources);
  assert.equal(toLinks(once, sources), once);
  assert.equal(toNumbers(once, sources), 'a [1] b [2]');
});

test('unknown numbers, code and other brackets are left alone', () => {
  for (const text of ['[9]', '`list[1]`', '```\nlist[1]\n```', '[2026]', '[Recommended]', '- [ ] task']) {
    assert.equal(toLinks(text, sources), text);
  }
});

test('made-up addresses are removed; ones the AI was given are kept', () => {
  const material = 'The user wrote https://dadaic.com/page.';
  assert.equal(finalizeLinks('see [this](https://made-up.example/x)', sources, material), 'see this');
  assert.equal(finalizeLinks('see https://made-up.example/x.', sources, material), 'see (link removed: not a checked source)');
  assert.equal(finalizeLinks('see https://dadaic.com/page.', sources, material), 'see https://dadaic.com/page.');
  assert.equal(finalizeLinks('run `curl http://localhost:3000`', sources, material), 'run `curl http://localhost:3000`');
  assert.equal(finalizeLinks('ok [1]', sources, material), `ok [[1]](${A})`);
});

test('unsafe and link-breaking addresses are handled', () => {
  assert.equal(cleanUrl('javascript:alert(1)'), '');
  assert.equal(cleanUrl('not a url'), '');
  assert.equal(cleanUrl('https://a.example/x_(y)'), 'https://a.example/x_%28y%29');
});

test('a source keeps its number for the whole session', () => {
  const messages = [
    { factCheck: { sources: [{ url: A, title: 'A' }, { url: B, title: 'B' }] } }, // Saved before numbers existed
    { webResearch: { sources: [{ n: 3, url: 'https://c.example/', title: 'C' }, { n: 1, url: A, title: 'A' }] } },
  ];
  const found = collectSources(messages);
  assert.deepEqual(found.map((s) => [s.n, s.url]), [[1, A], [2, B], [3, 'https://c.example/']]);
  assert.equal(addSource(found, { url: B }).n, 2);
  assert.equal(addSource(found, { url: 'https://d.example/' }).n, 4);
});
