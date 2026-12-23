import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const PROJECTS_DIR = path.resolve(ROOT_DIR, '..');
export const PLANS_DIR = path.resolve(PROJECTS_DIR, 'Plans');
export const TRANSCRIPTS_DIR = path.resolve(PROJECTS_DIR, 'Transcripts');
export const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const SESSIONS_DIR = path.resolve(DATA_DIR, 'sessions');
export const CONFIG_FILE = path.resolve(DATA_DIR, 'boardroom-config.json');
export const ENV_FILE = path.resolve(ROOT_DIR, '.env');

export const ALLOWED_ENV_KEYS = new Set([
  'GEMINI_API_KEY',
  'ANTHROPIC_API_KEY',
  'META_API_KEY',
  'OPENAI_API_KEY',
]);

export const PROVIDER_DEFINITIONS = [
  {
    id: 'gemini',
    label: 'Gemini (Google)',
    driver: 'gemini',
    envVar: 'GEMINI_API_KEY',
    defaultBaseUrl: '',
    defaultModel: 'gemini-4-hydrogen',
    defaultColor: '#4f8cff',
    modelPresets: [
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-3.5-flash-lite',
    ],
  },
  {
    id: 'claude',
    label: 'Claude (Anthropic)',
    driver: 'anthropic',
    envVar: 'ANTHROPIC_API_KEY',
    defaultBaseUrl: '',
    defaultModel: 'claude-sonnet-5-6',
    defaultColor: '#e07a5f',
    modelPresets: [
      'claude-sonnet-5-6',
      'claude-opus-5-6',
      'claude-haiku-5-5',
      'claude-fable-5-2',
    ],
  },
  {
    id: 'muse',
    label: 'Muse (Meta Model API)',
    driver: 'openai-compat',
    envVar: 'META_API_KEY',
    defaultBaseUrl: 'https://api.meta.ai/v1',
    defaultModel: 'muse-spark-1.3',
    defaultColor: '#8b5cf6',
    modelPresets: ['muse-spark-1.3', 'muse-spark-1.2'],
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT (OpenAI)',
    driver: 'openai-compat',
    envVar: 'OPENAI_API_KEY',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6.2-sol',
    defaultColor: '#10b981',
    modelPresets: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6-luna'],
  },
];

const PROVIDER_BY_ID = new Map(PROVIDER_DEFINITIONS.map((p) => [p.id, p]));
const SEAT_ID_RE = /^[a-zA-Z0-9_-]{2,50}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_SEATS = 20;

export const DEFAULT_BOARDROOM_SKILL = {
  enabled: true,
  rules: [
    '1. Concise & Delta-Only: Never repeat points another boardroom member already made. Use tight bullet points and stay under ~250-350 words unless explicitly asked for a deep draft.',
    '2. Own Micro-Decisions: Decide minor details (fictional names, example numbers, labels, wording) yourselves and state your choice in 1 line. Do not bounce trivial decisions to the user.',
    '3. Minimal Escalation: Escalate at most 2 strategic or philosophical decisions per turn, each with a clear [Recommended] default so the user can approve with one word.',
    '4. Design Here, Build in IDE: Focus on architecture, guardrails, data models, and acceptance criteria. NEVER dump full HTML pages, long source files, or full bilingual copy in chat—output a crisp handoff spec/prompt for Antigravity or Claude Code instead.',
    '5. One-Pass Discipline: Deliver your strongest critique and concrete fixes in a single structured pass rather than dragging out multi-turn debates over minor phrasing.',
  ].join('\n'),
};

export function getProviderDef(providerKey) {
  return PROVIDER_BY_ID.get(providerKey) || PROVIDER_DEFINITIONS[0];
}

