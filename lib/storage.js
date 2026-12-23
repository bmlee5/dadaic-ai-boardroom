import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DATA_DIR,
  PLANS_DIR,
  PROJECTS_DIR,
  SESSIONS_DIR,
  TRANSCRIPTS_DIR,
  getSeats,
  normalizeSeat,
} from './config.js';
import { getDomainById } from './domains.js';
import {
  MAX_CONTEXT_FILE_CHARS,
  MAX_SESSION_CONTEXT_CHARS,
  readWorkspaceFile,
} from './workspace.js';

const SESSION_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const PLAN_FILENAME_RE = /^[a-zA-Z0-9._-]+\.md$/;
const TRANSCRIPT_FILENAME_RE = /^[a-zA-Z0-9._-]+\.md$/;

export function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  fs.mkdirSync(PLANS_DIR, { recursive: true });
  fs.mkdirSync(TRANSCRIPTS_DIR, { recursive: true });
}

function assertContained(baseDir, targetPath, label) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  const rel = path.relative(resolvedBase, resolvedTarget);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Invalid ${label} path`);
  }
  return resolvedTarget;
}

function getSessionPath(id) {
  if (typeof id !== 'string' || !SESSION_ID_RE.test(id)) {
    throw new Error('Invalid session ID');
  }
  return assertContained(SESSIONS_DIR, path.join(SESSIONS_DIR, `${id}.json`), 'session');
}

function getPlanPath(filename) {
  if (
    typeof filename !== 'string' ||
    !PLAN_FILENAME_RE.test(filename) ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\')
  ) {
    throw new Error('Invalid plan filename');
  }
  return assertContained(PLANS_DIR, path.join(PLANS_DIR, filename), 'plan');
}

function getTranscriptPath(filename) {
  if (
    typeof filename !== 'string' ||
    !TRANSCRIPT_FILENAME_RE.test(filename) ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\')
  ) {
    throw new Error('Invalid transcript filename');
  }
  return assertContained(TRANSCRIPTS_DIR, path.join(TRANSCRIPTS_DIR, filename), 'transcript');
}

export function normalizeSessionSeats(rawSeats) {
  if (!Array.isArray(rawSeats) || rawSeats.length === 0) {
    throw new Error('At least one seat is required');
  }
  if (rawSeats.length > 20) {
    throw new Error('Maximum of 20 seats allowed per session');
  }
  const usedIds = new Set();
  return rawSeats.map((raw, idx) => {
    const seat = normalizeSeat(raw, idx);
    let candidateId = seat.id;
    let counter = 2;
    while (usedIds.has(candidateId)) {
      candidateId = `${seat.id.slice(0, 44)}-${counter}`;
      counter += 1;
    }
    usedIds.add(candidateId);
    return { ...seat, id: candidateId };
  });
}

function buildPersistableSeats(seats) {
  return seats.map((s) => ({
    id: s.id,
    providerKey: s.providerKey,
    name: s.name,
    enabled: s.enabled,
    color: s.color,
    model: s.model,
    role: s.role,
    systemPrompt: s.systemPrompt,
    baseUrl: s.baseUrl,
  }));
}

function buildTranscriptFilename(session) {
  const created = session?.createdAt ? new Date(session.createdAt) : new Date();
  const validDate = Number.isNaN(created.getTime()) ? new Date() : created;
  const datePrefix = `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, '0')}-${String(validDate.getDate()).padStart(2, '0')}`;
  const slug = slugify(session?.title, 'session');
  const suffix = String(session?.id || '000000').slice(-6);
  return `${datePrefix}_${slug}_${suffix}.md`;
}

export function computeContextChars(contexts) {
  if (!Array.isArray(contexts)) return 0;
  return contexts.reduce((sum, item) => sum + Number(item?.charCount || String(item?.content || '').length), 0);
}

function statusTag(item) {
  if (item.stopped) return ' ⚠️ [Stopped]';
  return item.truncated ? ' ⚠️ [Truncated]' : '';
}

export function formatSessionMarkdown(session) {
  const totals = computeSessionTotals(session);
  const title = String(session?.title || 'Untitled Session').trim();
  const created = session?.createdAt || '';
  const updated = session?.updatedAt || created;
  const domainLabel = session?.domainLabel || 'Online Business & Startup';
  const contextNames = Array.isArray(session?.contexts) && session.contexts.length > 0
    ? session.contexts.map((c) => c.relativePath || c.name).join(', ')
    : '';

  const lines = [
    `# ${title}`,
    '',
    `- **Session ID:** \`${session?.id || ''}\``,
    `- **Domain:** ${domainLabel}`,
  ];
  if (contextNames) {
    lines.push(`- **Attached Context:** ${contextNames}`);
  }
  lines.push(
    `- **Created:** ${created}`,
    `- **Updated:** ${updated}`,
    `- **Total Tokens:** ${totals.totalTokens.toLocaleString()} (in: ${totals.inputTokens.toLocaleString()}, out: ${totals.outputTokens.toLocaleString()})`,
    '',
    '---',
    ''
  );

  const messages = Array.isArray(session?.messages) ? session.messages : [];
  if (messages.length === 0) {
    lines.push('_No messages yet._', '');
    return lines.join('\n');
  }

  messages.forEach((msg, index) => {
    if (msg.role === 'user') {
      lines.push('## Founder (You)', '', String(msg.content || '').trim());
    } else if (msg.kind === 'orchestrator') {
      const modelTag = msg.model ? ` (${msg.model})` : '';
      const truncTag = statusTag(msg);
      lines.push(`## Orchestrator (Chair)${modelTag}${truncTag}`, '', String(msg.content || '').trim());
      if (Array.isArray(msg.councilReports) && msg.councilReports.length > 0) {
        lines.push(
          '',
          `<details>`,
          `<summary>Specialist Council Deliberations (${msg.councilReports.length} advisors)</summary>`,
          ''
        );
        for (const rep of msg.councilReports) {
          const rRole = rep.seatRole ? ` — ${rep.seatRole}` : '';
          const rModel = rep.model ? ` (${rep.model})` : '';
          const rTrunc = statusTag(rep);
          lines.push(`### ${rep.seatName || rep.seatId}${rRole}${rModel}${rTrunc}`, '', String(rep.content || '').trim(), '');
        }
        lines.push('</details>');
      }
      for (const [label, step] of [['Web Research', msg.webResearch], ['Web Fact-Check', msg.factCheck]]) {
        if (!step) continue;
        lines.push('', `### ${label} (${step.model}, ${step.searches} searches)`, '');
        if (step.status === 'done') lines.push(step.content);
        else lines.push(step.status === 'none' ? '_Nothing to look up._' : `_Failed: ${step.error}_`);
      }
    } else {
      const seatName = msg.seatName || msg.seatId || 'AI';
      const seatRole = msg.seatRole || 'Advisor';
      const modelTag = msg.model ? ` (${msg.model})` : '';
      const debateTag = msg.kind === 'debate' ? ` [Debate Round ${msg.debateRound || 1}]` : '';
      const truncTag = statusTag(msg);
      lines.push(`## ${seatName} — ${seatRole}${modelTag}${debateTag}${truncTag}`, '', String(msg.content || '').trim());
    }
    if (index < messages.length - 1) {
      lines.push('', '---', '');
    } else {
      lines.push('');
    }
  });

  return lines.join('\n');
}

