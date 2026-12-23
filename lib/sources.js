// Web sources. Each source keeps one number for the whole session. AIs only read and write the
// number, like [3]; the app fills in the address, so an AI can never alter or invent a link.

const CODE = /(```[\s\S]*?```|`[^`\n]*`)/;
const URL_PATTERN = /https?:\/\/[^\s()<>[\]"'`*]+/g;

function outsideCode(text, fn) {
  return String(text || '').split(CODE).map((part, i) => (i % 2 ? part : fn(part))).join('');
}

const trimUrl = (url) => url.replace(/[.,;:!?]+$/, '');

export function cleanUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    // Characters that would end a Markdown link early
    return parsed.href.replace(/[()<>[\]"'`*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  } catch {
    return '';
  }
}

/** Find or add a source, and return it. n is a preferred number, used only if it is free. */
export function addSource(sources, { url, title, n }) {
  const existing = sources.find((s) => s.url === url);
  if (existing) return existing;
  const isFree = Number.isInteger(n) && n > 0 && !sources.some((s) => s.n === n);
  const source = {
    n: isFree ? n : Math.max(0, ...sources.map((s) => s.n)) + 1,
    url,
    title: String(title || '').replace(/[[\]\\`*_<>\s]+/g, ' ').trim().slice(0, 100) || new URL(url).hostname,
  };
  sources.push(source);
  return source;
}

/** Every source found so far in a session, with its number. */
export function collectSources(messages) {
  const sources = [];
  for (const msg of messages || []) {
    for (const step of [msg.webResearch, msg.factCheck]) {
      // Sources saved before numbers were permanent are numbered by position
      (step?.sources || []).forEach((s, i) => addSource(sources, { ...s, n: s.n ?? i + 1 }));
    }
  }
  return sources;
}

/** For prompts: turn saved links [[3]](address) back into plain numbers. */
export function toNumbers(text, sources) {
  return String(text || '').replace(/\[\[\d+\]\]\((https?:[^)\s]+)\)/g, (link, url) => {
    const source = sources.find((s) => s.url === url);
    return source ? `[${source.n}]` : link;
  });
}

/** For display: turn numbers into links. An address the AI wrote next to a number is replaced. */
export function toLinks(text, sources) {
  const byNumber = new Map(sources.map((s) => [s.n, s]));
  const link = (n) => (byNumber.has(n) ? `[[${n}]](${byNumber.get(n).url})` : `[${n}]`);
  return outsideCode(text, (part) => part
    .replace(/\[?\[(\d{1,3})\]\]?\(https?:[^)\s]*\)/g, (m, n) => (byNumber.has(Number(n)) ? `[${n}]` : m))
    .replace(/\[\[(\d{1,3})\]\](?!\()/g, '[$1]')
    .replace(/(?<!\[)\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\](?![\](])/g, (m, list) => {
      const numbers = list.split(',').map(Number);
      return numbers.some((n) => byNumber.has(n)) ? numbers.map(link).join(' ') : m;
    }));
}

/** Remove web addresses that are neither a source nor in the material the AI was given. */
export function removeUnknownLinks(text, sources, material = '') {
  const known = new Set([
    ...sources.map((s) => trimUrl(s.url)),
    ...(String(material).match(URL_PATTERN) || []).map(trimUrl),
  ]);
  return outsideCode(text, (part) => part
    .replace(/\[([^\]]+)\]\((https?:[^)\s]*)\)/g, (m, label, url) => (known.has(trimUrl(url)) ? m : label))
    .replace(URL_PATTERN, (url) => (known.has(trimUrl(url)) ? url : '(link removed: not a checked source)')));
}

/** Everything an AI's reply needs before it is saved. */
export function finalizeLinks(text, sources, material) {
  // Numbers first: an altered address next to a known number is corrected, not removed
  return removeUnknownLinks(toLinks(text, sources), sources, material);
}