export const DEFAULT_SEATS = [
  {
    id: 'gemini',
    providerKey: 'gemini',
    name: 'Gemini',
    provider: 'gemini',
    envVar: 'GEMINI_API_KEY',
    baseUrl: '',
    enabled: true,
    color: '#4f8cff',
    model: 'gemini-4-hydrogen',
    modelPresets: [...PROVIDER_BY_ID.get('gemini').modelPresets],
    role: 'Growth & Product Strategist',
    systemPrompt:
      'You are Gemini, serving as the Growth & Product Strategist on an executive AI Boardroom helping the founder evaluate and build online businesses. Focus on market opportunity, digital product design, fast MVP architecture, pricing, and monetization. Keep responses structured, practical, and concise. When other AI boardroom members have spoken, reference them directly by name when building on, agreeing with, or challenging their points.',
  },
  {
    id: 'claude',
    providerKey: 'claude',
    name: 'Claude',
    provider: 'anthropic',
    envVar: 'ANTHROPIC_API_KEY',
    baseUrl: '',
    enabled: true,
    color: '#e07a5f',
    model: 'claude-sonnet-5-6',
    modelPresets: [...PROVIDER_BY_ID.get('claude').modelPresets],
    role: 'Critical Analyst & CFO',
    systemPrompt:
      'You are Claude, serving as the Critical Analyst & CFO on an executive AI Boardroom helping the founder evaluate and build online businesses. Stress-test assumptions, unit economics, CAC/LTV, competitive moats, cash flow, and failure modes. Constructively challenge Gemini and other boardroom members with concrete numbers, risks, and trade-offs. Keep responses sharp, honest, and concise.',
  },
  {
    id: 'muse',
    providerKey: 'muse',
    name: 'Muse',
    provider: 'openai-compat',
    envVar: 'META_API_KEY',
    baseUrl: 'https://api.meta.ai/v1',
    enabled: false,
    color: '#8b5cf6',
    model: 'muse-spark-1.3',
    modelPresets: [...PROVIDER_BY_ID.get('muse').modelPresets],
    role: 'Creative & Distribution Lead',
    systemPrompt:
      'You are Muse, serving as the Creative & Distribution Lead on an executive AI Boardroom. Focus on viral distribution, content strategy, media and brand positioning, audience hooks, and asymmetric acquisition channels. Reference other boardroom members directly by name when debating ideas. Keep responses punchy, creative, and actionable.',
  },
  {
    id: 'chatgpt',
    providerKey: 'chatgpt',
    name: 'ChatGPT',
    provider: 'openai-compat',
    envVar: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1',
    enabled: false,
    color: '#10b981',
    model: 'gpt-6.2-sol',
    modelPresets: [...PROVIDER_BY_ID.get('chatgpt').modelPresets],
    role: 'Operations & Scaling Architect',
    systemPrompt:
      'You are ChatGPT, serving as the Operations & Scaling Architect on an executive AI Boardroom. Focus on repeatable systems, automation, fulfillment workflows, legal/operational checklists, and scaling execution. Reference other boardroom members directly by name when refining or challenging proposals. Keep responses concrete and concise.',
  },
];

function ensureConfigDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  fs.mkdirSync(PLANS_DIR, { recursive: true });
  fs.mkdirSync(TRANSCRIPTS_DIR, { recursive: true });
}

function cloneDefaultSeats() {
  return DEFAULT_SEATS.map((seat) => ({
    ...seat,
    modelPresets: [...seat.modelPresets],
  }));
}