function mirrorSessionTranscript(session) {
  if (!Array.isArray(session?.messages) || session.messages.length === 0) {
    return null;
  }
  ensureDirs();
  const filename = buildTranscriptFilename(session);
  const targetPath = getTranscriptPath(filename);

  if (session.transcriptFilename && session.transcriptFilename !== filename) {
    try {
      const oldPath = getTranscriptPath(session.transcriptFilename);
      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    } catch {
      // Ignore cleanup error for stale filename
    }
  }

  const markdown = formatSessionMarkdown(session);
  fs.writeFileSync(targetPath, markdown, 'utf8');
  session.transcriptFilename = filename;
  return { filename, fullPath: targetPath };
}

function hydrateSession(session) {
  const domain = getDomainById(session.domainId || 'business');
  const rawSeats = Array.isArray(session.seats) && session.seats.length > 0
    ? session.seats
    : getSeats();
  const normalizedSeats = rawSeats.map((s, idx) => normalizeSeat(s, idx));

  const contexts = Array.isArray(session.contexts) ? session.contexts : [];
  let transcriptPath = null;
  if (session.transcriptFilename) {
    try {
      transcriptPath = getTranscriptPath(session.transcriptFilename);
    } catch {
      transcriptPath = null;
    }
  }

  return {
    ...session,
    domainId: session.domainId || domain.id,
    domainLabel: session.domainLabel || domain.name,
    debateGuidance: session.debateGuidance || domain.debateGuidance,
    outputLabel: session.outputLabel || domain.outputLabel,
    synthesisSections: Array.isArray(session.synthesisSections) && session.synthesisSections.length > 0
      ? session.synthesisSections
      : domain.synthesisSections,
    seats: normalizedSeats,
    orchestrator: session.orchestrator && typeof session.orchestrator === 'object'
      ? {
          providerKey: String(session.orchestrator.providerKey || '').trim(),
          model: String(session.orchestrator.model || '').trim(),
        }
      : null,
    // On by default only for investing, where figures from memory do the most harm
    factCheck: typeof session.factCheck === 'boolean' ? session.factCheck : session.domainId === 'investing',
    rollingSummary: typeof session.rollingSummary === 'string' ? session.rollingSummary : '',
    summarizedUpToIndex: Number.isFinite(Number(session.summarizedUpToIndex))
      ? Math.max(0, Math.min(Number(session.summarizedUpToIndex), (session.messages || []).length))
      : 0,
    contexts,
    contextChars: computeContextChars(contexts),
    totals: computeSessionTotals(session),
    transcriptFilename: session.transcriptFilename || null,
    transcriptPath,
  };
}

