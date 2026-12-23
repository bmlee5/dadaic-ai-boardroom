import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express from 'express';
import {
  DEFAULT_BOARDROOM_SKILL,
  ENV_FILE,
  PLANS_DIR,
  PROJECTS_DIR,
  PROVIDER_DEFINITIONS,
  ROOT_DIR,
  TRANSCRIPTS_DIR,
  getApiKey,
  getBoardroomSkill,
  getKeyStatus,
  getProviderDef,
  getSeats,
  normalizeSeat,
  patchSeat,
  saveBoardroomSkill,
  saveSeats,
  updateKeys,
} from './lib/config.js';
import {
  deleteCustomPreset,
  getDomainById,
  listDomains,
  saveCustomPreset,
} from './lib/domains.js';
import {
  MAX_CONTEXT_FILE_CHARS,
  MAX_SESSION_CONTEXT_CHARS,
  WORKSPACE_ROOT,
  listWorkspaceFiles,
} from './lib/workspace.js';
import {
  addSessionContext,
  appendSessionMessages,
  computeSessionTotals,
  createSession,
  deleteSession,
  ensureDirs,
  formatSessionMarkdown,
  getPlan,
  getSession,
  listPlans,
  listSessions,
  normalizeSessionSeats,
  refreshSessionContext,
  removeSessionContext,
  savePlan,
  saveSession,
  slugify,
  syncAllTranscripts,
  updateSession,
} from './lib/storage.js';
import { streamSeatResponse } from './lib/providers.js';
import { collectSources, finalizeLinks, toLinks, toNumbers } from './lib/sources.js';
import {
  WEB_PROVIDER,
  describeForChair,
  describeResearch,
  runFactCheck,
  runWebResearch,
} from './lib/webfacts.js';

dotenv.config({ path: ENV_FILE, quiet: true });
ensureDirs();
syncAllTranscripts();

const app = express();

// Only answer requests addressed to this machine and sent by the app's own pages.
// The Host check blocks DNS rebinding; the Origin check blocks other sites and local apps.
function isOwnRequest(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const match = host.match(/^(?:127\.0\.0\.1|localhost)(?::(\d+))?$/);
  if (!match || Number(match[1] || 80) !== req.socket.localPort) return false;
  const origin = req.headers.origin;
  return !origin || origin.toLowerCase() === `http://${host}`;
}

app.use((req, res, next) => {
  if (isOwnRequest(req)) return next();
  return res.status(403).json({ error: 'Blocked: open the boardroom directly at its local address.' });
});

app.use(express.json({ limit: '5mb' }));

// Disable caching for API responses
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Serve vendor ESM bundles directly from node_modules
app.get('/vendor/marked.esm.js', (_req, res) => {
  res.type('application/javascript');
  res.sendFile(path.join(ROOT_DIR, 'node_modules', 'marked', 'lib', 'marked.esm.js'));
});

app.get('/vendor/purify.es.mjs', (_req, res) => {
  res.type('application/javascript');
  res.sendFile(path.join(ROOT_DIR, 'node_modules', 'dompurify', 'dist', 'purify.es.mjs'));
});

// Static frontend assets
app.use(express.static(path.join(ROOT_DIR, 'public')));

function sendSse(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function initSse(res) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
}

// Replies in progress, keyed by the browser's runId, so Stop can end one and keep its text.
const activeRuns = new Map();

function startRun(req, res) {
  initSse(res);
  const controller = new AbortController();
  const rawId = req.body?.runId;
  const runId = typeof rawId === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(rawId) ? rawId : null;
  if (runId) activeRuns.set(runId, controller);
  res.on('close', () => {
    if (runId) activeRuns.delete(runId);
    if (!res.writableEnded) controller.abort();
  });
  return controller;
}

app.post('/api/runs/:runId/stop', (req, res) => {
  const controller = activeRuns.get(req.params.runId);
  if (!controller) return res.status(404).json({ error: 'That reply has already finished.' });
  controller.abort();
  return res.json({ ok: true });
});