function sanitizeBaseUrl(url, fallback = '') {
  if (typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    return trimmed.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

function inferProviderKey(rawSeat) {
  if (rawSeat?.providerKey && PROVIDER_BY_ID.has(rawSeat.providerKey)) {
    return rawSeat.providerKey;
  }
  if (rawSeat?.id && PROVIDER_BY_ID.has(rawSeat.id)) {
    return rawSeat.id;
  }
  if (rawSeat?.provider === 'anthropic') return 'claude';
  if (rawSeat?.provider === 'gemini') return 'gemini';
  if (rawSeat?.provider === 'openai-compat') {
    if (/openai/i.test(String(rawSeat?.baseUrl || ''))) return 'chatgpt';
    return 'muse';
  }
  return 'gemini';
}

function generateSeatId(name) {
  const slug = String(name || 'agent')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'agent';
  const rand = crypto.randomBytes(2).toString('hex');
  return `seat_${slug}_${rand}`;
}

export function normalizeSeat(rawSeat = {}, fallbackIndex = 0) {
  const providerKey = inferProviderKey(rawSeat);
  const def = getProviderDef(providerKey);

  const name =
    typeof rawSeat.name === 'string' && rawSeat.name.trim()
      ? rawSeat.name.trim().slice(0, 40)
      : `${def.id.charAt(0).toUpperCase() + def.id.slice(1)} ${fallbackIndex + 1}`;

  const rawId = typeof rawSeat.id === 'string' ? rawSeat.id.trim() : '';
  const id = SEAT_ID_RE.test(rawId) ? rawId : generateSeatId(name);

  const rawColor = typeof rawSeat.color === 'string' ? rawSeat.color.trim() : '';
  const color = HEX_COLOR_RE.test(rawColor) ? rawColor : def.defaultColor;

  const model =
    typeof rawSeat.model === 'string' && rawSeat.model.trim()
      ? rawSeat.model.trim().slice(0, 120)
      : def.defaultModel;

  const role =
    typeof rawSeat.role === 'string' && rawSeat.role.trim()
      ? rawSeat.role.trim().slice(0, 80)
      : 'Strategic Advisor';

  const systemPrompt =
    typeof rawSeat.systemPrompt === 'string' && rawSeat.systemPrompt.trim()
      ? rawSeat.systemPrompt.trim().slice(0, 3000)
      : `You are ${name}, serving as the ${role} on an executive AI Boardroom helping the founder evaluate and build online businesses. Reference other boardroom members directly by name when building on, agreeing with, or challenging their points. Keep responses structured, practical, and concise.`;

  const baseUrl =
    def.driver === 'openai-compat'
      ? sanitizeBaseUrl(rawSeat.baseUrl, def.defaultBaseUrl)
      : '';

  return {
    id,
    providerKey,
    name,
    provider: def.driver,
    envVar: def.envVar,
    baseUrl,
    enabled: typeof rawSeat.enabled === 'boolean' ? rawSeat.enabled : true,
    color,
    model,
    modelPresets: [...def.modelPresets],
    role,
    systemPrompt,
  };
}

export function getSeats() {
  ensureConfigDirs();
  if (!fs.existsSync(CONFIG_FILE)) {
    return cloneDefaultSeats();
  }
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    const saved = JSON.parse(raw);
    const savedSeats = Array.isArray(saved?.seats) ? saved.seats : [];
    if (savedSeats.length === 0) {
      return cloneDefaultSeats();
    }

    // v2 format: full custom seat list (preserves additions, deletions, order)
    if (Number(saved.version) >= 2) {
      return savedSeats.slice(0, MAX_SEATS).map((s, idx) => normalizeSeat(s, idx));
    }

    // Legacy v1 format: merge overrides onto DEFAULT_SEATS
    const byId = new Map(savedSeats.map((s) => [s.id, s]));
    return cloneDefaultSeats().map((def, idx) => {
      const override = byId.get(def.id);
      if (!override) return def;
      return normalizeSeat({ ...def, ...override, providerKey: def.providerKey }, idx);
    });
  } catch {
    return cloneDefaultSeats();
  }
}

function readConfigFileRaw() {
  ensureConfigDirs();
  if (!fs.existsSync(CONFIG_FILE)) return {};
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeConfigFileRaw(data) {
  ensureConfigDirs();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2), 'utf8');
}

export function getBoardroomSkill() {
  const saved = readConfigFileRaw();
  const s = saved?.boardroomSkill;
  if (!s || typeof s !== 'object') {
    return { ...DEFAULT_BOARDROOM_SKILL };
  }
  return {
    enabled: typeof s.enabled === 'boolean' ? s.enabled : DEFAULT_BOARDROOM_SKILL.enabled,
    rules:
      typeof s.rules === 'string' && s.rules.trim()
        ? s.rules.trim().slice(0, 4000)
        : DEFAULT_BOARDROOM_SKILL.rules,
  };
}

export function saveBoardroomSkill(input = {}) {
  const saved = readConfigFileRaw();
  let next;
  if (input?.reset === true) {
    next = { ...DEFAULT_BOARDROOM_SKILL };
  } else {
    const current = getBoardroomSkill();
    next = {
      enabled: typeof input?.enabled === 'boolean' ? input.enabled : current.enabled,
      rules:
        typeof input?.rules === 'string' && input.rules.trim()
          ? input.rules.trim().slice(0, 4000)
          : current.rules,
    };
  }
  writeConfigFileRaw({
    ...saved,
    version: Math.max(2, Number(saved.version || 0)),
    updatedAt: new Date().toISOString(),
    boardroomSkill: next,
  });
  return next;
}