export function syncAllTranscripts() {
  ensureDirs();
  const files = fs
    .readdirSync(SESSIONS_DIR)
    .filter((f) => f.endsWith('.json'));

  let mirroredCount = 0;
  for (const file of files) {
    try {
      const fullPath = path.join(SESSIONS_DIR, file);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const data = JSON.parse(raw);
      if (!data?.id || !SESSION_ID_RE.test(data.id)) continue;
      if (!Array.isArray(data.messages) || data.messages.length === 0) continue;

      const prevFilename = data.transcriptFilename || null;
      const result = mirrorSessionTranscript(data);
      if (result) {
        mirroredCount += 1;
        if (prevFilename !== data.transcriptFilename) {
          const tempPath = `${fullPath}.tmp`;
          fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
          fs.renameSync(tempPath, fullPath);
        }
      }
    } catch {
      // Skip malformed session file
    }
  }
  return mirroredCount;
}

export function slugify(input, fallback = 'business-plan') {
  const cleaned = String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

function titleToProjectFolderName(title) {
  const cleaned = String(title || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || 'New Project';
}

export function computeSessionTotals(session) {
  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    bySeat: {},
  };
  for (const msg of session.messages || []) {
    if (msg.role !== 'assistant' || !msg.usage) continue;
    const inp = Number(msg.usage.inputTokens || 0);
    const out = Number(msg.usage.outputTokens || 0);
    const tot = Number(msg.usage.totalTokens || inp + out);
    totals.inputTokens += inp;
    totals.outputTokens += out;
    totals.totalTokens += tot;
    if (msg.seatId) {
      totals.bySeat[msg.seatId] = (totals.bySeat[msg.seatId] || 0) + tot;
    }
  }
  return totals;
}

export function listSessions() {
  ensureDirs();
  const files = fs
    .readdirSync(SESSIONS_DIR)
    .filter((f) => f.endsWith('.json'));

  const sessions = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(SESSIONS_DIR, file), 'utf8');
      const data = JSON.parse(raw);
      if (!data?.id || !SESSION_ID_RE.test(data.id)) continue;
      const hydrated = hydrateSession(data);
      sessions.push({
        id: hydrated.id,
        title: hydrated.title || 'Untitled Session',
        domainId: hydrated.domainId,
        domainLabel: hydrated.domainLabel,
        seatCount: hydrated.seats.length,
        contextCount: hydrated.contexts.length,
        createdAt: hydrated.createdAt,
        updatedAt: hydrated.updatedAt || hydrated.createdAt,
        messageCount: Array.isArray(hydrated.messages) ? hydrated.messages.length : 0,
        totals: hydrated.totals,
        transcriptFilename: hydrated.transcriptFilename,
        transcriptPath: hydrated.transcriptPath,
      });
    } catch {
      // Skip malformed session file
    }
  }

  sessions.sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
  return sessions;
}