// Keep the run's own copy current for later prompts, and append to the latest saved copy.
function recordMessages(session, messages, controller) {
  session.messages.push(...messages);
  if (!appendSessionMessages(session.id, messages)) controller.abort(); // Session was deleted
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getSessionSeats(session) {
  if (Array.isArray(session?.seats) && session.seats.length > 0) {
    return session.seats.map((s, idx) => normalizeSeat(s, idx));
  }
  return getSeats();
}

function parseMentionedSeatIds(prompt, seats) {
  const matched = [];
  for (const seat of seats) {
    const variants = new Set([
      seat.name.trim(),
      seat.name.replace(/\s+/g, ''),
      seat.id,
    ].filter(Boolean));
    const hit = [...variants].some((variant) => {
      const re = new RegExp(`@${escapeRegex(variant)}(?![a-zA-Z0-9_-])`, 'i');
      return re.test(prompt);
    });
    if (hit) {
      matched.push(seat.id);
    }
  }
  return matched;
}

function resolveTargetSeats({ seats, targetSeatIds, prompt, requireKey = true }) {
  const hasExplicit = Array.isArray(targetSeatIds) && targetSeatIds.length > 0;
  const mentioned = !hasExplicit && prompt ? parseMentionedSeatIds(prompt, seats) : [];

  let candidates;
  if (hasExplicit) {
    const set = new Set(targetSeatIds);
    candidates = seats.filter((s) => set.has(s.id));
  } else if (mentioned.length > 0) {
    const set = new Set(mentioned);
    candidates = seats.filter((s) => set.has(s.id));
  } else {
    candidates = seats.filter((s) => s.enabled);
  }

  if (requireKey) {
    candidates = candidates.filter((s) => Boolean(getApiKey(s.envVar)));
  }

  return { candidates, mentioned };
}

function formatAttachedContexts(contexts) {
  if (!Array.isArray(contexts) || contexts.length === 0) return '';
  const blocks = contexts.map((ctx) => {
    const label = ctx.relativePath || ctx.name || 'Attachment';
    const note = ctx.truncated ? ' (truncated)' : '';
    return `#### File / Note: ${label}${note}\n\`\`\`\n${ctx.content}\n\`\`\``;
  });
  return `## Attached Reference Materials\nUse these attached files/notes directly as shared ground truth for the discussion:\n\n${blocks.join('\n\n')}`;
}

function formatTranscriptMessages(messages, seats, sources) {
  const seatById = new Map(seats.map((s) => [s.id, s]));
  if (!Array.isArray(messages) || messages.length === 0) {
    return 'No prior messages yet.';
  }

  return messages
    .map((msg) => {
      if (msg.role === 'user') {
        return `### User\n${msg.content}`;
      }
      const stoppedNote = msg.stopped ? '\n\n[The user stopped this reply before it was finished.]' : '';
      const content = toNumbers(msg.content, sources);
      if (msg.kind === 'orchestrator') {
        return `### Orchestrator (Chair)\n${content}${stoppedNote}`;
      }
      const seat = seatById.get(msg.seatId);
      const speaker = msg.seatName || seat?.name || msg.seatId || 'AI';
      const role = msg.seatRole || seat?.role || 'Advisor';
      const tag = msg.kind === 'debate' ? ` [Debate Round ${msg.debateRound || 1}]` : '';
      return `### ${speaker} (${role})${tag}\n${content}${stoppedNote}`;
    })
    .join('\n\n---\n\n');
}

function formatCompactTranscript(session, seats) {
  const allMessages = Array.isArray(session?.messages) ? session.messages : [];
  const startIdx =
    session?.rollingSummary && Number(session?.summarizedUpToIndex) > 0
      ? Math.min(Number(session.summarizedUpToIndex), allMessages.length)
      : 0;

  const recentText = formatTranscriptMessages(allMessages.slice(startIdx), seats, collectSources(allMessages));
  if (startIdx > 0 && session.rollingSummary.trim()) {
    return `### Earlier Session Summary (Compressed)\n${session.rollingSummary.trim()}\n\n---\n\n${recentText}`;
  }
  return recentText;
}

function resolveOrchestratorSeat(session) {
  const configured = PROVIDER_DEFINITIONS.filter((p) => Boolean(getApiKey(p.envVar)));
  if (configured.length === 0) return null;

  const override = session?.orchestrator;
  if (override?.providerKey) {
    const prov = configured.find((p) => p.id === override.providerKey);
    if (prov) {
      return normalizeSeat({
        id: 'orchestrator',
        providerKey: prov.id,
        model: override.model || prov.defaultModel,
        name: 'Orchestrator (Chair)',
        role: 'Boardroom Chair',
        color: '#7c3aed',
        enabled: true,
      });
    }
  }

  const gem = configured.find((p) => p.id === 'gemini');
  if (gem) {
    return normalizeSeat({
      id: 'orchestrator',
      providerKey: 'gemini',
      model: gem.modelPresets.includes('gemini-4-neon') ? 'gemini-4-neon' : gem.defaultModel,
      name: 'Orchestrator (Chair)',
      role: 'Boardroom Chair',
      color: '#7c3aed',
      enabled: true,
    });
  }

  const claude = configured.find((p) => p.id === 'claude');
  if (claude) {
    return normalizeSeat({
      id: 'orchestrator',
      providerKey: 'claude',
      model: claude.defaultModel,
      name: 'Orchestrator (Chair)',
      role: 'Boardroom Chair',
      color: '#7c3aed',
      enabled: true,
    });
  }

  const fallback = configured[0];
  return normalizeSeat({
    id: 'orchestrator',
    providerKey: fallback.id,
    model: fallback.defaultModel,
    name: 'Orchestrator (Chair)',
    role: 'Boardroom Chair',
    color: '#7c3aed',
    enabled: true,
  });
}

function sumUsages(items) {
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  for (const u of items) {
    if (!u) continue;
    inputTokens += Number(u.inputTokens || 0);
    outputTokens += Number(u.outputTokens || 0);
    totalTokens += Number(u.totalTokens || 0);
  }
  return { inputTokens, outputTokens, totalTokens: totalTokens || inputTokens + outputTokens };
}

const SOURCE_NUMBER_RULE =
  '- Numbers in brackets like [1] mark web sources. Keep the number next to any sourced figure you reuse, and never write the web address: the app adds the link.';

function buildSeatSystemPrompt(seat, activeSeats, session) {
  const rosterLine = activeSeats
    .map((s) => `- ${s.name}: ${s.role} (${s.model})`)
    .join('\n');
  const domainLine = session?.domainLabel ? `Domain / Track: ${session.domainLabel}` : '';
  const skill = getBoardroomSkill();

  const sections = [
    seat.systemPrompt,
    domainLine ? `\n${domainLine}` : '',
    '',
    'Boardroom Roster:',
    rosterLine,
  ];

  if (skill.enabled && skill.rules) {
    sections.push('', '## Boardroom Operating Rules (Always Follow)', skill.rules);
  }

  sections.push(
    '',
    'Guidelines:',
    `- You are speaking as ${seat.name} (${seat.role}). Do NOT write responses on behalf of other boardroom members or prefix your reply with "### ${seat.name}".`,
    '- Keep your response focused, concrete, and structured with clear markdown bullets or short headings when helpful.',
    '- Match the language the user writes in (e.g., respond in Korean if the user writes in Korean, English if in English) unless asked otherwise.'
  );

  if (collectSources(session?.messages).length > 0) sections.push(SOURCE_NUMBER_RULE);

  return sections.filter(Boolean).join('\n');
}

function buildChatInstruction({ seat, mode, hasPriorAiThisTurn }) {
  if (mode === 'sequential' && hasPriorAiThisTurn) {
    return `Respond to the user's latest message above, and directly engage with the earlier boardroom reply(ies) from this same turn—agree, refine, or push back where warranted.`;
  }
  if (mode === 'parallel') {
    return `Give your independent first take as ${seat.name} (${seat.role}) on the user's latest message above.`;
  }
  return `Respond as ${seat.name} (${seat.role}) to the user's latest message in the boardroom transcript above.`;
}

function buildDebateInstruction({ seat, round, totalRounds, focusPrompt, debateGuidance, includeScorecard }) {
  const defaultFocus = debateGuidance || 'Focus on surfacing hidden trade-offs, challenging weak assumptions, and moving toward a decisive recommendation.';
  const focusLine = focusPrompt && focusPrompt.trim()
    ? `User focus for this debate: "${focusPrompt.trim()}"`
    : defaultFocus;

  const lines = [
    `This is AI-to-AI Debate Round ${round} of ${totalRounds}.`,
    focusLine,
    `Speaking as ${seat.name} (${seat.role}):`,
    '1. Address the other boardroom members directly by name.',
    '2. Point out the 1–2 weakest assumptions, blind spots, or risks in their latest points.',
    '3. Defend or revise your own stance with concrete evidence, examples, or trade-offs.',
    '4. End with a brief "Recommended Decision" or concrete next question for the user.',
  ];

  if (includeScorecard) {
    lines.push(
      '5. On the very last line, include an exact structured summary line:',
      '**Boardroom Scorecard** — Verdict: <1-line stance> | Conviction: <1-10>/10 | Key Condition / Biggest Risk: <1 line>'
    );
  }

  return lines.join('\n');
}

function deriveTitleFromPrompt(prompt) {
  const clean = String(prompt || '')
    .replace(/@\w+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 'New Boardroom Session';
  return clean.length > 52 ? `${clean.slice(0, 49)}...` : clean;
}

function createMsgId(prefix = 'msg') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function extractJsonObject(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model did not return valid JSON.');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

// ---------------------------------------------------------------------------
// Config routes
// ---------------------------------------------------------------------------

app.get('/api/config', (_req, res) => {
  res.json({
    providers: PROVIDER_DEFINITIONS,
    seats: getSeats(),
    boardroomSkill: getBoardroomSkill(),
    defaultBoardroomSkill: DEFAULT_BOARDROOM_SKILL,
    keyStatus: getKeyStatus(),
    plansDir: PLANS_DIR,
    transcriptsDir: TRANSCRIPTS_DIR,
    projectsDir: PROJECTS_DIR,
    workspaceRoot: WORKSPACE_ROOT,
    maxContextFileChars: MAX_CONTEXT_FILE_CHARS,
    maxSessionContextChars: MAX_SESSION_CONTEXT_CHARS,
  });
});

app.put('/api/config/skill', (req, res) => {
  try {
    const boardroomSkill = saveBoardroomSkill(req.body || {});
    res.json({ boardroomSkill });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/config/seats', (req, res) => {
  try {
    const seats = saveSeats(req.body?.seats);
    res.json({ seats, keyStatus: getKeyStatus() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/config/seats/:id', (req, res) => {
  try {
    const result = patchSeat(req.params.id, req.body || {});
    if (!result) return res.status(404).json({ error: 'Seat not found' });
    return res.json({
      seat: result.seat,
      seats: result.seats,
      keyStatus: getKeyStatus(),
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/config/keys', (req, res) => {
  try {
    const keyStatus = updateKeys(req.body?.keys || req.body || {});
    res.json({ keyStatus, seats: getSeats() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Domains & Custom Presets + AI Auto-Build Team
// ---------------------------------------------------------------------------

app.get('/api/domains', (_req, res) => {
  try {
    res.json({ domains: listDomains() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/domains/custom', (req, res) => {
  try {
    const result = saveCustomPreset(req.body || {});
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/domains/custom/:id', (req, res) => {
  try {
    const domains = deleteCustomPreset(req.params.id);
    if (!domains) return res.status(404).json({ error: 'Custom preset not found' });
    return res.json({ ok: true, domains });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/domains/recommend', async (req, res) => {
  const topic = String(req.body?.topic || '').trim();
  if (!topic) {
    return res.status(400).json({ error: 'Please enter a discussion topic first.' });
  }

  const rawCount = Number(req.body?.count ?? 3);
  const count = Math.min(4, Math.max(2, Number.isFinite(rawCount) ? Math.round(rawCount) : 3));

  const configuredProviders = PROVIDER_DEFINITIONS.filter((p) => Boolean(getApiKey(p.envVar)));
  if (configuredProviders.length === 0) {
    return res.status(400).json({
      error: 'No API keys are configured yet. Add a Gemini or Claude key in Settings first.',
    });
  }

  const requestedProv = req.body?.providerKey;
  const hostProvider =
    configuredProviders.find((p) => p.id === requestedProv) ||
    configuredProviders.find((p) => p.id === 'gemini') ||
    configuredProviders.find((p) => p.id === 'claude') ||
    configuredProviders[0];

  const availableCatalog = configuredProviders
    .map((p) => `- providerKey="${p.id}" (${p.label}) | models: ${p.modelPresets.join(', ')}`)
    .join('\n');

  const systemPrompt =
    'You are a boardroom architect. Respond ONLY with a valid JSON object—no markdown prose before or after.';

  const promptText = [
    `Design an optimal ${count}-seat multi-AI discussion committee for the following topic:`,
    `"${topic}"`,
    '',
    'Available configured providers (use ONLY these providerKey values and choose diverse models from their lists):',
    availableCatalog,
    '',
    'Return strict JSON with this exact shape:',
    '{',
    '  "domainLabel": "Short domain label (2-5 words)",',
    '  "suggestedTitle": "Concise session title (3-8 words)",',
    '  "debateGuidance": "1-2 sentences telling agents what to stress-test during debate rounds",',
    '  "outputLabel": "Save <Document Type>",',
    '  "synthesisSections": ["Section 1", "Section 2", "Section 3", "Section 4", "Section 5", "Section 6"],',
    '  "seats": [',
    '    {',
    '      "name": "Short distinctive role name (1-3 words)",',
    '      "providerKey": "one of the configured providerKeys",',
    '      "model": "exact model ID from that provider list",',
    '      "role": "Concise title",',
    '      "color": "#hexcolor",',
    '      "systemPrompt": "Focused 2-4 sentence persona explaining what perspective they champion and what they challenge in others"',
    '    }',
    '  ]',
    '}',
    '',
    `Make sure seats have genuinely contrasting viewpoints (e.g., builder vs. skeptic/critic vs. specialist) and return exactly ${count} seats.`,
  ].join('\n');

  const tempSeat = normalizeSeat({
    id: 'recommender',
    providerKey: hostProvider.id,
    model: hostProvider.defaultModel,
    name: 'Boardroom Architect',
  });

  try {
    const result = await streamSeatResponse({
      seat: tempSeat,
      apiKey: getApiKey(hostProvider.envVar),
      transcriptText: promptText,
      systemPrompt,
      onDelta: () => {},
    });

    const parsed = extractJsonObject(result.text);
    const allowedKeys = new Set(configuredProviders.map((p) => p.id));
    const palette = ['#4f8cff', '#e07a5f', '#10b981', '#8b5cf6', '#d97706', '#dc2626'];

    const rawSeats = Array.isArray(parsed.seats) ? parsed.seats.slice(0, 4) : [];
    if (rawSeats.length === 0) {
      throw new Error('Recommendation returned no seats.');
    }

    const seats = rawSeats.map((s, idx) => {
      const pKey = allowedKeys.has(s.providerKey) ? s.providerKey : hostProvider.id;
      const pDef = getProviderDef(pKey);
      return normalizeSeat({
        id: `seat_${slugify(s.name || `advisor-${idx + 1}`, 'advisor').slice(0, 18)}_${crypto.randomBytes(2).toString('hex')}`,
        providerKey: pKey,
        model: typeof s.model === 'string' && s.model.trim() ? s.model.trim() : pDef.defaultModel,
        name: s.name || `Advisor ${idx + 1}`,
        role: s.role || 'Specialist Advisor',
        color: /^#[0-9a-fA-F]{6}$/.test(String(s.color || '')) ? s.color : palette[idx % palette.length],
        systemPrompt: s.systemPrompt,
        enabled: true,
        baseUrl: pDef.defaultBaseUrl,
      }, idx);
    });

    return res.json({
      recommendation: {
        domainLabel: String(parsed.domainLabel || 'Custom Committee').trim().slice(0, 80),
        suggestedTitle: String(parsed.suggestedTitle || topic).trim().slice(0, 120),
        debateGuidance: String(parsed.debateGuidance || '').trim().slice(0, 500),
        outputLabel: String(parsed.outputLabel || 'Save Decision Brief').trim().slice(0, 40),
        synthesisSections: Array.isArray(parsed.synthesisSections) && parsed.synthesisSections.length > 0
          ? parsed.synthesisSections.map((x) => String(x).trim()).filter(Boolean).slice(0, 10)
          : ['Executive Summary', 'Key Arguments', 'Risks & Trade-Offs', 'Recommended Decision', 'Next Steps'],
        seats,
      },
      generatedBy: `${hostProvider.label} (${tempSeat.model})`,
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to recommend a team.' });
  }
});

// ---------------------------------------------------------------------------
// Workspace Files & Session Context Attachments
// ---------------------------------------------------------------------------

app.get('/api/workspace-files', (req, res) => {
  try {
    const q = String(req.query.q || '');
    const files = listWorkspaceFiles(q, 200);
    res.json({ workspaceRoot: WORKSPACE_ROOT, files });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/context', (req, res) => {
  try {
    const result = addSessionContext(req.params.id, req.body || {});
    if (!result) return res.status(404).json({ error: 'Session not found' });
    return res.status(201).json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/context/:contextId/refresh', (req, res) => {
  try {
    const result = refreshSessionContext(req.params.id, req.params.contextId);
    if (!result) return res.status(404).json({ error: 'Session not found' });
    if (result.notFound) return res.status(404).json({ error: 'Context item not found' });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id/context/:contextId', (req, res) => {
  try {
    const result = removeSessionContext(req.params.id, req.params.contextId);
    if (!result) return res.status(404).json({ error: 'Session not found' });
    if (result.notFound) return res.status(404).json({ error: 'Context item not found' });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Session routes (including session-scoped seats)
// ---------------------------------------------------------------------------

app.get('/api/sessions', (_req, res) => {
  try {
    res.json({ sessions: listSessions() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', (req, res) => {
  try {
    const session = createSession(req.body || {});
    res.status(201).json({ session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/sessions/:id', (req, res) => {
  try {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id', (req, res) => {
  try {
    const session = updateSession(req.params.id, req.body || {});
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/sessions/:id/seats', (req, res) => {
  try {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    session.seats = normalizeSessionSeats(req.body?.seats);
    const saved = saveSession(session);
    return res.json({ session: saved, seats: saved.seats });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id/seats/:seatId', (req, res) => {
  try {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    const seats = getSessionSeats(session);
    const idx = seats.findIndex((s) => s.id === req.params.seatId);
    if (idx === -1) return res.status(404).json({ error: 'Seat not found in this session' });
    seats[idx] = normalizeSeat({ ...seats[idx], ...(req.body || {}), id: seats[idx].id }, idx);
    session.seats = seats;
    const saved = saveSession(session);
    return res.json({ session: saved, seat: saved.seats[idx], seats: saved.seats });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', (req, res) => {
  try {
    const deleted = deleteSession(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Session not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/sessions/:id/transcript', (req, res) => {
  try {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    const markdown = formatSessionMarkdown(session);
    const filename = session.transcriptFilename || `${slugify(session.title, 'transcript')}.md`;

    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(markdown);
    }

    return res.json({
      filename,
      fullPath: session.transcriptPath || null,
      markdown,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Compress Older History into Rolling Summary
// ---------------------------------------------------------------------------

app.post('/api/sessions/:id/compress', async (req, res) => {
  let session;
  try {
    session = getSession(req.params.id);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (!Array.isArray(session.messages) || session.messages.length < 4) {
    return res.status(400).json({ error: 'At least 4 messages are needed before compressing history.' });
  }

  const orchSeat = resolveOrchestratorSeat(session);
  if (!orchSeat) {
    return res.status(400).json({ error: 'No API key configured to run history compression.' });
  }

  const keepRecent = 2;
  const targetIndex = Math.max(1, session.messages.length - keepRecent);
  const startIdx = session.rollingSummary && session.summarizedUpToIndex > 0
    ? Math.min(session.summarizedUpToIndex, targetIndex)
    : 0;

  if (startIdx >= targetIndex) {
    return res.json({
      session,
      compressedCount: 0,
      summaryChars: (session.rollingSummary || '').length,
      message: 'History is already compressed up to the latest 2 messages.',
    });
  }

  const seats = getSessionSeats(session);
  const olderSlice = session.messages.slice(startIdx, targetIndex);
  const inputParts = [];
  if (session.rollingSummary?.trim()) {
    inputParts.push(`## Existing Summary\n${session.rollingSummary.trim()}`, '');
  }
  inputParts.push(
    '## New Messages to Fold Into Summary',
    formatTranscriptMessages(olderSlice, seats, collectSources(session.messages)),
    '',
    '## Task',
    'Produce a compact, factual rolling summary (<= 450 words) capturing: **Goals**, **Locked Decisions**, **Key Numbers / Data / Constraints**, and **Open Questions**. Keep source numbers like [1] next to their figures. Do not repeat fluff or greetings.'
  );

  try {
    const result = await streamSeatResponse({
      seat: orchSeat,
      apiKey: getApiKey(orchSeat.envVar),
      transcriptText: inputParts.join('\n'),
      systemPrompt: 'You are an executive note-taker compressing a multi-AI discussion into a dense, accurate state summary.',
      onDelta: () => {},
    });

    const saved = updateSession(session.id, {
      rollingSummary: result.text.trim(),
      summarizedUpToIndex: targetIndex,
    });
    if (!saved) return res.status(404).json({ error: 'Session not found' });

    return res.json({
      session: saved,
      compressedCount: olderSlice.length,
      summaryChars: saved.rollingSummary.length,
      model: orchSeat.model,
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to compress history.' });
  }
});

// ---------------------------------------------------------------------------
// Streaming Boardroom Chat (Orchestrator, Sequential, or Parallel)
// ---------------------------------------------------------------------------

app.post('/api/sessions/:id/chat', async (req, res) => {
  let session;
  try {
    session = getSession(req.params.id);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const prompt = String(req.body?.prompt || '').trim();
  if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

  const rawMode = req.body?.mode;
  const requestedMode = rawMode === 'parallel'
    ? 'parallel'
    : (rawMode === 'sequential' ? 'sequential' : 'orchestrator');

  const seats = getSessionSeats(session);
  const { candidates, mentioned } = resolveTargetSeats({
    seats,
    targetSeatIds: req.body?.targetSeatIds,
    prompt,
    requireKey: true,
  });

  if (candidates.length === 0) {
    return res.status(400).json({
      error: 'No active AI seats in this session have an API key configured. Open Settings & Keys to add your key or enable a seat.',
    });
  }

  // If user explicitly @mentions specific seat(s) while in Orchestrator mode, answer directly
  const mode = (requestedMode === 'orchestrator' && mentioned.length > 0)
    ? 'sequential'
    : requestedMode;

  const controller = startRun(req, res);

  const userMessage = {
    id: createMsgId('usr'),
    role: 'user',
    content: prompt,
    createdAt: new Date().toISOString(),
  };

  session = appendSessionMessages(session.id, [userMessage], {
    titleIfDefault: deriveTitleFromPrompt(prompt),
  });

  sendSse(res, 'user_saved', {
    message: userMessage,
    sessionTitle: session.title,
    totals: computeSessionTotals(session),
  });

  const contextBlock = formatAttachedContexts(session.contexts);
  // Every web source in this session; the web steps below add to it
  const sources = collectSources(session.messages);

  const runSingleSeat = async (seat, transcriptSessionSnapshot, hasPriorAiThisTurn) => {
    const messageId = createMsgId('ai');
    const apiKey = getApiKey(seat.envVar);
    const systemPrompt = buildSeatSystemPrompt(seat, candidates, session);
    const transcriptParts = [];
    if (contextBlock) transcriptParts.push(contextBlock, '');
    transcriptParts.push(
      '## Boardroom Transcript',
      formatCompactTranscript(transcriptSessionSnapshot, seats),
      '',
      '## Your Turn',
      buildChatInstruction({ seat, mode, hasPriorAiThisTurn })
    );
    const transcriptText = transcriptParts.join('\n');
    let partialText = '';
    const buildMessage = (fields) => ({
      id: messageId,
      role: 'assistant',
      seatId: seat.id,
      seatName: seat.name,
      seatRole: seat.role,
      color: seat.color,
      model: seat.model,
      kind: 'chat',
      mode,
      createdAt: new Date().toISOString(),
      ...fields,
    });

    sendSse(res, 'seat_start', {
      messageId,
      seatId: seat.id,
      seatName: seat.name,
      seatRole: seat.role,
      color: seat.color,
      model: seat.model,
      kind: 'chat',
      mode,
    });

    try {
      const result = await streamSeatResponse({
        seat,
        apiKey,
        transcriptText,
        systemPrompt,
        signal: controller.signal,
        onDelta: (delta) => {
          partialText += delta;
          sendSse(res, 'seat_delta', { messageId, seatId: seat.id, delta });
        },
      });

      const assistantMessage = buildMessage({
        content: toLinks(result.text.trim(), sources),
        truncated: Boolean(result.truncated),
        usage: result.usage,
      });

      sendSse(res, 'seat_done', { message: assistantMessage });
      return { ok: true, message: assistantMessage };
    } catch (err) {
      if (err?.name === 'AbortError') {
        if (partialText.trim()) {
          const stoppedMessage = buildMessage({ content: toLinks(partialText.trim(), sources), stopped: true });
          sendSse(res, 'seat_done', { message: stoppedMessage });
          return { ok: true, aborted: true, message: stoppedMessage };
        }
        sendSse(res, 'seat_error', {
          messageId,
          seatId: seat.id,
          seatName: seat.name,
          aborted: true,
          error: 'Stopped by user.',
        });
        return { ok: false, aborted: true };
      }
      sendSse(res, 'seat_error', {
        messageId,
        seatId: seat.id,
        seatName: seat.name,
        error: err?.message || 'Unknown provider error',
      });
      return { ok: false, error: err?.message };
    }
  };

  if (mode === 'orchestrator') {
    const orchSeat = resolveOrchestratorSeat(session);
    const mainMessageId = createMsgId('orch');
    const skill = getBoardroomSkill();

    const sendCouncilStage = (stage) => sendSse(res, 'orchestrator_stage', {
      messageId: mainMessageId,
      stage,
      seatCount: candidates.length,
      seats: candidates.map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        color: s.color,
        model: s.model,
      })),
    });

    const snapshot = {
      ...session,
      messages: [...session.messages],
    };
    const compactTranscriptText = formatCompactTranscript(snapshot, seats);

    // Optional: look up current facts first, so every specialist starts from the same figures
    const webKey = session.factCheck ? getApiKey(getProviderDef(WEB_PROVIDER).envVar) : '';
    const runWeb = async (step, options) => {
      if (!webKey || controller.signal.aborted) return null;
      try {
        return await step({ apiKey: webKey, sources, signal: controller.signal, ...options });
      } catch {
        return null; // Stopped by the user: the aborted signal is handled below
      }
    };
    const finalize = (text, material) =>
      (webKey ? finalizeLinks(text, sources, material) : toLinks(text, sources));

    if (webKey) sendCouncilStage('research');
    const webResearch = await runWeb(runWebResearch, { conversation: compactTranscriptText });
    if (webResearch) sendSse(res, 'web_research_done', { messageId: mainMessageId, webResearch });
    const researchBlock = describeResearch(webResearch, sources);

    // Stage 1: Parallel concise specialist briefs
    sendCouncilStage('specialists');

    const councilResults = await Promise.allSettled(
      candidates.map(async (seat) => {
        const apiKey = getApiKey(seat.envVar);
        const specialistSystem = buildSeatSystemPrompt(seat, candidates, session);
        const parts = [];
        if (contextBlock) parts.push(contextBlock, '');
        parts.push(
          '## Boardroom Transcript',
          compactTranscriptText,
          '',
          ...(researchBlock ? [researchBlock, ''] : []),
          '## Internal Specialist Brief Directive',
          `Give the Boardroom Orchestrator a concise internal brief from your specialty (${seat.role}).`,
          '- Target <= 220 words, bullet points ONLY.',
          '- Cover your top insights/risks, any micro-call you make autonomously, and 1 concrete recommendation.',
          '- Do NOT write long preambles, repeat basic disclaimers, or paste full HTML/code files.'
        );

        const briefPrompt = parts.join('\n');
        let partialText = '';
        const finishReport = (fields) => {
          const report = {
            seatId: seat.id,
            seatName: seat.name,
            seatRole: seat.role,
            color: seat.color,
            model: seat.model,
            ...fields,
          };
          sendSse(res, 'council_seat_done', { messageId: mainMessageId, report });
          return report;
        };

        sendSse(res, 'council_seat_start', {
          messageId: mainMessageId,
          seatId: seat.id,
          seatName: seat.name,
          seatRole: seat.role,
          color: seat.color,
          model: seat.model,
        });

        try {
          const result = await streamSeatResponse({
            seat,
            apiKey,
            transcriptText: briefPrompt,
            systemPrompt: specialistSystem,
            signal: controller.signal,
            onDelta: (delta) => {
              partialText += delta;
              sendSse(res, 'council_seat_delta', {
                messageId: mainMessageId,
                seatId: seat.id,
                delta,
              });
            },
          });

          return finishReport({
            content: finalize(result.text.trim(), briefPrompt),
            truncated: Boolean(result.truncated),
            usage: result.usage,
          });
        } catch (err) {
          if (err?.name === 'AbortError' && partialText.trim()) {
            return finishReport({ content: finalize(partialText.trim(), briefPrompt), stopped: true });
          }
          sendSse(res, 'council_seat_error', {
            messageId: mainMessageId,
            seatId: seat.id,
            seatName: seat.name,
            aborted: err?.name === 'AbortError',
            error: err?.message || 'Specialist error',
          });
          throw err;
        }
      })
    );

    const councilReports = [];
    const councilFailures = [];
    councilResults.forEach((r, idx) => {
      if (r.status === 'fulfilled' && r.value?.content) {
        councilReports.push(r.value);
      } else {
        const reason = r.status === 'rejected' ? r.reason?.message : 'returned an empty reply';
        councilFailures.push(`${candidates[idx].name}: ${reason || 'unknown error'}`);
      }
    });

    let factCheck = null;
    const finishOrchestrator = (fields) => {
      const message = {
        id: mainMessageId,
        role: 'assistant',
        seatId: 'orchestrator',
        seatName: 'Orchestrator (Chair)',
        seatRole: 'Boardroom Chair',
        color: '#7c3aed',
        model: orchSeat?.model || '',
        kind: 'orchestrator',
        mode: 'orchestrator',
        councilReports,
        ...(webResearch ? { webResearch } : {}),
        ...(factCheck ? { factCheck } : {}),
        createdAt: new Date().toISOString(),
        ...fields,
      };
      if (message.content) recordMessages(session, [message], controller);
      sendSse(res, 'seat_done', { message });
    };
    const sendOrchestratorError = (error, aborted = false) => {
      sendSse(res, 'seat_error', {
        messageId: mainMessageId,
        seatId: 'orchestrator',
        seatName: 'Orchestrator (Chair)',
        aborted,
        error,
      });
    };
    const finishStopped = (partialReport = '') => {
      finishOrchestrator({
        content: partialReport.trim() || '_Stopped before the Chair wrote a report. The notes so far are below._',
        stopped: true,
        usage: sumUsages([webResearch?.usage, ...councilReports.map((r) => r.usage), factCheck?.usage]),
      });
    };

    // Then check what the specialists added from memory
    if (webKey && councilReports.length > 0 && !controller.signal.aborted) {
      sendSse(res, 'orchestrator_stage', { messageId: mainMessageId, stage: 'fact_check' });
      factCheck = await runWeb(runFactCheck, {
        question: prompt, research: webResearch, reports: councilReports,
      });
      if (factCheck) sendSse(res, 'fact_check_done', { messageId: mainMessageId, factCheck });
    }

    if (controller.signal.aborted) {
      if (councilReports.length > 0 || webResearch?.status === 'done') finishStopped();
      else sendOrchestratorError('Stopped by user.', true);
    } else if (councilReports.length === 0) {
      // Never let the Chair write a report with nothing behind it.
      sendOrchestratorError(`No report was written because every specialist failed. ${councilFailures.join(' | ')}`);
    } else if (orchSeat) {
      // Stage 2: Orchestrator Executive Report
      sendSse(res, 'orchestrator_stage', {
        messageId: mainMessageId,
        stage: 'synthesizing',
        orchestratorName: 'Orchestrator (Chair)',
        model: orchSeat.model,
      });

      sendSse(res, 'seat_start', {
        messageId: mainMessageId,
        seatId: 'orchestrator',
        seatName: 'Orchestrator (Chair)',
        seatRole: 'Boardroom Chair',
        color: '#7c3aed',
        model: orchSeat.model,
        kind: 'orchestrator',
        mode: 'orchestrator',
        councilReports,
      });

      const councilBlock = councilReports
        .map((rep) => `#### ${rep.seatName} (${rep.seatRole}, ${rep.model})\n${toNumbers(rep.content, sources)}`)
        .join('\n\n---\n\n');
      const webFacts = describeForChair(webResearch, factCheck, sources);
      let partialReport = '';

      const chairSystem = [
        'You are the Boardroom Orchestrator (Chair / Chief of Staff). Your job is to shield the user from noisy multi-agent transcripts and deliver ONE crisp, decisive Executive Report.',
        session?.domainLabel ? `Domain / Track: ${session.domainLabel}` : '',
        skill.enabled && skill.rules ? `\n## Boardroom Operating Rules\n${skill.rules}` : '',
        '',
        '## Executive Report Structure (Strict)',
        '### Executive Recommendation',
        '- 4 to 7 tight bullets with the unified answer / concrete plan.',
        '### Specialist Insights & Resolved Trade-Offs',
        '- 2 to 4 short bullets noting how you combined or resolved disagreements among specialists (resolve minor numbers/names/wording yourself—never bounce trivial micro-decisions to the user).',
        '### Decisions Needed From You',
        '- At most 0 to 2 strategic/philosophical choices, each with a clear **[Recommended]** default. If none are needed, write: "None — reply **Approve** to proceed."',
        '### Ready-to-Execute Prompt (include ONLY if the user asked for an implementation handoff or approved a plan)',
        '',
        webFacts.rules || (sources.length > 0 ? SOURCE_NUMBER_RULE : ''),
        'Match the language the user writes in (Korean if Korean, English if English). Never paste full HTML/source files unless explicitly asked.',
      ].filter(Boolean).join('\n');

      const chairParts = [];
      if (contextBlock) chairParts.push(contextBlock, '');
      chairParts.push(
        '## Session Context',
        compactTranscriptText,
        '',
        '## Internal Specialist Council Reports',
        councilBlock,
        '',
        ...(webFacts.block ? [webFacts.block, ''] : []),
        '## Task',
        `Synthesize the specialist briefs above to answer the user's latest message concisely and decisively.`
      );

      try {
        const chairResult = await streamSeatResponse({
          seat: orchSeat,
          apiKey: getApiKey(orchSeat.envVar),
          transcriptText: chairParts.join('\n'),
          systemPrompt: chairSystem,
          signal: controller.signal,
          onDelta: (delta) => {
            partialReport += delta;
            sendSse(res, 'seat_delta', {
              messageId: mainMessageId,
              seatId: 'orchestrator',
              delta,
            });
          },
        });

        const combinedUsage = sumUsages([
          webResearch?.usage,
          ...councilReports.map((r) => r.usage),
          factCheck?.usage,
          chairResult.usage,
        ]);

        finishOrchestrator({
          content: finalize(chairResult.text.trim(), chairParts.join('\n')),
          truncated: Boolean(chairResult.truncated),
          usage: combinedUsage,
        });
      } catch (err) {
        if (err?.name === 'AbortError') finishStopped(finalize(partialReport, chairParts.join('\n')));
        else sendOrchestratorError(err?.message || 'Orchestrator failed to synthesize.');
      }
    }
  } else if (mode === 'sequential') {
    let priorCount = 0;
    for (const seat of candidates) {
      if (controller.signal.aborted) break;
      const outcome = await runSingleSeat(seat, session, priorCount > 0);
      if (outcome.ok && outcome.message.content) {
        recordMessages(session, [outcome.message], controller);
        priorCount += 1;
      }
      if (outcome.aborted) break;
    }
  } else {
    const snapshot = { ...session, messages: [...session.messages] };
    const results = await Promise.allSettled(
      candidates.map((seat) => runSingleSeat(seat, snapshot, false))
    );
    const replies = results
      .filter((r) => r.status === 'fulfilled' && r.value?.ok && r.value.message.content)
      .map((r) => r.value.message);
    if (replies.length > 0) recordMessages(session, replies, controller);
  }

  sendSse(res, 'turn_complete', {
    aborted: controller.signal.aborted,
    totals: computeSessionTotals(getSession(session.id) || session),
  });
  res.end();
});

// ---------------------------------------------------------------------------
// Streaming AI-to-AI Debate Rounds (Domain-aware + optional Scorecard)
// ---------------------------------------------------------------------------

app.post('/api/sessions/:id/debate', async (req, res) => {
  let session;
  try {
    session = getSession(req.params.id);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (!session.messages.length) {
    return res.status(400).json({ error: 'Start a discussion before running a debate round.' });
  }

  const rawRounds = Number(req.body?.rounds ?? 1);
  const totalRounds = Math.min(3, Math.max(1, Number.isFinite(rawRounds) ? Math.round(rawRounds) : 1));
  const focusPrompt = String(req.body?.focusPrompt || '').trim();
  const includeScorecard = Boolean(req.body?.includeScorecard);
  const seats = getSessionSeats(session);
  const { candidates } = resolveTargetSeats({
    seats,
    targetSeatIds: req.body?.seatIds,
    prompt: '',
    requireKey: true,
  });

  if (candidates.length === 0) {
    return res.status(400).json({
      error: 'No active AI seats in this session have an API key configured.',
    });
  }

  const controller = startRun(req, res);
  const contextBlock = formatAttachedContexts(session.contexts);

  for (let round = 1; round <= totalRounds; round += 1) {
    if (controller.signal.aborted) break;
    sendSse(res, 'round_start', { round, totalRounds, focusPrompt, includeScorecard });

    for (const seat of candidates) {
      if (controller.signal.aborted) break;
      const messageId = createMsgId('deb');
      const apiKey = getApiKey(seat.envVar);
      const systemPrompt = buildSeatSystemPrompt(seat, candidates, session);
      const transcriptParts = [];
      if (contextBlock) transcriptParts.push(contextBlock, '');
      transcriptParts.push(
        '## Boardroom Transcript So Far',
        formatCompactTranscript(session, seats),
        '',
        '## Debate Directive',
        buildDebateInstruction({
          seat,
          round,
          totalRounds,
          focusPrompt,
          debateGuidance: session.debateGuidance,
          includeScorecard,
        })
      );
      const transcriptText = transcriptParts.join('\n');
      let partialText = '';
      const finishReply = (fields) => {
        const message = {
          id: messageId,
          role: 'assistant',
          seatId: seat.id,
          seatName: seat.name,
          seatRole: seat.role,
          color: seat.color,
          model: seat.model,
          kind: 'debate',
          debateRound: round,
          createdAt: new Date().toISOString(),
          ...fields,
        };
        message.content = toLinks(message.content, collectSources(session.messages));
        if (message.content) recordMessages(session, [message], controller);
        sendSse(res, 'seat_done', { message });
      };

      sendSse(res, 'seat_start', {
        messageId,
        seatId: seat.id,
        seatName: seat.name,
        seatRole: seat.role,
        color: seat.color,
        model: seat.model,
        kind: 'debate',
        debateRound: round,
        totalRounds,
      });

      try {
        const result = await streamSeatResponse({
          seat,
          apiKey,
          transcriptText,
          systemPrompt,
          signal: controller.signal,
          onDelta: (delta) => {
            partialText += delta;
            sendSse(res, 'seat_delta', { messageId, seatId: seat.id, delta });
          },
        });

        finishReply({
          content: result.text.trim(),
          truncated: Boolean(result.truncated),
          usage: result.usage,
        });
      } catch (err) {
        if (err?.name === 'AbortError') {
          if (partialText.trim()) {
            finishReply({ content: partialText.trim(), stopped: true });
            break;
          }
          sendSse(res, 'seat_error', {
            messageId,
            seatId: seat.id,
            seatName: seat.name,
            aborted: true,
            error: 'Stopped by user.',
          });
          break;
        }
        sendSse(res, 'seat_error', {
          messageId,
          seatId: seat.id,
          seatName: seat.name,
          error: err?.message || 'Unknown provider error',
        });
      }
    }
  }

  sendSse(res, 'debate_complete', {
    aborted: controller.signal.aborted,
    totals: computeSessionTotals(getSession(session.id) || session),
  });
  res.end();
});

// ---------------------------------------------------------------------------
// Synthesize Domain-Specific Document (SSE)
// ---------------------------------------------------------------------------

app.post('/api/sessions/:id/synthesize', async (req, res) => {
  let session;
  try {
    session = getSession(req.params.id);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (!session.messages.length) {
    return res.status(400).json({ error: 'There are no messages in this session to synthesize.' });
  }

  const seats = getSessionSeats(session);
  const requestedId = req.body?.seatId;
  const seat =
    seats.find((s) => s.id === requestedId && getApiKey(s.envVar)) ||
    seats.find((s) => s.enabled && getApiKey(s.envVar)) ||
    seats.find((s) => getApiKey(s.envVar));

  if (!seat) {
    return res.status(400).json({
      error: 'No AI seat has an API key configured. Add a key in Settings first.',
    });
  }

  const domain = getDomainById(session.domainId || 'business');
  const domainLabel = session.domainLabel || domain.name;
  const sections = Array.isArray(session.synthesisSections) && session.synthesisSections.length > 0
    ? session.synthesisSections
    : domain.synthesisSections;
  const planTitle = String(req.body?.planTitle || session.title || 'Boardroom Brief').trim();
  const apiKey = getApiKey(seat.envVar);

  initSse(res);
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  const systemPrompt =
    `You are an executive advisor synthesizing a multi-AI boardroom discussion in the domain of "${domainLabel}" into a crisp, implementation-ready Markdown document. Do not wrap the whole output in a code fence. Start directly with a level-1 heading (# Title). Match the primary language of the user's discussion unless asked otherwise.`;

  const contextBlock = formatAttachedContexts(session.contexts);
  const transcriptParts = [];
  if (contextBlock) transcriptParts.push(contextBlock, '');
  transcriptParts.push(
    '## Boardroom Discussion Transcript',
    formatCompactTranscript(session, seats),
    '',
    '## Task',
    `Synthesize the discussion above into a decisive, structured document titled "# ${planTitle}".`,
    'Preserve the strongest insights and explicitly address risks, disagreements, and mitigations raised by all boardroom members.',
    '',
    'Use these exact top-level Markdown sections:',
    ...sections.map((sec) => `## ${sec}`)
  );
  const sources = collectSources(session.messages);
  if (sources.length > 0) transcriptParts.push('', SOURCE_NUMBER_RULE);
  const transcriptText = transcriptParts.join('\n');

  sendSse(res, 'start', { seatId: seat.id, seatName: seat.name, model: seat.model });

  try {
    const result = await streamSeatResponse({
      seat,
      apiKey,
      transcriptText,
      systemPrompt,
      signal: controller.signal,
      onDelta: (delta) => {
        sendSse(res, 'delta', { delta });
      },
    });

    sendSse(res, 'done', {
      content: toLinks(result.text.trim(), sources),
      usage: result.usage,
      seatName: seat.name,
      model: seat.model,
    });
  } catch (err) {
    sendSse(res, 'error', {
      aborted: err?.name === 'AbortError',
      error: err?.message || 'Failed to synthesize document',
    });
  }

  res.end();
});

// ---------------------------------------------------------------------------
// Saved Documents / Plans routes
// ---------------------------------------------------------------------------

app.get('/api/plans', (_req, res) => {
  try {
    res.json({ plans: listPlans(), plansDir: PLANS_DIR });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/plans/:filename', (req, res) => {
  try {
    const plan = getPlan(req.params.filename);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });
    res.json({ plan });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/plans', (req, res) => {
  try {
    const saved = savePlan({
      title: req.body?.title,
      content: req.body?.content,
      sessionId: req.body?.sessionId,
    });
    res.status(201).json({ plan: saved });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Start server strictly on loopback 127.0.0.1
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT) || 3456;
const HOST = '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`DADAIC AI Boardroom running at http://${HOST}:${PORT}`);
  console.log(`Plans directory: ${PLANS_DIR}`);
  console.log(`Transcripts directory: ${TRANSCRIPTS_DIR}`);
});