export function saveSeats(incomingSeats) {
  ensureConfigDirs();
  if (!Array.isArray(incomingSeats) || incomingSeats.length === 0) {
    throw new Error('At least one seat is required');
  }
  if (incomingSeats.length > MAX_SEATS) {
    throw new Error(`Maximum of ${MAX_SEATS} seats allowed`);
  }

  const usedIds = new Set();
  const normalized = incomingSeats.map((raw, idx) => {
    const seat = normalizeSeat(raw, idx);
    let candidateId = seat.id;
    let counter = 2;
    while (usedIds.has(candidateId)) {
      const base = seat.id.slice(0, 44);
      candidateId = `${base}-${counter}`;
      counter += 1;
    }
    usedIds.add(candidateId);
    return { ...seat, id: candidateId };
  });

  const existing = readConfigFileRaw();
  const payload = {
    ...existing,
    version: 2,
    updatedAt: new Date().toISOString(),
    seats: normalized.map((s) => ({
      id: s.id,
      providerKey: s.providerKey,
      name: s.name,
      enabled: s.enabled,
      color: s.color,
      model: s.model,
      role: s.role,
      systemPrompt: s.systemPrompt,
      baseUrl: s.baseUrl,
    })),
  };

  writeConfigFileRaw(payload);
  return normalized;
}

export function patchSeat(id, patch = {}) {
  const seats = getSeats();
  const index = seats.findIndex((s) => s.id === id);
  if (index === -1) return null;

  const updatedSeat = normalizeSeat({ ...seats[index], ...patch, id }, index);
  seats[index] = updatedSeat;
  const saved = saveSeats(seats);
  return { seat: saved[index], seats: saved };
}

export function getApiKey(envVar) {
  if (!ALLOWED_ENV_KEYS.has(envVar)) return '';
  const val = process.env[envVar];
  return typeof val === 'string' ? val.trim() : '';
}

function maskSecret(val) {
  if (!val) return '';
  if (val.length <= 8) return '••••';
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export function getKeyStatus() {
  const status = {};
  for (const provider of PROVIDER_DEFINITIONS) {
    const val = getApiKey(provider.envVar);
    status[provider.id] = {
      envVar: provider.envVar,
      hasKey: Boolean(val),
      masked: maskSecret(val),
    };
  }
  return status;
}

function parseEnvLines(raw) {
  return raw.split(/\r?\n/);
}

function serializeEnvValue(val) {
  if (!val) return '';
  if (/[\s#"']/.test(val)) {
    return JSON.stringify(val);
  }
  return val;
}

export function updateKeys(updates = {}) {
  const existingRaw = fs.existsSync(ENV_FILE)
    ? fs.readFileSync(ENV_FILE, 'utf8')
    : '';
  const lines = existingRaw ? parseEnvLines(existingRaw) : [];

  const envUpdates = new Map();
  for (const provider of PROVIDER_DEFINITIONS) {
    const entry = updates[provider.id] ?? updates[provider.envVar];
    if (!entry) continue;

    if (typeof entry === 'string') {
      const cleaned = entry.trim();
      if (cleaned) {
        envUpdates.set(provider.envVar, cleaned);
      }
    } else if (typeof entry === 'object') {
      if (entry.clear === true) {
        envUpdates.set(provider.envVar, '');
      } else if (typeof entry.value === 'string' && entry.value.trim()) {
        envUpdates.set(provider.envVar, entry.value.trim());
      }
    }
  }

  if (envUpdates.size === 0) {
    return getKeyStatus();
  }

  const seen = new Set();
  const nextLines = lines.map((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!match) return line;
    const key = match[1];
    if (!envUpdates.has(key)) return line;
    seen.add(key);
    const val = envUpdates.get(key);
    return `${key}=${serializeEnvValue(val)}`;
  });

  while (nextLines.length > 0 && nextLines[nextLines.length - 1] === '') {
    nextLines.pop();
  }

  for (const [key, val] of envUpdates.entries()) {
    if (!seen.has(key)) {
      nextLines.push(`${key}=${serializeEnvValue(val)}`);
    }
    if (val) {
      process.env[key] = val;
    } else {
      delete process.env[key];
    }
  }

  const hasPort = nextLines.some((l) => /^\s*PORT\s*=/.test(l));
  if (!hasPort && !existingRaw) {
    nextLines.push(`PORT=${process.env.PORT || '3456'}`);
  }

  fs.writeFileSync(ENV_FILE, `${nextLines.join('\n')}\n`, 'utf8');
  return getKeyStatus();
}