export function createSession(input = 'New Boardroom Session') {
  ensureDirs();
  const opts = typeof input === 'string' ? { title: input } : (input || {});
  const domain = getDomainById(opts.domainId || 'business');

  const now = new Date().toISOString();
  const id = `sess_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const cleanTitle = String(opts.title || '').trim().slice(0, 120) || 'New Boardroom Session';

  const rawSeats = Array.isArray(opts.seats) && opts.seats.length > 0
    ? opts.seats
    : (domain.seats.length > 0 ? domain.seats : getSeats());
  const normalizedSeats = normalizeSessionSeats(rawSeats);

  const session = {
    id,
    title: cleanTitle,
    domainId: domain.id,
    domainLabel: String(opts.domainLabel || domain.name).trim().slice(0, 80),
    debateGuidance: String(opts.debateGuidance || domain.debateGuidance).trim().slice(0, 600),
    outputLabel: String(opts.outputLabel || domain.outputLabel).trim().slice(0, 40),
    synthesisSections: Array.isArray(opts.synthesisSections) && opts.synthesisSections.length > 0
      ? opts.synthesisSections.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
      : [...domain.synthesisSections],
    seats: buildPersistableSeats(normalizedSeats),
    contexts: [],
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  return saveSession(session);
}

export function getSession(id) {
  ensureDirs();
  const filePath = getSessionPath(id);
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  const session = JSON.parse(raw);
  return hydrateSession(session);
}

export function saveSession(session) {
  ensureDirs();
  const filePath = getSessionPath(session.id);
  session.updatedAt = new Date().toISOString();

  const persistable = {
    id: session.id,
    title: session.title,
    domainId: session.domainId || 'business',
    domainLabel: session.domainLabel || 'Online Business & Startup',
    debateGuidance: session.debateGuidance || '',
    outputLabel: session.outputLabel || 'Approve & Save Plan',
    synthesisSections: Array.isArray(session.synthesisSections) ? session.synthesisSections : undefined,
    seats: Array.isArray(session.seats) && session.seats.length > 0
      ? buildPersistableSeats(session.seats.map((s, idx) => normalizeSeat(s, idx)))
      : undefined,
    orchestrator: session.orchestrator && typeof session.orchestrator === 'object' && session.orchestrator.providerKey
      ? {
          providerKey: String(session.orchestrator.providerKey).trim(),
          model: String(session.orchestrator.model || '').trim(),
        }
      : null,
    factCheck: typeof session.factCheck === 'boolean' ? session.factCheck : undefined,
    rollingSummary: typeof session.rollingSummary === 'string' ? session.rollingSummary : '',
    summarizedUpToIndex: Number.isFinite(Number(session.summarizedUpToIndex))
      ? Math.max(0, Math.floor(Number(session.summarizedUpToIndex)))
      : 0,
    contexts: Array.isArray(session.contexts) ? session.contexts : [],
    transcriptFilename: session.transcriptFilename || undefined,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: Array.isArray(session.messages) ? session.messages : [],
  };

  mirrorSessionTranscript(persistable);

  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(persistable, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
  return hydrateSession(persistable);
}

/**
 * Append messages to the latest copy of a session on disk. Replies take minutes, so callers
 * must not write back the copy they loaded at the start: that would undo any rename,
 * attachment, or message saved in the meantime. Returns null if the session was deleted.
 */
export function appendSessionMessages(id, messages, { titleIfDefault = '' } = {}) {
  const session = getSession(id);
  if (!session) return null;
  const existing = Array.isArray(session.messages) ? session.messages : [];
  if (titleIfDefault && existing.length === 0 && session.title === 'New Boardroom Session') {
    session.title = titleIfDefault;
  }
  session.messages = [...existing, ...messages];
  return saveSession(session);
}

export function updateSession(id, patch = {}) {
  const session = getSession(id);
  if (!session) return null;
  if (typeof patch.title === 'string' && patch.title.trim()) {
    session.title = patch.title.trim().slice(0, 120);
  }
  if (typeof patch.domainLabel === 'string' && patch.domainLabel.trim()) {
    session.domainLabel = patch.domainLabel.trim().slice(0, 80);
  }
  if (typeof patch.debateGuidance === 'string') {
    session.debateGuidance = patch.debateGuidance.trim().slice(0, 600);
  }
  if (typeof patch.outputLabel === 'string' && patch.outputLabel.trim()) {
    session.outputLabel = patch.outputLabel.trim().slice(0, 40);
  }
  if (Array.isArray(patch.synthesisSections) && patch.synthesisSections.length > 0) {
    session.synthesisSections = patch.synthesisSections
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 12);
  }
  if (Array.isArray(patch.seats) && patch.seats.length > 0) {
    session.seats = normalizeSessionSeats(patch.seats);
  }
  if (patch.orchestrator === null) {
    session.orchestrator = null;
  } else if (patch.orchestrator && typeof patch.orchestrator === 'object') {
    session.orchestrator = {
      providerKey: String(patch.orchestrator.providerKey || '').trim(),
      model: String(patch.orchestrator.model || '').trim(),
    };
  }
  if (typeof patch.factCheck === 'boolean') {
    session.factCheck = patch.factCheck;
  }
  if (typeof patch.rollingSummary === 'string') {
    session.rollingSummary = patch.rollingSummary;
  }
  if (Number.isFinite(Number(patch.summarizedUpToIndex))) {
    session.summarizedUpToIndex = Math.max(0, Math.floor(Number(patch.summarizedUpToIndex)));
  }
  return saveSession(session);
}

export function addSessionContext(id, item = {}) {
  const session = getSession(id);
  if (!session) return null;

  const contexts = Array.isArray(session.contexts) ? [...session.contexts] : [];
  let newEntry;

  if (item.type === 'workspace-file') {
    const fileData = readWorkspaceFile(item.relativePath);
    const existingIdx = contexts.findIndex(
      (c) => c.type === 'workspace-file' && c.relativePath === fileData.relativePath
    );
    const otherChars = computeContextChars(
      existingIdx >= 0 ? contexts.filter((_, idx) => idx !== existingIdx) : contexts
    );
    if (otherChars + fileData.charCount > MAX_SESSION_CONTEXT_CHARS) {
      throw new Error(
        `Attaching this file would exceed the ${MAX_SESSION_CONTEXT_CHARS.toLocaleString()}-character session context limit.`
      );
    }
    newEntry = {
      id: existingIdx >= 0 ? contexts[existingIdx].id : `ctx_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
      type: 'workspace-file',
      name: fileData.name,
      relativePath: fileData.relativePath,
      content: fileData.content,
      charCount: fileData.charCount,
      truncated: fileData.truncated,
      addedAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      contexts[existingIdx] = newEntry;
    } else {
      contexts.push(newEntry);
    }
  } else {
    const name = String(item.name || 'Pasted Note').trim().slice(0, 100) || 'Pasted Note';
    let content = String(item.content || '');
    if (!content.trim()) {
      throw new Error('Context content cannot be empty');
    }
    let truncated = false;
    if (content.length > MAX_CONTEXT_FILE_CHARS) {
      content = `${content.slice(0, MAX_CONTEXT_FILE_CHARS)}\n\n[...truncated at ${MAX_CONTEXT_FILE_CHARS.toLocaleString()} characters...]`;
      truncated = true;
    }
    const totalChars = computeContextChars(contexts);
    if (totalChars + content.length > MAX_SESSION_CONTEXT_CHARS) {
      throw new Error(
        `Adding this note would exceed the ${MAX_SESSION_CONTEXT_CHARS.toLocaleString()}-character session context limit.`
      );
    }
    newEntry = {
      id: `ctx_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
      type: item.type === 'upload' ? 'upload' : 'note',
      name,
      content,
      charCount: content.length,
      truncated,
      addedAt: new Date().toISOString(),
    };
    contexts.push(newEntry);
  }

  session.contexts = contexts;
  const saved = saveSession(session);
  return { context: newEntry, session: saved };
}

export function refreshSessionContext(id, contextId) {
  const session = getSession(id);
  if (!session) return null;
  const idx = (session.contexts || []).findIndex((c) => c.id === contextId);
  if (idx === -1) return { notFound: true };
  const target = session.contexts[idx];
  if (target.type !== 'workspace-file' || !target.relativePath) {
    throw new Error('Only workspace files can be refreshed from disk');
  }
  const fileData = readWorkspaceFile(target.relativePath);
  const otherChars = computeContextChars(session.contexts.filter((_, i) => i !== idx));
  if (otherChars + fileData.charCount > MAX_SESSION_CONTEXT_CHARS) {
    throw new Error(
      `Refreshed file exceeds the ${MAX_SESSION_CONTEXT_CHARS.toLocaleString()}-character session context limit.`
    );
  }
  const updated = {
    ...target,
    content: fileData.content,
    charCount: fileData.charCount,
    truncated: fileData.truncated,
    addedAt: new Date().toISOString(),
  };
  session.contexts[idx] = updated;
  const saved = saveSession(session);
  return { context: updated, session: saved };
}

export function removeSessionContext(id, contextId) {
  const session = getSession(id);
  if (!session) return null;
  const before = (session.contexts || []).length;
  session.contexts = (session.contexts || []).filter((c) => c.id !== contextId);
  if (session.contexts.length === before) return { notFound: true };
  const saved = saveSession(session);
  return { session: saved };
}

export function deleteSession(id) {
  ensureDirs();
  const filePath = getSessionPath(id);
  if (!fs.existsSync(filePath)) return false;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(raw);
    if (data?.transcriptFilename) {
      const tPath = getTranscriptPath(data.transcriptFilename);
      if (fs.existsSync(tPath)) {
        fs.unlinkSync(tPath);
      }
    }
  } catch {
    // Ignore transcript cleanup errors
  }
  fs.unlinkSync(filePath);
  return true;
}

export function listPlans() {
  ensureDirs();
  const files = fs
    .readdirSync(PLANS_DIR)
    .filter((f) => f.toLowerCase().endsWith('.md') && PLAN_FILENAME_RE.test(f));

  const plans = [];
  for (const filename of files) {
    try {
      const fullPath = getPlanPath(filename);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      plans.push({
        filename,
        fullPath,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
    } catch {
      // Skip unreadable entry
    }
  }

  plans.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  return plans;
}

export function getPlan(filename) {
  ensureDirs();
  const fullPath = getPlanPath(filename);
  if (!fs.existsSync(fullPath)) return null;
  const stat = fs.statSync(fullPath);
  const content = fs.readFileSync(fullPath, 'utf8');
  const titleGuess =
    content.match(/^#\s+(.+)$/m)?.[1]?.trim() ||
    filename.replace(/^\d{4}-\d{2}-\d{2}_/, '').replace(/\.md$/i, '').replace(/-/g, ' ');
  const suggestedProjectDir = path.join(PROJECTS_DIR, titleToProjectFolderName(titleGuess));
  return {
    filename,
    fullPath,
    title: titleGuess,
    sizeBytes: stat.size,
    modifiedAt: stat.mtime.toISOString(),
    content,
    suggestedProjectDir,
    antigravityPrompt: buildAntigravityPrompt(fullPath, suggestedProjectDir, titleGuess),
  };
}

export function buildAntigravityPrompt(planFullPath, suggestedProjectDir, title) {
  return [
    `Read the approved document at "${planFullPath}".`,
    `If this calls for a brand-new project, create a folder at "${suggestedProjectDir}" (keep existing DADAIC Investment Firm and DADAIC Site files safe unless updating them as planned).`,
    `Review the implementation brief and action steps for "${title}", propose a crisp milestone checklist, and begin executing Phase 1.`,
  ].join('\n');
}

export function savePlan({ title, content, sessionId }) {
  ensureDirs();
  const cleanTitle = String(title || '').trim().slice(0, 120) || 'Boardroom Document';
  const body = String(content || '').trim();
  if (!body) {
    throw new Error('Plan content cannot be empty');
  }

  const now = new Date();
  const datePrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const slug = slugify(cleanTitle, 'document');

  let filename = `${datePrefix}_${slug}.md`;
  let fullPath = getPlanPath(filename);
  let counter = 2;
  while (fs.existsSync(fullPath) && counter < 100) {
    filename = `${datePrefix}_${slug}-${counter}.md`;
    fullPath = getPlanPath(filename);
    counter += 1;
  }

  const headerLines = [
    `<!-- saved-by: DADAIC AI Boardroom | date: ${now.toISOString()}${sessionId ? ` | session: ${sessionId}` : ''} -->`,
    '',
  ];
  const fileContent = body.startsWith('<!--')
    ? `${body}\n`
    : `${headerLines.join('\n')}${body}\n`;

  fs.writeFileSync(fullPath, fileContent, 'utf8');

  const suggestedProjectDir = path.join(PROJECTS_DIR, titleToProjectFolderName(cleanTitle));
  const antigravityPrompt = buildAntigravityPrompt(fullPath, suggestedProjectDir, cleanTitle);

  return {
    filename,
    fullPath,
    title: cleanTitle,
    suggestedProjectDir,
    antigravityPrompt,
    modifiedAt: now.toISOString(),
  };
}
