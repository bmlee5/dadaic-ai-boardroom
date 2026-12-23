import { renderMarkdown } from '/markdown.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const state = {
  providers: [],
  domains: [],
  globalSeats: [],
  boardroomSkill: { enabled: true, rules: '' },
  defaultBoardroomSkill: { enabled: true, rules: '' },
  draftSessionSeats: [],
  draftGlobalSeats: [],
  wizardSeats: [],
  wizardDomainId: 'business',
  wizardDomainMeta: null,
  keyStatus: {},
  plansDir: '',
  transcriptsDir: '',
  projectsDir: '',
  maxContextFileChars: 60000,
  maxSessionContextChars: 150000,
  sessions: [],
  currentSession: null,
  plans: [],
  workspaceFiles: [],
  mode: 'orchestrator',
  isStreaming: false,
  activeAbort: null,
  activeRunId: null,
  planAbort: null,
  lastSavedPrompt: '',
  viewerPrompt: '',
  themePref: localStorage.getItem('boardroom_theme') || 'system',
};

const SEAT_TEMPLATES = {
  'gemini-neon': {
    providerKey: 'gemini',
    name: 'Gemini Architect',
    role: 'Deep Tech & Automation Architect',
    model: 'gemini-4-neon',
    color: '#2563eb',
    enabled: true,
    systemPrompt:
      'You are Gemini Architect, serving as the Deep Tech & Automation Architect on an executive AI Boardroom. Evaluate technical feasibility, AI workflows, build vs. buy trade-offs, MVP architecture, and implementation effort. Reference other boardroom members directly by name. Keep responses concrete and concise.',
  },
  'claude-opus': {
    providerKey: 'claude',
    name: 'Claude CFO',
    role: 'Chief Financial Officer & Skeptic',
    model: 'claude-opus-5-6',
    color: '#c2410c',
    enabled: true,
    systemPrompt:
      'You are Claude CFO, serving as the Chief Financial Officer & Skeptic on an executive AI Boardroom. Stress-test unit economics, margins, CAC/LTV, churn, payback periods, and hidden downside risks. Constructively challenge optimistic assumptions from other members with concrete numbers. Keep responses sharp and direct.',
  },
  'claude-haiku': {
    providerKey: 'claude',
    name: 'Claude Critic',
    role: 'Rapid Risk & Positioning Critic',
    model: 'claude-haiku-5-5',
    color: '#ea580c',
    enabled: true,
    systemPrompt:
      'You are Claude Critic, serving as the Rapid Risk & Positioning Critic on an executive AI Boardroom. Quickly surface blind spots, positioning weaknesses, buyer objections, and simpler/faster tests to validate demand before building. Reference other boardroom members by name and stay brief.',
  },
};

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------

const el = {
  newSessionBtn: document.getElementById('newSessionBtn'),
  sessionsList: document.getElementById('sessionsList'),
  rosterList: document.getElementById('rosterList'),
  manageRosterBtn: document.getElementById('manageRosterBtn'),
  plansList: document.getElementById('plansList'),
  refreshPlansBtn: document.getElementById('refreshPlansBtn'),
  sessionTitleInput: document.getElementById('sessionTitleInput'),
  sessionDomainBadge: document.getElementById('sessionDomainBadge'),
  tokenCounter: document.getElementById('tokenCounter'),
  compressHistoryBtn: document.getElementById('compressHistoryBtn'),
  openContextBtn: document.getElementById('openContextBtn'),
  contextStrip: document.getElementById('contextStrip'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  copyTranscriptBtn: document.getElementById('copyTranscriptBtn'),
  downloadTranscriptBtn: document.getElementById('downloadTranscriptBtn'),
  openPlanBtn: document.getElementById('openPlanBtn'),
  setupBanner: document.getElementById('setupBanner'),
  bannerAddKeysBtn: document.getElementById('bannerAddKeysBtn'),
  messagesContainer: document.getElementById('messagesContainer'),
  welcomeState: document.getElementById('welcomeState'),
  welcomeBadge: document.getElementById('welcomeBadge'),
  welcomeTitle: document.getElementById('welcomeTitle'),
  welcomeSubtitle: document.getElementById('welcomeSubtitle'),
  starterGrid: document.getElementById('starterGrid'),
  messagesList: document.getElementById('messagesList'),
  modeOrchBtn: document.getElementById('modeOrchBtn'),
  factCheckLabel: document.getElementById('factCheckLabel'),
  factCheckToggle: document.getElementById('factCheckToggle'),
  modeSeqBtn: document.getElementById('modeSeqBtn'),
  modeParBtn: document.getElementById('modeParBtn'),
  mentionChips: document.getElementById('mentionChips'),
  promptInput: document.getElementById('promptInput'),
  sendBtn: document.getElementById('sendBtn'),
  stopBtn: document.getElementById('stopBtn'),
  debateFocusInput: document.getElementById('debateFocusInput'),
  debateScorecardCheck: document.getElementById('debateScorecardCheck'),
  debateRoundsSelect: document.getElementById('debateRoundsSelect'),
  runDebateBtn: document.getElementById('runDebateBtn'),
  // New Session Wizard
  newSessionDialog: document.getElementById('newSessionDialog'),
  wizardTopicInput: document.getElementById('wizardTopicInput'),
  wizardAgentCount: document.getElementById('wizardAgentCount'),
  recommendTeamBtn: document.getElementById('recommendTeamBtn'),
  wizardRecommendStatus: document.getElementById('wizardRecommendStatus'),
  wizardDomainGrid: document.getElementById('wizardDomainGrid'),
  wizardTitleInput: document.getElementById('wizardTitleInput'),
  wizardDomainLabelInput: document.getElementById('wizardDomainLabelInput'),
  wizardSeatsContainer: document.getElementById('wizardSeatsContainer'),
  wizardAddSeatBtn: document.getElementById('wizardAddSeatBtn'),
  startSessionBtn: document.getElementById('startSessionBtn'),
  // Context Dialog
  contextDialog: document.getElementById('contextDialog'),
  ctxTabWorkspaceBtn: document.getElementById('ctxTabWorkspaceBtn'),
  ctxTabUploadBtn: document.getElementById('ctxTabUploadBtn'),
  ctxTabWorkspacePanel: document.getElementById('ctxTabWorkspacePanel'),
  ctxTabUploadPanel: document.getElementById('ctxTabUploadPanel'),
  workspaceSearchInput: document.getElementById('workspaceSearchInput'),
  workspaceRefreshBtn: document.getElementById('workspaceRefreshBtn'),
  workspaceFilesList: document.getElementById('workspaceFilesList'),
  contextFileInput: document.getElementById('contextFileInput'),
  contextNoteTitle: document.getElementById('contextNoteTitle'),
  contextNoteContent: document.getElementById('contextNoteContent'),
  attachNoteBtn: document.getElementById('attachNoteBtn'),
  contextUsageMeter: document.getElementById('contextUsageMeter'),
  attachedContextsList: document.getElementById('attachedContextsList'),
  // Settings Dialog
  settingsDialog: document.getElementById('settingsDialog'),
  tabKeysBtn: document.getElementById('tabKeysBtn'),
  tabSessionSeatsBtn: document.getElementById('tabSessionSeatsBtn'),
  tabSkillBtn: document.getElementById('tabSkillBtn'),
  tabGlobalSeatsBtn: document.getElementById('tabGlobalSeatsBtn'),
  tabKeysPanel: document.getElementById('tabKeysPanel'),
  tabSessionSeatsPanel: document.getElementById('tabSessionSeatsPanel'),
  tabSkillPanel: document.getElementById('tabSkillPanel'),
  tabGlobalSeatsPanel: document.getElementById('tabGlobalSeatsPanel'),
  sessionOrchProviderSelect: document.getElementById('sessionOrchProviderSelect'),
  sessionOrchModelInput: document.getElementById('sessionOrchModelInput'),
  saveSessionOrchBtn: document.getElementById('saveSessionOrchBtn'),
  skillEnabledCheck: document.getElementById('skillEnabledCheck'),
  skillRulesTextarea: document.getElementById('skillRulesTextarea'),
  resetSkillBtn: document.getElementById('resetSkillBtn'),
  saveSkillBtn: document.getElementById('saveSkillBtn'),
  keysFormContainer: document.getElementById('keysFormContainer'),
  saveKeysBtn: document.getElementById('saveKeysBtn'),
  addSessionSeatBtn: document.getElementById('addSessionSeatBtn'),
  sessionSeatsFormContainer: document.getElementById('sessionSeatsFormContainer'),
  sessionSeatsDirtyHint: document.getElementById('sessionSeatsDirtyHint'),
  saveAsPresetBtn: document.getElementById('saveAsPresetBtn'),
  saveSessionSeatsBtn: document.getElementById('saveSessionSeatsBtn'),
  addGlobalSeatBtn: document.getElementById('addGlobalSeatBtn'),
  globalSeatsFormContainer: document.getElementById('globalSeatsFormContainer'),
  globalSeatsDirtyHint: document.getElementById('globalSeatsDirtyHint'),
  saveGlobalSeatsBtn: document.getElementById('saveGlobalSeatsBtn'),
  customPresetsList: document.getElementById('customPresetsList'),
  // Plan Dialog
  planDialog: document.getElementById('planDialog'),
  planDialogTitle: document.getElementById('planDialogTitle'),
  planTitleInput: document.getElementById('planTitleInput'),
  planSeatSelect: document.getElementById('planSeatSelect'),
  generatePlanBtn: document.getElementById('generatePlanBtn'),
  stopPlanBtn: document.getElementById('stopPlanBtn'),
  planContentTextarea: document.getElementById('planContentTextarea'),
  planPreview: document.getElementById('planPreview'),
  planSavedBox: document.getElementById('planSavedBox'),
  planSavedPath: document.getElementById('planSavedPath'),
  planSavedPrompt: document.getElementById('planSavedPrompt'),
  copySavedPromptBtn: document.getElementById('copySavedPromptBtn'),
  planStatusText: document.getElementById('planStatusText'),
  savePlanBtn: document.getElementById('savePlanBtn'),
  // Plan Viewer Dialog
  planViewerDialog: document.getElementById('planViewerDialog'),
  planViewerTitle: document.getElementById('planViewerTitle'),
  planViewerPath: document.getElementById('planViewerPath'),
  viewerCopyPromptBtn: document.getElementById('viewerCopyPromptBtn'),
  viewerPromptText: document.getElementById('viewerPromptText'),
  viewerMarkdown: document.getElementById('viewerMarkdown'),
  toast: document.getElementById('toast'),
};

// ---------------------------------------------------------------------------
// Dialog light-dismiss fallback (Modern Web Guidance)
// ---------------------------------------------------------------------------

function attachDialogFallbacks() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      });
    }
  }

  for (const btn of document.querySelectorAll('[data-close-dialog]')) {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-close-dialog');
      const dialog = id ? document.getElementById(id) : null;
      dialog?.close();
    });
  }
}

// ---------------------------------------------------------------------------
// Theme & Helpers
// ---------------------------------------------------------------------------

function applyTheme(pref) {
  state.themePref = pref;
  localStorage.setItem('boardroom_theme', pref);
  const root = document.documentElement;
  if (pref === 'light') {
    root.setAttribute('data-theme', 'light');
    el.themeToggleBtn.textContent = 'Theme: Light';
  } else if (pref === 'dark') {
    root.setAttribute('data-theme', 'dark');
    el.themeToggleBtn.textContent = 'Theme: Dark';
  } else {
    root.removeAttribute('data-theme');
    el.themeToggleBtn.textContent = 'Theme: System';
  }
}

function cycleTheme() {
  const order = ['system', 'dark', 'light'];
  applyTheme(order[(order.indexOf(state.themePref) + 1) % order.length]);
}

let toastTimer = null;
function showToast(message, isError = false) {
  el.toast.textContent = message;
  el.toast.classList.toggle('error', isError);
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 3400);
}

function formatNumber(n) {
  const num = Number(n || 0);
  if (num >= 1000000) return `${(num / 1000000).toFixed(2)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${b} B`;
}

function formatDateShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function scrollToBottom(force = false) {
  const c = el.messagesContainer;
  const nearBottom = c.scrollHeight - c.scrollTop - c.clientHeight < 140;
  if (force || nearBottom) c.scrollTop = c.scrollHeight;
}

async function copyText(text, okMsg = 'Copied to clipboard!') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg);
  } catch {
    showToast('Could not copy automatically — select text and press Ctrl+C.', true);
  }
}

async function apiJson(url, options = {}) {
  const resp = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status})`);
  return data;
}

async function consumeSse(response, onEvent) {
  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || `Stream failed (${response.status})`);
  }
  if (!response.body) throw new Error('Empty stream response');

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchBlock = (block) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    try {
      onEvent(eventName, JSON.parse(dataLines.join('\n')));
    } catch {
      // Ignore malformed SSE chunk
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        if (part.trim()) dispatchBlock(part);
      }
    }
    if (buffer.trim()) dispatchBlock(buffer);
  } finally {
    reader.releaseLock();
  }
}

function getProviderDef(providerKey) {
  return (
    state.providers.find((p) => p.id === providerKey) ||
    state.providers[0] || {
      id: providerKey || 'gemini',
      label: providerKey || 'Gemini',
      driver: 'gemini',
      envVar: 'GEMINI_API_KEY',
      defaultBaseUrl: '',
      defaultModel: 'gemini-4-hydrogen',
      defaultColor: '#4f8cff',
      modelPresets: [],
    }
  );
}

function getSeatKeyStatus(seat) {
  const key = seat?.providerKey || seat?.id;
  return state.keyStatus[key] || { hasKey: false, masked: '', envVar: seat?.envVar || '' };
}

function getCurrentSeats() {
  return state.currentSession?.seats?.length ? state.currentSession.seats : state.globalSeats;
}

function getDomainDef(domainId) {
  return state.domains.find((d) => d.id === domainId) || state.domains[0] || null;
}

function getMentionHandle(seat) {
  return String(seat?.name || seat?.id || 'AI').replace(/\s+/g, '');
}

function cloneSeats(seats) {
  return (seats || []).map((s) => ({
    ...s,
    modelPresets: [...(s.modelPresets || [])],
  }));
}

function makeDraftSeatId(prefix = 'agent') {
  const slug = String(prefix).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'agent';
  return `seat_${slug}_${Math.random().toString(36).slice(2, 6)}`;
}

function setStreamingUI(active) {
  state.isStreaming = active;
  el.sendBtn.disabled = active;
  el.runDebateBtn.disabled = active;
  el.newSessionBtn.disabled = active;
  el.stopBtn.hidden = !active;
  renderFactCheckToggle();
  for (const cb of el.rosterList.querySelectorAll('.roster-toggle')) {
    cb.disabled = active;
  }
}

// ---------------------------------------------------------------------------
// Data Loading
// ---------------------------------------------------------------------------

async function loadConfig() {
  const data = await apiJson('/api/config');
  state.providers = data.providers || [];
  state.globalSeats = data.seats || [];
  state.boardroomSkill = data.boardroomSkill || { enabled: true, rules: '' };
  state.defaultBoardroomSkill = data.defaultBoardroomSkill || { enabled: true, rules: '' };
  state.keyStatus = data.keyStatus || {};
  state.plansDir = data.plansDir || '';
  state.transcriptsDir = data.transcriptsDir || '';
  state.projectsDir = data.projectsDir || '';
  state.maxContextFileChars = data.maxContextFileChars || 60000;
  state.maxSessionContextChars = data.maxSessionContextChars || 150000;
  renderSetupBanner();
}

async function loadDomains() {
  const data = await apiJson('/api/domains');
  state.domains = data.domains || [];
  renderCustomPresetsList();
}

async function loadSessions() {
  const data = await apiJson('/api/sessions');
  state.sessions = data.sessions || [];
  renderSessionsList();
}

async function loadPlans() {
  const data = await apiJson('/api/plans');
  state.plans = data.plans || [];
  renderPlansList();
}

async function openSession(id) {
  const data = await apiJson(`/api/sessions/${encodeURIComponent(id)}`);
  state.currentSession = data.session;
  renderSessionsList();
  renderCurrentSession();
}

// ---------------------------------------------------------------------------
// Core Renders
// ---------------------------------------------------------------------------

function renderFactCheckToggle() {
  const hasKey = Boolean(state.keyStatus.claude?.hasKey);
  const isOrchestrator = state.mode === 'orchestrator';
  el.factCheckToggle.checked = hasKey && isOrchestrator && Boolean(state.currentSession?.factCheck);
  el.factCheckToggle.disabled = !hasKey || !isOrchestrator || !state.currentSession || state.isStreaming;
  el.factCheckLabel.title = !hasKey
    ? 'Needs a Claude API key (Settings & Keys)'
    : !isOrchestrator
      ? 'Available in Orchestrator mode'
      : 'Claude looks up current facts for the specialists, then checks what they add. Up to 7 paid searches (about $0.07) plus tokens per message.';
}

async function saveFactCheckSetting() {
  try {
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ factCheck: el.factCheckToggle.checked }),
    });
    state.currentSession = data.session;
  } catch (err) {
    showToast(err.message, true);
  }
  renderFactCheckToggle();
}

function renderSetupBanner() {
  renderFactCheckToggle(); // Also depends on which keys are saved
  const hasAnyKey = Object.values(state.keyStatus).some((info) => info?.hasKey);
  el.setupBanner.hidden = hasAnyKey;
}

function renderRoster() {
  el.rosterList.replaceChildren();
  const seats = getCurrentSeats();
  for (const seat of seats) {
    const keyInfo = getSeatKeyStatus(seat);
    const pill = document.createElement('div');
    pill.className = `roster-pill${seat.enabled ? '' : ' inactive'}`;

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'roster-main-btn';

    const dot = document.createElement('span');
    dot.className = 'seat-dot';
    dot.style.backgroundColor = seat.color;

    const names = document.createElement('div');
    names.className = 'roster-names';
    const title = document.createElement('strong');
    title.textContent = seat.name;
    const model = document.createElement('span');
    model.textContent = `${seat.role} · ${seat.model}`;
    names.append(title, model);

    mainBtn.append(dot, names);
    const handle = getMentionHandle(seat);
    mainBtn.title = seat.enabled && keyInfo.hasKey
      ? `Click to insert @${handle}`
      : `Click to configure ${seat.name}`;
    mainBtn.addEventListener('click', () => {
      if (seat.enabled && keyInfo.hasKey) {
        insertMention(handle);
      } else {
        openSettingsDialog(keyInfo.hasKey ? 'sessionSeats' : 'keys');
      }
    });

    const right = document.createElement('div');
    right.className = 'roster-right';

    if (seat.enabled && !keyInfo.hasKey) {
      const status = document.createElement('span');
      status.className = 'status-tag status-nokey';
      status.textContent = 'No Key';
      right.appendChild(status);
    }

    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'roster-toggle';
    toggle.checked = seat.enabled;
    toggle.disabled = state.isStreaming;
    toggle.title = seat.enabled ? `Mute ${seat.name} in this session` : `Enable ${seat.name} in this session`;
    toggle.setAttribute('aria-label', `Toggle ${seat.name}`);
    toggle.addEventListener('change', async () => {
      if (!state.currentSession || state.isStreaming) {
        toggle.checked = seat.enabled;
        return;
      }
      const nextEnabled = toggle.checked;
      toggle.disabled = true;
      try {
        const data = await apiJson(
          `/api/sessions/${encodeURIComponent(state.currentSession.id)}/seats/${encodeURIComponent(seat.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ enabled: nextEnabled }),
          }
        );
        state.currentSession = data.session;
        renderRoster();
        renderMentionChips();
        renderPlanSeatSelect();
      } catch (err) {
        toggle.checked = seat.enabled;
        toggle.disabled = false;
        showToast(err.message, true);
      }
    });

    right.appendChild(toggle);
    pill.append(mainBtn, right);
    el.rosterList.appendChild(pill);
  }
}

function renderMentionChips() {
  el.mentionChips.replaceChildren();
  const label = document.createElement('span');
  label.className = 'toolbar-label';
  label.textContent = 'Address:';
  el.mentionChips.appendChild(label);

  for (const seat of getCurrentSeats()) {
    if (!seat.enabled) continue;
    const handle = getMentionHandle(seat);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = `@${handle}`;
    chip.title = `Address ${seat.name} (${seat.role} · ${seat.model})`;
    chip.addEventListener('click', () => insertMention(handle));
    el.mentionChips.appendChild(chip);
  }
}

function insertMention(name) {
  const token = `@${name} `;
  const input = el.promptInput;
  if (!input.value.includes(`@${name}`)) {
    const start = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, start);
    const after = input.value.slice(start);
    const sep = before && !/\s$/.test(before) ? ' ' : '';
    input.value = `${before}${sep}${token}${after}`;
  }
  input.focus();
}

function renderSessionsList() {
  el.sessionsList.replaceChildren();
  if (!state.sessions.length) {
    const empty = document.createElement('li');
    empty.className = 'sidebar-empty';
    empty.textContent = 'No sessions yet.';
    el.sessionsList.appendChild(empty);
    return;
  }

  for (const sess of state.sessions) {
    const li = document.createElement('li');
    const item = document.createElement('div');
    item.className = `sidebar-item${state.currentSession?.id === sess.id ? ' active' : ''}`;
    item.setAttribute('role', 'button');
    item.setAttribute('tabindex', '0');

    const col = document.createElement('div');
    col.className = 'sidebar-item-col';
    const title = document.createElement('span');
    title.className = 'sidebar-item-title';
    title.textContent = sess.title;
    title.title = sess.title;
    const dom = document.createElement('span');
    dom.className = 'sidebar-item-domain';
    const ctxNote = sess.contextCount > 0 ? ` · ${sess.contextCount} file${sess.contextCount === 1 ? '' : 's'}` : '';
    dom.textContent = `${sess.domainLabel || 'Business'}${ctxNote}`;
    col.append(title, dom);

    const meta = document.createElement('span');
    meta.className = 'sidebar-item-meta';
    meta.textContent = formatDateShort(sess.updatedAt);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'sidebar-delete-btn';
    delBtn.textContent = '×';
    delBtn.title = 'Delete session';
    delBtn.setAttribute('aria-label', `Delete ${sess.title}`);

    delBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if (state.isStreaming) return;
      if (!confirm(`Delete session "${sess.title}"?`)) return;
      try {
        await apiJson(`/api/sessions/${encodeURIComponent(sess.id)}`, { method: 'DELETE' });
        await loadSessions();
        if (state.currentSession?.id === sess.id) {
          if (state.sessions.length > 0) {
            await openSession(state.sessions[0].id);
          } else {
            state.currentSession = null;
            openNewSessionWizard();
          }
        }
        showToast('Session deleted.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    const selectHandler = () => {
      if (!state.isStreaming) openSession(sess.id);
    };
    item.addEventListener('click', selectHandler);
    item.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        selectHandler();
      }
    });

    item.append(col, meta, delBtn);
    li.appendChild(item);
    el.sessionsList.appendChild(li);
  }
}

function renderPlansList() {
  el.plansList.replaceChildren();
  if (!state.plans.length) {
    const empty = document.createElement('li');
    empty.className = 'sidebar-empty';
    empty.textContent = 'Saved briefs & plans appear here.';
    el.plansList.appendChild(empty);
    return;
  }

  for (const plan of state.plans) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sidebar-item';
    const title = document.createElement('span');
    title.className = 'sidebar-item-title';
    title.textContent = plan.filename.replace(/\.md$/i, '');
    title.title = plan.fullPath;
    const meta = document.createElement('span');
    meta.className = 'sidebar-item-meta';
    meta.textContent = formatDateShort(plan.modifiedAt);
    btn.append(title, meta);
    btn.addEventListener('click', () => openPlanViewer(plan.filename));
    li.appendChild(btn);
    el.plansList.appendChild(li);
  }
}

function renderContextStrip() {
  const contexts = state.currentSession?.contexts || [];
  el.openContextBtn.textContent = contexts.length > 0
    ? `Context (${contexts.length})`
    : 'Attach Context';

  if (contexts.length === 0) {
    el.contextStrip.hidden = true;
    el.contextStrip.replaceChildren();
    return;
  }

  el.contextStrip.hidden = false;
  el.contextStrip.replaceChildren();
  const label = document.createElement('span');
  label.className = 'toolbar-label';
  label.textContent = 'Attached:';
  el.contextStrip.appendChild(label);

  for (const ctx of contexts) {
    const chip = document.createElement('span');
    chip.className = 'context-chip';
    const name = document.createElement('span');
    name.className = 'context-chip-name';
    name.textContent = ctx.name;
    name.title = ctx.relativePath || ctx.name;

    const chars = document.createElement('span');
    chars.textContent = `${formatNumber(ctx.charCount)} ch${ctx.truncated ? '*' : ''}`;
    chip.append(name, chars);

    if (ctx.type === 'workspace-file') {
      const refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'context-chip-btn';
      refBtn.textContent = '↻';
      refBtn.title = `Reload ${ctx.relativePath} from disk`;
      refBtn.addEventListener('click', () => refreshContextItem(ctx.id));
      chip.appendChild(refBtn);
    }

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'context-chip-btn remove';
    rmBtn.textContent = '×';
    rmBtn.title = `Remove ${ctx.name}`;
    rmBtn.addEventListener('click', () => removeContextItem(ctx.id));
    chip.appendChild(rmBtn);

    el.contextStrip.appendChild(chip);
  }
}

function renderWelcomeState() {
  const sess = state.currentSession;
  const domain = getDomainDef(sess?.domainId);
  const label = sess?.domainLabel || domain?.name || 'Multi-AI Boardroom';
  const activeSeats = getCurrentSeats().filter((s) => s.enabled);

  el.welcomeBadge.textContent = label;
  el.welcomeTitle.textContent = domain?.id === 'tutorial'
    ? 'Audit tutorials. Design lessons for kids & adults.'
    : domain?.id === 'investing'
      ? 'Stress-test your investing thesis.'
      : domain?.id === 'software'
        ? 'Design, review, and ship cleaner software.'
        : 'Start the discussion. Let the boardroom debate it.';

  const namesList = activeSeats.map((s) => `${s.name} (${s.model})`).join(', ') || 'No active seats';
  el.welcomeSubtitle.textContent = `Active team for this session: ${namesList}. Attach workspace files for shared context, run AI-to-AI debates, and save a structured Markdown brief.`;

  el.starterGrid.replaceChildren();
  const starters = domain?.starterPrompts || [];
  for (const s of starters) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'starter-card';
    const lbl = document.createElement('span');
    lbl.className = 'starter-label';
    lbl.textContent = s.label;
    const ttl = document.createElement('strong');
    ttl.textContent = s.title;
    card.append(lbl, ttl);
    card.addEventListener('click', () => {
      el.promptInput.value = s.prompt;
      el.promptInput.focus();
    });
    el.starterGrid.appendChild(card);
  }
}

function updateTokenCounter(totals) {
  const total = Number(totals?.totalTokens || 0);
  const inp = Number(totals?.inputTokens || 0);
  const out = Number(totals?.outputTokens || 0);
  el.tokenCounter.textContent = `${formatNumber(total)} tokens`;
  el.tokenCounter.title = `Input: ${inp.toLocaleString()} | Output: ${out.toLocaleString()} | Total: ${total.toLocaleString()}`;
}

function updateCompressButton(session) {
  const count = Number(session?.summarizedUpToIndex || 0);
  if (count > 0) {
    el.compressHistoryBtn.textContent = `Compressed (${count})`;
    el.compressHistoryBtn.title = `Older ${count} messages are summarized. Click to compress newer turns too.`;
  } else {
    el.compressHistoryBtn.textContent = 'Compress History';
    el.compressHistoryBtn.title = 'Compress older messages into a rolling summary to slash input tokens';
  }
}

function createStoppedBadge() {
  const badge = document.createElement('span');
  badge.className = 'badge badge-truncated';
  badge.textContent = 'Stopped';
  badge.title = 'You stopped this reply before it finished. Its tokens are not in the counter.';
  return badge;
}

function buildCouncilDrawerElement(reports = [], { open = false } = {}) {
  const details = document.createElement('details');
  details.className = 'council-drawer';
  details.open = open;

  const summary = document.createElement('summary');
  summary.className = 'council-drawer-summary';
  const label = document.createElement('span');
  label.textContent = `Specialist Council (${reports.length} advisor${reports.length === 1 ? '' : 's'}) · Click to view raw inputs`;
  const statusRow = document.createElement('span');
  statusRow.className = 'council-status-row';
  summary.append(label, statusRow);

  const list = document.createElement('div');
  list.className = 'council-list';

  for (const rep of reports) {
    const item = document.createElement('div');
    item.className = 'council-item';
    item.style.setProperty('--seat-color', rep.color || '#4f8cff');

    const head = document.createElement('div');
    head.className = 'council-item-head';
    const left = document.createElement('div');
    const nameStrong = document.createElement('strong');
    nameStrong.textContent = rep.seatName || rep.seatId;
    const roleSpan = document.createElement('span');
    roleSpan.className = 'hint-text';
    roleSpan.textContent = ` · ${rep.seatRole || ''} (${rep.model || ''})`;
    left.append(nameStrong, roleSpan);

    const right = document.createElement('div');
    if (rep.stopped) right.appendChild(createStoppedBadge());
    if (rep.truncated) {
      const warn = document.createElement('span');
      warn.className = 'badge badge-truncated';
      warn.textContent = '⚠ Truncated';
      right.appendChild(warn);
    }
    if (rep.usage?.totalTokens > 0) {
      const tok = document.createElement('span');
      tok.className = 'badge badge-model';
      tok.textContent = `${formatNumber(rep.usage.totalTokens)} tok`;
      right.appendChild(tok);
    }
    head.append(left, right);

    const body = document.createElement('div');
    body.className = 'markdown-body';
    if (rep.content) {
      renderMarkdown(body, rep.content);
    } else {
      body.textContent = 'Working...';
    }

    item.append(head, body);
    list.appendChild(item);
  }

  details.append(summary, list);
  return { details, summaryLabel: label, statusRow, list };
}

function buildWebStepElement(label, step) {
  const details = document.createElement('details');
  details.className = 'council-drawer';
  const summary = document.createElement('summary');
  summary.className = 'council-drawer-summary';
  const body = document.createElement('div');
  body.className = 'council-list markdown-body';

  const count = (n, word, plural) => `${n} ${n === 1 ? word : plural}`;
  if (step.status === 'done') {
    summary.textContent = `${label} (${count(step.sources.length, 'source', 'sources')}, ${count(step.searches, 'search', 'searches')}) · Click to view`;
    const sources = step.sources.map((s, i) => `- ${s.n ?? i + 1}: [${s.title}](${s.url})`).join('\n');
    renderMarkdown(body, `${step.content}\n\n**Sources**\n\n${sources}`);
  } else if (step.status === 'none') {
    summary.textContent = `${label} · Nothing to look up`;
    body.textContent = 'Nothing here needed a web search.';
  } else {
    summary.textContent = `⚠ ${label} failed`;
    body.textContent = `Reason: ${step.error || 'unknown error'}`;
  }
  details.append(summary, body);
  return details;
}

function createMessageCardElement(msg, { streaming = false } = {}) {
  const card = document.createElement('article');
  card.dataset.messageId = msg.id || '';

  if (msg.role === 'user') {
    card.className = 'message-card user';
    const header = document.createElement('div');
    header.className = 'message-header';
    const author = document.createElement('span');
    author.className = 'author-name';
    author.textContent = 'You';
    header.appendChild(author);

    const body = document.createElement('p');
    body.className = 'user-text';
    body.textContent = msg.content || '';
    card.append(header, body);
    return { card, bodyEl: body, metaRight: null };
  }

  const color = msg.color || '#4f8cff';
  card.className = `message-card assistant${msg.isError ? ' error' : ''}`;
  card.style.setProperty('--seat-color', color);

  const header = document.createElement('div');
  header.className = 'message-header';

  const author = document.createElement('div');
  author.className = 'message-author';

  const avatar = document.createElement('span');
  avatar.className = 'seat-avatar';
  avatar.textContent = (msg.seatName || 'A').slice(0, 1).toUpperCase();

  const name = document.createElement('span');
  name.className = 'author-name';
  name.textContent = msg.seatName || msg.seatId || 'AI';

  const roleBadge = document.createElement('span');
  roleBadge.className = 'badge';
  roleBadge.textContent = msg.seatRole || 'Advisor';

  const modelBadge = document.createElement('span');
  modelBadge.className = 'badge badge-model';
  modelBadge.textContent = msg.model || '';

  author.append(avatar, name, roleBadge, modelBadge);

  if (msg.kind === 'debate') {
    const debateBadge = document.createElement('span');
    debateBadge.className = 'badge badge-debate';
    debateBadge.textContent = `Debate R${msg.debateRound || 1}`;
    author.appendChild(debateBadge);
  } else if (msg.kind === 'orchestrator') {
    const orchBadge = document.createElement('span');
    orchBadge.className = 'badge';
    orchBadge.textContent = 'Executive Report';
    author.appendChild(orchBadge);
  }

  const metaRight = document.createElement('div');
  metaRight.className = 'message-meta-right';

  if (streaming) {
    const dot = document.createElement('span');
    dot.className = 'streaming-dot';
    dot.title = 'Streaming response...';
    metaRight.appendChild(dot);
  } else {
    populateMetaRight(metaRight, msg);
  }

  header.append(author, metaRight);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'markdown-body';
  if (msg.content) {
    renderMarkdown(bodyEl, msg.content);
  } else if (streaming) {
    bodyEl.textContent = 'Thinking...';
  }

  card.append(header, bodyEl);
  if (msg.kind === 'orchestrator' && Array.isArray(msg.councilReports) && msg.councilReports.length > 0 && !streaming) {
    const { details } = buildCouncilDrawerElement(msg.councilReports, { open: false });
    card.appendChild(details);
  }
  if (msg.webResearch && !streaming) card.appendChild(buildWebStepElement('Web Research', msg.webResearch));
  if (msg.factCheck && !streaming) card.appendChild(buildWebStepElement('Web Fact-Check', msg.factCheck));
  return { card, bodyEl, metaRight };
}

function populateMetaRight(metaRight, msg) {
  if (!metaRight) return;
  metaRight.replaceChildren();

  if (msg.stopped) metaRight.appendChild(createStoppedBadge());

  if (msg.truncated) {
    const warn = document.createElement('span');
    warn.className = 'badge badge-truncated';
    warn.textContent = '⚠ Truncated';
    warn.title = 'Response hit model output token limit';
    metaRight.appendChild(warn);
  }

  if (msg.usage?.totalTokens > 0) {
    const tok = document.createElement('span');
    tok.className = 'badge badge-model';
    tok.textContent = `${formatNumber(msg.usage.totalTokens)} tok`;
    tok.title = `In: ${msg.usage.inputTokens} | Out: ${msg.usage.outputTokens}`;
    metaRight.appendChild(tok);
  }

  if (msg.content && !msg.isError) {
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-msg-btn';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => copyText(msg.content, `Copied ${msg.seatName}'s reply.`));
    metaRight.appendChild(copyBtn);
  }
}

function appendRoundDivider(label) {
  const div = document.createElement('div');
  div.className = 'round-divider';
  div.textContent = label;
  el.messagesList.appendChild(div);
}

function renderCurrentSession() {
  const sess = state.currentSession;
  if (!sess) return;
  el.sessionTitleInput.value = sess.title || 'New Boardroom Session';
  el.sessionDomainBadge.textContent = sess.domainLabel || 'Business';
  el.openPlanBtn.textContent = sess.outputLabel || 'Approve & Save Plan';
  el.debateFocusInput.placeholder = sess.debateGuidance
    ? `Optional focus (default: ${sess.debateGuidance.slice(0, 62)}...)`
    : 'Optional focus...';

  updateTokenCounter(sess.totals);
  updateCompressButton(sess);
  renderFactCheckToggle();
  renderRoster();
  renderMentionChips();
  renderContextStrip();
  renderPlanSeatSelect();
  renderWelcomeState();

  el.messagesList.replaceChildren();
  const messages = sess.messages || [];
  el.welcomeState.hidden = messages.length > 0;

  let lastDebateRound = 0;
  for (const msg of messages) {
    if (msg.kind === 'debate' && msg.debateRound && msg.debateRound !== lastDebateRound) {
      lastDebateRound = msg.debateRound;
      appendRoundDivider(`AI-to-AI Debate · Round ${msg.debateRound}`);
    } else if (msg.role === 'user') {
      lastDebateRound = 0;
    }
    const { card } = createMessageCardElement(msg);
    el.messagesList.appendChild(card);
  }
  scrollToBottom(true);
}

// ---------------------------------------------------------------------------
// Reusable Seat Card Editor (used in Wizard, Session Team, Global Defaults)
// ---------------------------------------------------------------------------

function renderSeatEditorList(container, seatsArray, onChange, { compact = false } = {}) {
  container.replaceChildren();
  const canRemove = seatsArray.length > 1;

  seatsArray.forEach((seat, index) => {
    const prov = getProviderDef(seat.providerKey || seat.id);
    const keyInfo = state.keyStatus[prov.id] || { hasKey: false };

    const card = document.createElement('div');
    card.className = 'seat-config-card';

    const top = document.createElement('div');
    top.className = 'seat-card-top';

    const identity = document.createElement('div');
    identity.className = 'seat-card-identity';

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'color-input';
    colorInput.value = /^#[0-9a-fA-F]{6}$/.test(seat.color || '') ? seat.color : prov.defaultColor;
    colorInput.title = 'Seat accent color';
    colorInput.addEventListener('input', () => {
      seat.color = colorInput.value;
      onChange();
    });

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'text-input seat-name-input';
    nameInput.value = seat.name;
    nameInput.maxLength = 40;
    nameInput.placeholder = 'Advisor name';
    nameInput.addEventListener('input', () => {
      seat.name = nameInput.value;
      onChange();
    });

    identity.append(colorInput, nameInput);

    const actions = document.createElement('div');
    actions.className = 'seat-actions';

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'toggle-label';
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = Boolean(seat.enabled);
    toggle.addEventListener('change', () => {
      seat.enabled = toggle.checked;
      onChange();
    });
    const toggleText = document.createElement('span');
    toggleText.textContent = 'On';
    toggleLabel.append(toggle, toggleText);
    actions.appendChild(toggleLabel);

    if (!compact) {
      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'btn btn-ghost btn-sm';
      dupBtn.textContent = 'Duplicate';
      dupBtn.addEventListener('click', () => {
        if (seatsArray.length >= 20) return;
        seatsArray.splice(index + 1, 0, {
          ...seat,
          id: makeDraftSeatId(seat.name),
          name: `${seat.name} Copy`.slice(0, 40),
          modelPresets: [...(seat.modelPresets || prov.modelPresets)],
        });
        onChange();
        renderSeatEditorList(container, seatsArray, onChange, { compact });
      });
      actions.appendChild(dupBtn);
    }

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-danger-ghost btn-sm';
    removeBtn.textContent = 'Remove';
    removeBtn.disabled = !canRemove;
    removeBtn.addEventListener('click', () => {
      if (seatsArray.length <= 1) return;
      seatsArray.splice(index, 1);
      onChange();
      renderSeatEditorList(container, seatsArray, onChange, { compact });
    });
    actions.appendChild(removeBtn);

    top.append(identity, actions);

    const grid = document.createElement('div');
    grid.className = 'seat-grid';

    // Provider select
    const provField = document.createElement('label');
    provField.className = 'field';
    const provSpan = document.createElement('span');
    provSpan.textContent = 'Provider';
    const provSelect = document.createElement('select');
    provSelect.className = 'text-input';
    for (const p of state.providers) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      if (p.id === prov.id) opt.selected = true;
      provSelect.appendChild(opt);
    }
    const keyHint = document.createElement('span');
    keyHint.className = 'provider-hint';
    keyHint.textContent = `Uses ${prov.envVar}${keyInfo.hasKey ? ' (saved)' : ' (missing)'}`;
    provSelect.addEventListener('change', () => {
      const oldProv = getProviderDef(seat.providerKey);
      const nextProv = getProviderDef(provSelect.value);
      seat.providerKey = nextProv.id;
      seat.provider = nextProv.driver;
      seat.envVar = nextProv.envVar;
      seat.modelPresets = [...nextProv.modelPresets];
      if (!seat.model || oldProv.modelPresets.includes(seat.model)) {
        seat.model = nextProv.defaultModel;
      }
      seat.baseUrl = nextProv.driver === 'openai-compat'
        ? (seat.baseUrl && seat.baseUrl !== oldProv.defaultBaseUrl ? seat.baseUrl : nextProv.defaultBaseUrl)
        : '';
      onChange();
      renderSeatEditorList(container, seatsArray, onChange, { compact });
    });
    provField.append(provSpan, provSelect, keyHint);

    // Role
    const roleField = document.createElement('label');
    roleField.className = 'field';
    const roleSpan = document.createElement('span');
    roleSpan.textContent = 'Role Title';
    const roleInput = document.createElement('input');
    roleInput.type = 'text';
    roleInput.className = 'text-input';
    roleInput.maxLength = 80;
    roleInput.value = seat.role;
    roleInput.addEventListener('input', () => {
      seat.role = roleInput.value;
      onChange();
    });
    roleField.append(roleSpan, roleInput);

    // Model ID
    const modelField = document.createElement('label');
    modelField.className = 'field';
    const modelSpan = document.createElement('span');
    modelSpan.textContent = 'Model ID (preset or custom)';
    const modelInput = document.createElement('input');
    modelInput.type = 'text';
    modelInput.className = 'text-input';
    modelInput.maxLength = 120;
    modelInput.value = seat.model;
    const listId = `presets_${container.id}_${prov.id}_${index}`;
    modelInput.setAttribute('list', listId);
    const datalist = document.createElement('datalist');
    datalist.id = listId;
    for (const preset of prov.modelPresets || []) {
      const opt = document.createElement('option');
      opt.value = preset;
      datalist.appendChild(opt);
    }
    modelInput.addEventListener('input', () => {
      seat.model = modelInput.value;
      onChange();
    });
    modelField.append(modelSpan, modelInput, datalist);

    grid.append(provField, roleField, modelField);

    if (prov.driver === 'openai-compat') {
      const urlField = document.createElement('label');
      urlField.className = 'field';
      const urlSpan = document.createElement('span');
      urlSpan.textContent = 'API Base URL';
      const urlInput = document.createElement('input');
      urlInput.type = 'url';
      urlInput.className = 'text-input';
      urlInput.value = seat.baseUrl || prov.defaultBaseUrl || '';
      urlInput.addEventListener('input', () => {
        seat.baseUrl = urlInput.value;
        onChange();
      });
      urlField.append(urlSpan, urlInput);
      grid.appendChild(urlField);
    }

    const promptField = document.createElement('label');
    promptField.className = 'field';
    const promptSpan = document.createElement('span');
    promptSpan.textContent = 'System Persona / Perspective';
    const promptTextarea = document.createElement('textarea');
    promptTextarea.className = 'seat-textarea';
    promptTextarea.rows = compact ? 2 : 3;
    promptTextarea.maxLength = 3000;
    promptTextarea.value = seat.systemPrompt;
    promptTextarea.addEventListener('input', () => {
      seat.systemPrompt = promptTextarea.value;
      onChange();
    });
    promptField.append(promptSpan, promptTextarea);

    card.append(top, grid, promptField);
    container.appendChild(card);
  });
}

function createSeatFromTemplate(templateKey, countFallback) {
  if (templateKey && SEAT_TEMPLATES[templateKey]) {
    const tpl = SEAT_TEMPLATES[templateKey];
    const prov = getProviderDef(tpl.providerKey);
    return {
      id: makeDraftSeatId(tpl.name),
      providerKey: prov.id,
      provider: prov.driver,
      envVar: prov.envVar,
      baseUrl: prov.defaultBaseUrl,
      name: tpl.name,
      role: tpl.role,
      model: tpl.model,
      modelPresets: [...prov.modelPresets],
      color: tpl.color,
      enabled: tpl.enabled,
      systemPrompt: tpl.systemPrompt,
    };
  }
  const prov = getProviderDef('gemini');
  return {
    id: makeDraftSeatId(`agent-${countFallback}`),
    providerKey: prov.id,
    provider: prov.driver,
    envVar: prov.envVar,
    baseUrl: prov.defaultBaseUrl,
    name: `Advisor ${countFallback}`,
    role: 'Strategic Advisor',
    model: prov.defaultModel,
    modelPresets: [...prov.modelPresets],
    color: prov.defaultColor,
    enabled: true,
    systemPrompt: `You are Advisor ${countFallback}, serving on an AI Boardroom. Challenge weak assumptions constructively, reference other boardroom members directly by name, and stay concise.`,
  };
}

// ---------------------------------------------------------------------------
// New Session Wizard
// ---------------------------------------------------------------------------

function selectWizardDomain(domainId) {
  const domain = getDomainDef(domainId);
  if (!domain) return;
  state.wizardDomainId = domain.id;
  state.wizardDomainMeta = {
    domainId: domain.id,
    domainLabel: domain.name,
    debateGuidance: domain.debateGuidance,
    outputLabel: domain.outputLabel,
    synthesisSections: [...domain.synthesisSections],
  };
  el.wizardDomainLabelInput.value = domain.name;
  el.wizardTitleInput.value = domain.id === 'tutorial'
    ? 'DADAIC Tutorial Upgrade Session'
    : domain.id === 'investing'
      ? 'Stock Analysis Session'
      : domain.id === 'software'
        ? 'Architecture Review Session'
        : domain.id === 'content'
          ? 'Content Strategy Session'
          : 'New Boardroom Session';

  const baseSeats = domain.seats?.length > 0 ? domain.seats : state.globalSeats;
  state.wizardSeats = cloneSeats(baseSeats);
  renderWizardDomainGrid();
  renderSeatEditorList(el.wizardSeatsContainer, state.wizardSeats, () => {}, { compact: true });
}

function renderWizardDomainGrid() {
  el.wizardDomainGrid.replaceChildren();
  for (const domain of state.domains) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `domain-card${state.wizardDomainId === domain.id ? ' selected' : ''}`;

    const head = document.createElement('div');
    head.className = 'domain-card-head';
    const title = document.createElement('strong');
    title.textContent = domain.name;
    head.appendChild(title);

    if (domain.isCustom) {
      const del = document.createElement('span');
      del.className = 'context-chip-btn remove';
      del.textContent = '×';
      del.title = 'Delete custom preset';
      del.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (!confirm(`Delete custom preset "${domain.name}"?`)) return;
        try {
          const data = await apiJson(`/api/domains/custom/${encodeURIComponent(domain.id)}`, {
            method: 'DELETE',
          });
          state.domains = data.domains;
          if (state.wizardDomainId === domain.id) {
            selectWizardDomain('business');
          } else {
            renderWizardDomainGrid();
          }
          renderCustomPresetsList();
          showToast('Custom preset deleted.');
        } catch (err) {
          showToast(err.message, true);
        }
      });
      head.appendChild(del);
    }

    const desc = document.createElement('p');
    desc.textContent = domain.description || 'Custom saved boardroom team.';

    const meta = document.createElement('span');
    meta.className = 'domain-card-meta';
    meta.textContent = `${domain.seats?.length || 0} seat${domain.seats?.length === 1 ? '' : 's'} · ${domain.outputLabel}`;

    card.append(head, desc, meta);
    card.addEventListener('click', () => selectWizardDomain(domain.id));
    el.wizardDomainGrid.appendChild(card);
  }
}

function openNewSessionWizard() {
  el.wizardTopicInput.value = '';
  el.wizardRecommendStatus.hidden = true;
  selectWizardDomain('business');
  el.newSessionDialog.showModal();
}

async function recommendTeamWithAI() {
  const topic = el.wizardTopicInput.value.trim();
  if (!topic) {
    showToast('Enter a topic first for AI team recommendation.', true);
    el.wizardTopicInput.focus();
    return;
  }

  try {
    el.recommendTeamBtn.disabled = true;
    el.wizardRecommendStatus.hidden = false;
    el.wizardRecommendStatus.textContent = 'Designing contrasting roles & selecting models...';

    const data = await apiJson('/api/domains/recommend', {
      method: 'POST',
      body: JSON.stringify({
        topic,
        count: Number(el.wizardAgentCount.value) || 3,
      }),
    });

    const rec = data.recommendation;
    state.wizardDomainId = 'custom';
    state.wizardDomainMeta = {
      domainId: 'custom',
      domainLabel: rec.domainLabel,
      debateGuidance: rec.debateGuidance,
      outputLabel: rec.outputLabel,
      synthesisSections: rec.synthesisSections,
    };
    el.wizardTitleInput.value = rec.suggestedTitle;
    el.wizardDomainLabelInput.value = rec.domainLabel;
    state.wizardSeats = cloneSeats(rec.seats);
    renderWizardDomainGrid();
    renderSeatEditorList(el.wizardSeatsContainer, state.wizardSeats, () => {}, { compact: true });
    el.wizardRecommendStatus.textContent = `Team generated by ${data.generatedBy}. Review/edit below, then click Start Session.`;
  } catch (err) {
    el.wizardRecommendStatus.textContent = `Error: ${err.message}`;
    showToast(err.message, true);
  } finally {
    el.recommendTeamBtn.disabled = false;
  }
}

async function confirmCreateSession() {
  if (!state.wizardSeats.length) {
    showToast('Keep at least one seat for this session.', true);
    return;
  }
  const meta = state.wizardDomainMeta || {};
  try {
    el.startSessionBtn.disabled = true;
    const data = await apiJson('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        title: el.wizardTitleInput.value.trim() || 'New Boardroom Session',
        domainId: meta.domainId || state.wizardDomainId,
        domainLabel: el.wizardDomainLabelInput.value.trim() || meta.domainLabel,
        debateGuidance: meta.debateGuidance,
        outputLabel: meta.outputLabel,
        synthesisSections: meta.synthesisSections,
        seats: state.wizardSeats.map((s) => ({
          id: s.id,
          providerKey: s.providerKey,
          name: String(s.name || '').trim(),
          enabled: Boolean(s.enabled),
          color: s.color,
          model: String(s.model || '').trim(),
          role: String(s.role || '').trim(),
          systemPrompt: String(s.systemPrompt || '').trim(),
          baseUrl: String(s.baseUrl || '').trim(),
        })),
      }),
    });
    state.currentSession = data.session;
    el.newSessionDialog.close();
    await loadSessions();
    renderCurrentSession();
    el.promptInput.focus();
    showToast(`Started "${data.session.title}"`);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.startSessionBtn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Context Attachments Modal
// ---------------------------------------------------------------------------

function switchContextTab(tab) {
  const isWs = tab === 'workspace';
  el.ctxTabWorkspaceBtn.classList.toggle('active', isWs);
  el.ctxTabWorkspaceBtn.setAttribute('aria-selected', String(isWs));
  el.ctxTabUploadBtn.classList.toggle('active', !isWs);
  el.ctxTabUploadBtn.setAttribute('aria-selected', String(!isWs));
  el.ctxTabWorkspacePanel.hidden = !isWs;
  el.ctxTabUploadPanel.hidden = isWs;
}

async function fetchWorkspaceFiles(query = '') {
  try {
    const data = await apiJson(`/api/workspace-files?q=${encodeURIComponent(query)}`);
    state.workspaceFiles = data.files || [];
    renderWorkspaceFilesList();
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderWorkspaceFilesList() {
  el.workspaceFilesList.replaceChildren();
  if (!state.workspaceFiles.length) {
    const empty = document.createElement('div');
    empty.className = 'sidebar-empty';
    empty.textContent = 'No matching safe text/code files found.';
    el.workspaceFilesList.appendChild(empty);
    return;
  }

  const attachedPaths = new Set(
    (state.currentSession?.contexts || [])
      .filter((c) => c.type === 'workspace-file')
      .map((c) => c.relativePath)
  );

  for (const file of state.workspaceFiles) {
    const row = document.createElement('div');
    row.className = 'workspace-file-row';

    const p = document.createElement('span');
    p.className = 'workspace-file-path';
    p.textContent = file.relativePath;
    p.title = file.relativePath;

    const sz = document.createElement('span');
    sz.className = 'workspace-file-size';
    sz.textContent = formatBytes(file.sizeBytes);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = attachedPaths.has(file.relativePath) ? 'btn btn-ghost btn-sm' : 'btn btn-secondary btn-sm';
    btn.textContent = attachedPaths.has(file.relativePath) ? 'Re-attach' : 'Attach';
    btn.addEventListener('click', () => attachWorkspaceFile(file.relativePath));

    row.append(p, sz, btn);
    el.workspaceFilesList.appendChild(row);
  }
}

function renderAttachedContextsModal() {
  const contexts = state.currentSession?.contexts || [];
  const totalChars = Number(state.currentSession?.contextChars || 0);
  el.contextUsageMeter.textContent = `${totalChars.toLocaleString()} / ${state.maxSessionContextChars.toLocaleString()} chars`;

  el.attachedContextsList.replaceChildren();
  if (!contexts.length) {
    const empty = document.createElement('div');
    empty.className = 'sidebar-empty';
    empty.textContent = 'No files or notes attached yet.';
    el.attachedContextsList.appendChild(empty);
    return;
  }

  for (const ctx of contexts) {
    const row = document.createElement('div');
    row.className = 'attached-context-row';

    const info = document.createElement('span');
    info.className = 'workspace-file-path';
    info.textContent = `${ctx.relativePath || ctx.name} (${ctx.charCount.toLocaleString()} chars${ctx.truncated ? ', truncated' : ''})`;

    const btns = document.createElement('div');
    btns.className = 'btn-row';
    if (ctx.type === 'workspace-file') {
      const refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'btn btn-ghost btn-sm';
      refBtn.textContent = 'Refresh';
      refBtn.addEventListener('click', () => refreshContextItem(ctx.id));
      btns.appendChild(refBtn);
    }
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn btn-danger-ghost btn-sm';
    rmBtn.textContent = 'Remove';
    rmBtn.addEventListener('click', () => removeContextItem(ctx.id));
    btns.appendChild(rmBtn);

    row.append(info, btns);
    el.attachedContextsList.appendChild(row);
  }
}

async function openContextDialog() {
  if (!state.currentSession) return;
  switchContextTab('workspace');
  renderAttachedContextsModal();
  el.contextDialog.showModal();
  await fetchWorkspaceFiles(el.workspaceSearchInput.value.trim());
}

async function attachWorkspaceFile(relativePath) {
  if (!state.currentSession) return;
  try {
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/context`, {
      method: 'POST',
      body: JSON.stringify({ type: 'workspace-file', relativePath }),
    });
    state.currentSession = data.session;
    renderContextStrip();
    renderAttachedContextsModal();
    renderWorkspaceFilesList();
    loadSessions();
    showToast(`Attached ${data.context.name}`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function attachUploadedFile(file) {
  if (!file || !state.currentSession) return;
  try {
    const content = await file.text();
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/context`, {
      method: 'POST',
      body: JSON.stringify({ type: 'upload', name: file.name, content }),
    });
    state.currentSession = data.session;
    renderContextStrip();
    renderAttachedContextsModal();
    loadSessions();
    el.contextFileInput.value = '';
    showToast(`Attached ${file.name}`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function attachPastedNote() {
  if (!state.currentSession) return;
  const name = el.contextNoteTitle.value.trim() || 'Pasted Note';
  const content = el.contextNoteContent.value;
  if (!content.trim()) {
    showToast('Paste some content first.', true);
    return;
  }
  try {
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/context`, {
      method: 'POST',
      body: JSON.stringify({ type: 'note', name, content }),
    });
    state.currentSession = data.session;
    el.contextNoteTitle.value = '';
    el.contextNoteContent.value = '';
    renderContextStrip();
    renderAttachedContextsModal();
    loadSessions();
    showToast(`Attached "${name}"`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function refreshContextItem(contextId) {
  if (!state.currentSession) return;
  try {
    const data = await apiJson(
      `/api/sessions/${encodeURIComponent(state.currentSession.id)}/context/${encodeURIComponent(contextId)}/refresh`,
      { method: 'POST' }
    );
    state.currentSession = data.session;
    renderContextStrip();
    renderAttachedContextsModal();
    showToast(`Refreshed ${data.context.name} from disk.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function removeContextItem(contextId) {
  if (!state.currentSession) return;
  try {
    const data = await apiJson(
      `/api/sessions/${encodeURIComponent(state.currentSession.id)}/context/${encodeURIComponent(contextId)}`,
      { method: 'DELETE' }
    );
    state.currentSession = data.session;
    renderContextStrip();
    renderAttachedContextsModal();
    renderWorkspaceFilesList();
    loadSessions();
    showToast('Removed attachment.');
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------------------------------------------------------------------------
// Chat & Debate Streaming Handlers
// ---------------------------------------------------------------------------

// Ask the server to stop, so it can save the partial reply and send it back.
// If that fails, drop the connection, which stops the reply too.
async function stopActiveRun() {
  const controller = state.activeAbort;
  if (!controller) return;
  try {
    await apiJson(`/api/runs/${encodeURIComponent(state.activeRunId)}/stop`, { method: 'POST' });
  } catch {
    controller.abort();
  }
}

async function sendChatMessage() {
  if (state.isStreaming || !state.currentSession) return;
  const prompt = el.promptInput.value.trim();
  if (!prompt) return;

  el.promptInput.value = '';
  el.welcomeState.hidden = true;

  const controller = new AbortController();
  state.activeAbort = controller;
  state.activeRunId = crypto.randomUUID();
  setStreamingUI(true);

  const liveCards = new Map();
  let liveCouncil = null;
  let renderChain = Promise.resolve();
  // The Chair's card exists before its seat_start, so an early stop or failure can still use it.
  const findLiveCard = (messageId) =>
    liveCards.get(messageId) || (liveCouncil?.messageId === messageId ? liveCouncil : undefined);

  const ensureLiveCouncilCard = (messageId, seats = []) => {
    if (liveCouncil && liveCouncil.messageId === messageId) return liveCouncil;
    const created = createMessageCardElement({
      id: messageId,
      role: 'assistant',
      seatId: 'orchestrator',
      seatName: 'Orchestrator (Chair)',
      seatRole: 'Boardroom Chair',
      color: '#7c3aed',
      model: 'preparing...',
      kind: 'orchestrator',
      content: '',
    }, { streaming: true });
    created.bodyEl.textContent = 'Consulting specialist council in parallel...';

    const drawer = buildCouncilDrawerElement([], { open: false });
    drawer.summaryLabel.textContent = `Specialist Council (${seats.length} advisor${seats.length === 1 ? '' : 's'}) · Consulting...`;
    created.card.appendChild(drawer.details);
    el.messagesList.appendChild(created.card);

    liveCouncil = {
      messageId,
      ...created,
      text: '',
      drawer,
      items: new Map(),
      doneCount: 0,
      totalCount: seats.length,
    };
    scrollToBottom(true);
    return liveCouncil;
  };

  try {
    const resp = await fetch(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, mode: state.mode, runId: state.activeRunId }),
      signal: controller.signal,
    });

    await consumeSse(resp, (event, data) => {
      if (event === 'user_saved') {
        state.currentSession.messages.push(data.message);
        state.currentSession.title = data.sessionTitle || state.currentSession.title;
        el.sessionTitleInput.value = state.currentSession.title;
        const { card } = createMessageCardElement(data.message);
        el.messagesList.appendChild(card);
        updateTokenCounter(data.totals);
        scrollToBottom(true);
      } else if (event === 'orchestrator_stage') {
        if (data.stage === 'research') {
          ensureLiveCouncilCard(data.messageId, data.seats || [])
            .bodyEl.textContent = 'Looking up current facts on the web...';
        } else if (data.stage === 'specialists') {
          ensureLiveCouncilCard(data.messageId, data.seats || [])
            .bodyEl.textContent = 'Consulting specialist council in parallel...';
        } else if (data.stage === 'fact_check' && liveCouncil) {
          liveCouncil.bodyEl.textContent = 'Checking the specialists\' claims on the web...';
        } else if (data.stage === 'synthesizing' && liveCouncil) {
          liveCouncil.bodyEl.textContent = 'Synthesizing executive report...';
          const modelBadge = liveCouncil.card.querySelector('.badge-model');
          if (modelBadge && data.model) modelBadge.textContent = data.model;
          liveCouncil.drawer.summaryLabel.textContent =
            `Specialist Council (${liveCouncil.totalCount} advisor${liveCouncil.totalCount === 1 ? '' : 's'}) · Click to view raw inputs`;
        }
      } else if (event === 'web_research_done') {
        liveCouncil?.card.appendChild(buildWebStepElement('Web Research', data.webResearch));
      } else if (event === 'fact_check_done') {
        liveCouncil?.card.appendChild(buildWebStepElement('Web Fact-Check', data.factCheck));
      } else if (event === 'council_seat_start') {
        const c = ensureLiveCouncilCard(data.messageId, []);
        const item = document.createElement('div');
        item.className = 'council-item';
        item.style.setProperty('--seat-color', data.color || '#4f8cff');
        const head = document.createElement('div');
        head.className = 'council-item-head';
        const left = document.createElement('div');
        left.innerHTML = '';
        const ns = document.createElement('strong');
        ns.textContent = data.seatName;
        const rs = document.createElement('span');
        rs.className = 'hint-text';
        rs.textContent = ` · ${data.seatRole} (${data.model})`;
        left.append(ns, rs);
        const right = document.createElement('span');
        right.className = 'hint-text';
        right.textContent = 'Thinking...';
        head.append(left, right);
        const body = document.createElement('div');
        body.className = 'markdown-body';
        item.append(head, body);
        c.drawer.list.appendChild(item);

        const pill = document.createElement('span');
        pill.className = 'badge';
        pill.textContent = `${data.seatName} …`;
        c.drawer.statusRow.appendChild(pill);

        c.items.set(data.seatId, { item, body, right, pill, text: '' });
      } else if (event === 'council_seat_delta') {
        const entry = liveCouncil?.items.get(data.seatId);
        if (!entry) return;
        entry.text += data.delta;
        const snapshot = entry.text;
        renderChain = renderChain.then(() => renderMarkdown(entry.body, snapshot));
      } else if (event === 'council_seat_done') {
        if (!liveCouncil) return;
        const rep = data.report;
        const entry = liveCouncil.items.get(rep.seatId);
        if (entry) {
          entry.right.textContent = rep.usage?.totalTokens
            ? `${formatNumber(rep.usage.totalTokens)} tok${rep.truncated ? ' · ⚠ Truncated' : ''}`
            : (rep.truncated ? '⚠ Truncated' : 'Done');
          if (rep.stopped) entry.right.textContent = 'Stopped';
          entry.pill.textContent = `${rep.seatName} ${rep.stopped ? '■' : '✓'}`;
          renderChain = renderChain.then(() => renderMarkdown(entry.body, rep.content));
        }
      } else if (event === 'council_seat_error') {
        const entry = liveCouncil?.items.get(data.seatId);
        if (entry) {
          entry.right.textContent = data.error || 'Error';
          entry.pill.textContent = `${data.seatName} ✗`;
        }
      } else if (event === 'seat_start') {
        if (data.kind === 'orchestrator' && liveCouncil && liveCouncil.messageId === data.messageId) {
          liveCards.set(data.messageId, liveCouncil);
          const modelBadge = liveCouncil.card.querySelector('.badge-model');
          if (modelBadge && data.model) modelBadge.textContent = data.model;
          return;
        }
        const created = createMessageCardElement({
          id: data.messageId,
          role: 'assistant',
          seatId: data.seatId,
          seatName: data.seatName,
          seatRole: data.seatRole,
          color: data.color,
          model: data.model,
          kind: data.kind,
          content: '',
        }, { streaming: true });
        el.messagesList.appendChild(created.card);
        liveCards.set(data.messageId, { ...created, text: '' });
        scrollToBottom(true);
      } else if (event === 'seat_delta') {
        const entry = liveCards.get(data.messageId);
        if (!entry) return;
        entry.text += data.delta;
        const snapshot = entry.text;
        renderChain = renderChain.then(async () => {
          await renderMarkdown(entry.bodyEl, snapshot);
          scrollToBottom(false);
        });
      } else if (event === 'seat_done') {
        const entry = findLiveCard(data.message.id);
        state.currentSession.messages.push(data.message);
        if (entry) {
          renderChain = renderChain.then(async () => {
            await renderMarkdown(entry.bodyEl, data.message.content);
            populateMetaRight(entry.metaRight, data.message);
            if (data.message.kind === 'orchestrator' && entry.drawer) {
              entry.drawer.summaryLabel.textContent =
                `Specialist Council (${(data.message.councilReports || []).length} advisor${(data.message.councilReports || []).length === 1 ? '' : 's'}) · Click to view raw inputs`;
            }
            scrollToBottom(false);
          });
        }
      } else if (event === 'seat_error') {
        const entry = findLiveCard(data.messageId);
        if (entry) {
          // Wait for queued renders, or a late one would overwrite the error.
          renderChain = renderChain.then(() => {
            entry.card.classList.add('error');
            entry.bodyEl.textContent = data.error || 'Error generating response.';
            entry.metaRight?.replaceChildren();
            if (entry.drawer) {
              entry.drawer.summaryLabel.textContent = 'Specialist Council · Click to view details';
            }
          });
        }
      } else if (event === 'turn_complete') {
        state.currentSession.totals = data.totals;
        updateTokenCounter(data.totals);
      }
    });

    await renderChain;
    await loadSessions();
  } catch (err) {
    if (err.name !== 'AbortError') {
      showToast(err.message, true);
      if (!state.currentSession.messages.length) el.welcomeState.hidden = false;
      if (!el.promptInput.value) el.promptInput.value = prompt;
    }
  } finally {
    state.activeAbort = null;
    state.activeRunId = null;
    setStreamingUI(false);
  }
}

async function runDebateRound() {
  if (state.isStreaming || !state.currentSession) return;
  if (!state.currentSession.messages.length) {
    showToast('Post an initial topic or prompt before running a debate round.', true);
    return;
  }

  const rounds = Number(el.debateRoundsSelect.value) || 1;
  const focusPrompt = el.debateFocusInput.value.trim();
  const includeScorecard = Boolean(el.debateScorecardCheck.checked);

  const controller = new AbortController();
  state.activeAbort = controller;
  state.activeRunId = crypto.randomUUID();
  setStreamingUI(true);

  const liveCards = new Map();
  let renderChain = Promise.resolve();

  try {
    const resp = await fetch(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/debate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rounds, focusPrompt, includeScorecard, runId: state.activeRunId }),
      signal: controller.signal,
    });

    await consumeSse(resp, (event, data) => {
      if (event === 'round_start') {
        appendRoundDivider(
          `AI-to-AI Debate · Round ${data.round} of ${data.totalRounds}${data.includeScorecard ? ' · Scorecard' : ''}`
        );
        scrollToBottom(true);
      } else if (event === 'seat_start') {
        const created = createMessageCardElement({
          id: data.messageId,
          role: 'assistant',
          seatId: data.seatId,
          seatName: data.seatName,
          seatRole: data.seatRole,
          color: data.color,
          model: data.model,
          kind: 'debate',
          debateRound: data.debateRound,
          content: '',
        }, { streaming: true });
        el.messagesList.appendChild(created.card);
        liveCards.set(data.messageId, { ...created, text: '' });
        scrollToBottom(true);
      } else if (event === 'seat_delta') {
        const entry = liveCards.get(data.messageId);
        if (!entry) return;
        entry.text += data.delta;
        const snapshot = entry.text;
        renderChain = renderChain.then(async () => {
          await renderMarkdown(entry.bodyEl, snapshot);
          scrollToBottom(false);
        });
      } else if (event === 'seat_done') {
        const entry = liveCards.get(data.message.id);
        state.currentSession.messages.push(data.message);
        if (entry) {
          renderChain = renderChain.then(async () => {
            await renderMarkdown(entry.bodyEl, data.message.content);
            populateMetaRight(entry.metaRight, data.message);
            scrollToBottom(false);
          });
        }
      } else if (event === 'seat_error') {
        const entry = liveCards.get(data.messageId);
        if (entry) {
          entry.card.classList.add('error');
          entry.bodyEl.textContent = data.error || 'Error during debate.';
          entry.metaRight?.replaceChildren();
        }
      } else if (event === 'debate_complete') {
        state.currentSession.totals = data.totals;
        updateTokenCounter(data.totals);
        if (!data.aborted) showToast('Debate round complete.');
      }
    });

    await renderChain;
    await loadSessions();
  } catch (err) {
    if (err.name !== 'AbortError') showToast(err.message, true);
  } finally {
    state.activeAbort = null;
    state.activeRunId = null;
    setStreamingUI(false);
  }
}

// ---------------------------------------------------------------------------
// Settings Dialog (API Keys, This Session's Team, Global Defaults & Presets)
// ---------------------------------------------------------------------------

function switchSettingsTab(tab) {
  const isKeys = tab === 'keys';
  const isSession = tab === 'sessionSeats';
  const isSkill = tab === 'skill';
  const isGlobal = tab === 'globalSeats';
  el.tabKeysBtn.classList.toggle('active', isKeys);
  el.tabKeysBtn.setAttribute('aria-selected', String(isKeys));
  el.tabSessionSeatsBtn.classList.toggle('active', isSession);
  el.tabSessionSeatsBtn.setAttribute('aria-selected', String(isSession));
  el.tabSkillBtn.classList.toggle('active', isSkill);
  el.tabSkillBtn.setAttribute('aria-selected', String(isSkill));
  el.tabGlobalSeatsBtn.classList.toggle('active', isGlobal);
  el.tabGlobalSeatsBtn.setAttribute('aria-selected', String(isGlobal));
  el.tabKeysPanel.hidden = !isKeys;
  el.tabSessionSeatsPanel.hidden = !isSession;
  el.tabSkillPanel.hidden = !isSkill;
  el.tabGlobalSeatsPanel.hidden = !isGlobal;
}

function renderSessionOrchSelector() {
  el.sessionOrchProviderSelect.replaceChildren();
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = 'Auto (Best Configured)';
  el.sessionOrchProviderSelect.appendChild(autoOpt);

  for (const p of state.providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.label;
    el.sessionOrchProviderSelect.appendChild(opt);
  }
  const current = state.currentSession?.orchestrator;
  el.sessionOrchProviderSelect.value = current?.providerKey || '';
  el.sessionOrchModelInput.value = current?.model || '';
}

function renderSkillForm() {
  el.skillEnabledCheck.checked = Boolean(state.boardroomSkill?.enabled);
  el.skillRulesTextarea.value = state.boardroomSkill?.rules || '';
}

async function saveSessionOrchestrator() {
  if (!state.currentSession) return;
  const providerKey = el.sessionOrchProviderSelect.value;
  const model = el.sessionOrchModelInput.value.trim();
  const orchestrator = providerKey ? { providerKey, model } : null;
  try {
    el.saveSessionOrchBtn.disabled = true;
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ orchestrator }),
    });
    state.currentSession = data.session;
    showToast(orchestrator ? `Chair set to ${providerKey} (${model || 'default'})` : 'Chair set to Auto.');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.saveSessionOrchBtn.disabled = false;
  }
}

async function saveSkill(reset = false) {
  try {
    el.saveSkillBtn.disabled = true;
    el.resetSkillBtn.disabled = true;
    const body = reset
      ? { reset: true }
      : { enabled: el.skillEnabledCheck.checked, rules: el.skillRulesTextarea.value.trim() };
    const data = await apiJson('/api/config/skill', {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    state.boardroomSkill = data.boardroomSkill;
    renderSkillForm();
    showToast(reset ? 'Boardroom Skill reset to defaults.' : 'Boardroom Skill saved!');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.saveSkillBtn.disabled = false;
    el.resetSkillBtn.disabled = false;
  }
}

async function compressCurrentSessionHistory() {
  if (!state.currentSession || state.isStreaming) return;
  if ((state.currentSession.messages || []).length < 4) {
    showToast('Need at least 4 messages before compressing history.', true);
    return;
  }
  try {
    el.compressHistoryBtn.disabled = true;
    el.compressHistoryBtn.textContent = 'Compressing...';
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/compress`, {
      method: 'POST',
    });
    state.currentSession = data.session;
    updateCompressButton(state.currentSession);
    if (data.compressedCount > 0) {
      showToast(`Compressed ${data.compressedCount} older messages (${formatNumber(data.summaryChars)} chars summary).`);
    } else {
      showToast(data.message || 'History is already compressed.');
    }
  } catch (err) {
    updateCompressButton(state.currentSession);
    showToast(err.message, true);
  } finally {
    el.compressHistoryBtn.disabled = false;
  }
}

function renderKeysForm() {
  el.keysFormContainer.replaceChildren();
  const activeSeats = getCurrentSeats();
  for (const provider of state.providers) {
    const info = state.keyStatus[provider.id] || { hasKey: false, masked: '', envVar: provider.envVar };
    const seatCount = activeSeats.filter((s) => (s.providerKey || s.id) === provider.id).length;
    const card = document.createElement('div');
    card.className = 'key-card';

    const top = document.createElement('div');
    top.className = 'key-card-top';
    const left = document.createElement('div');
    left.className = 'roster-left';
    const dot = document.createElement('span');
    dot.className = 'seat-dot';
    dot.style.backgroundColor = provider.defaultColor;
    const labelWrap = document.createElement('div');
    labelWrap.className = 'roster-names';
    const label = document.createElement('strong');
    label.textContent = `${provider.label} (${info.envVar})`;
    const usageMeta = document.createElement('span');
    usageMeta.textContent = `Used by ${seatCount} seat${seatCount === 1 ? '' : 's'} in current session`;
    labelWrap.append(label, usageMeta);
    left.append(dot, labelWrap);

    const status = document.createElement('span');
    status.className = `status-tag ${info.hasKey ? 'status-ready' : 'status-off'}`;
    status.textContent = info.hasKey ? `Saved (${info.masked})` : 'Not set';
    top.append(left, status);

    const row = document.createElement('div');
    row.className = 'key-input-row';
    const input = document.createElement('input');
    input.type = 'password';
    input.className = 'text-input';
    input.autocomplete = 'off';
    input.dataset.keyProviderId = provider.id;
    input.placeholder = info.hasKey ? 'Enter new key to replace saved key...' : `Paste ${info.envVar}...`;
    row.appendChild(input);

    if (info.hasKey) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-ghost btn-sm';
      clearBtn.textContent = 'Clear';
      clearBtn.addEventListener('click', async () => {
        try {
          const data = await apiJson('/api/config/keys', {
            method: 'POST',
            body: JSON.stringify({ keys: { [provider.id]: { clear: true } } }),
          });
          state.keyStatus = data.keyStatus;
          renderKeysForm();
          renderRoster();
          renderSetupBanner();
          renderPlanSeatSelect();
          showToast(`Cleared ${provider.label} key.`);
        } catch (err) {
          showToast(err.message, true);
        }
      });
      row.appendChild(clearBtn);
    }

    card.append(top, row);
    el.keysFormContainer.appendChild(card);
  }
}

function renderCustomPresetsList() {
  if (!el.customPresetsList) return;
  el.customPresetsList.replaceChildren();
  const customs = state.domains.filter((d) => d.isCustom);
  if (!customs.length) {
    const empty = document.createElement('div');
    empty.className = 'sidebar-empty';
    empty.textContent = 'No custom presets saved yet. Use "Save Team as Preset" inside This Session\'s Team.';
    el.customPresetsList.appendChild(empty);
    return;
  }

  for (const preset of customs) {
    const row = document.createElement('div');
    row.className = 'custom-preset-row';
    const info = document.createElement('div');
    info.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = preset.name;
    const span = document.createElement('span');
    span.className = 'hint-text';
    span.textContent = ` · ${preset.seats.length} seats · ${preset.outputLabel}`;
    info.append(strong, span);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger-ghost btn-sm';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      if (!confirm(`Delete custom preset "${preset.name}"?`)) return;
      try {
        const data = await apiJson(`/api/domains/custom/${encodeURIComponent(preset.id)}`, {
          method: 'DELETE',
        });
        state.domains = data.domains;
        renderCustomPresetsList();
        showToast('Custom preset deleted.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    row.append(info, delBtn);
    el.customPresetsList.appendChild(row);
  }
}

function openSettingsDialog(defaultTab = 'keys') {
  state.draftSessionSeats = cloneSeats(getCurrentSeats());
  state.draftGlobalSeats = cloneSeats(state.globalSeats);
  el.sessionSeatsDirtyHint.classList.remove('seats-dirty-hint');
  el.sessionSeatsDirtyHint.textContent = 'Changes apply only to the current session.';
  el.globalSeatsDirtyHint.classList.remove('seats-dirty-hint');
  el.globalSeatsDirtyHint.textContent = 'Multiple seats share their provider\'s saved API key.';

  renderKeysForm();
  renderSessionOrchSelector();
  renderSkillForm();
  renderSeatEditorList(el.sessionSeatsFormContainer, state.draftSessionSeats, () => {
    el.sessionSeatsDirtyHint.textContent = 'Unsaved session team changes — click "Save Session Team".';
    el.sessionSeatsDirtyHint.classList.add('seats-dirty-hint');
  });
  renderSeatEditorList(el.globalSeatsFormContainer, state.draftGlobalSeats, () => {
    el.globalSeatsDirtyHint.textContent = 'Unsaved global defaults — click "Save Global Defaults".';
    el.globalSeatsDirtyHint.classList.add('seats-dirty-hint');
  });
  renderCustomPresetsList();
  switchSettingsTab(defaultTab);
  el.settingsDialog.showModal();
}

async function saveKeys() {
  const keys = {};
  for (const input of el.keysFormContainer.querySelectorAll('input[data-key-provider-id]')) {
    const val = input.value.trim();
    if (val) keys[input.dataset.keyProviderId] = val;
  }
  if (!Object.keys(keys).length) {
    showToast('Enter at least one new API key to save.', true);
    return;
  }
  try {
    el.saveKeysBtn.disabled = true;
    const data = await apiJson('/api/config/keys', {
      method: 'POST',
      body: JSON.stringify({ keys }),
    });
    state.keyStatus = data.keyStatus;
    renderKeysForm();
    renderRoster();
    renderSetupBanner();
    renderPlanSeatSelect();
    showToast('API keys saved securely to .env!');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.saveKeysBtn.disabled = false;
  }
}

async function saveSessionSeats() {
  if (!state.currentSession || !state.draftSessionSeats.length) return;
  try {
    el.saveSessionSeatsBtn.disabled = true;
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/seats`, {
      method: 'PUT',
      body: JSON.stringify({ seats: state.draftSessionSeats }),
    });
    state.currentSession = data.session;
    state.draftSessionSeats = cloneSeats(data.seats);
    el.sessionSeatsDirtyHint.textContent = 'Changes apply only to the current session.';
    el.sessionSeatsDirtyHint.classList.remove('seats-dirty-hint');
    renderRoster();
    renderMentionChips();
    renderPlanSeatSelect();
    renderWelcomeState();
    loadSessions();
    showToast('Session team saved!');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.saveSessionSeatsBtn.disabled = false;
  }
}

async function saveGlobalSeats() {
  if (!state.draftGlobalSeats.length) return;
  try {
    el.saveGlobalSeatsBtn.disabled = true;
    const data = await apiJson('/api/config/seats', {
      method: 'PUT',
      body: JSON.stringify({ seats: state.draftGlobalSeats }),
    });
    state.globalSeats = data.seats;
    state.draftGlobalSeats = cloneSeats(data.seats);
    el.globalSeatsDirtyHint.textContent = 'Multiple seats share their provider\'s saved API key.';
    el.globalSeatsDirtyHint.classList.remove('seats-dirty-hint');
    showToast('Global default seats saved!');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.saveGlobalSeatsBtn.disabled = false;
  }
}

async function saveTeamAsCustomPreset() {
  const defaultName = state.currentSession?.domainLabel || 'My Custom Team';
  const name = prompt('Enter a name for this reusable team preset:', defaultName);
  if (!name || !name.trim()) return;
  try {
    const data = await apiJson('/api/domains/custom', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        description: `Saved from "${state.currentSession?.title || 'session'}"`,
        debateGuidance: state.currentSession?.debateGuidance,
        outputLabel: state.currentSession?.outputLabel,
        synthesisSections: state.currentSession?.synthesisSections,
        seats: state.draftSessionSeats,
      }),
    });
    state.domains = data.domains;
    renderCustomPresetsList();
    showToast(`Saved custom preset "${data.domain.name}"!`);
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------------------------------------------------------------------------
// Synthesize / Save Document & Plan Viewer
// ---------------------------------------------------------------------------

function renderPlanSeatSelect() {
  el.planSeatSelect.replaceChildren();
  const seats = getCurrentSeats();
  const available = seats.filter((s) => getSeatKeyStatus(s).hasKey);
  const list = available.length ? available : seats;
  for (const seat of list) {
    const opt = document.createElement('option');
    opt.value = seat.id;
    opt.textContent = `${seat.name} (${seat.model})${getSeatKeyStatus(seat).hasKey ? '' : ' — No Key'}`;
    el.planSeatSelect.appendChild(opt);
  }
}

function openPlanDialog() {
  renderPlanSeatSelect();
  el.planDialogTitle.textContent = state.currentSession?.outputLabel || 'Approve & Save Plan';
  el.planTitleInput.value = state.currentSession?.title || 'Boardroom Brief';
  el.planSavedBox.hidden = true;
  el.planStatusText.textContent = '';
  renderMarkdown(el.planPreview, el.planContentTextarea.value || '*Preview will appear here...*');
  el.planDialog.showModal();
}

async function generatePlanDraft() {
  if (!state.currentSession || !state.currentSession.messages.length) {
    showToast('Run a boardroom discussion before generating a brief.', true);
    return;
  }

  const controller = new AbortController();
  state.planAbort = controller;
  el.generatePlanBtn.disabled = true;
  el.stopPlanBtn.hidden = false;
  el.planSavedBox.hidden = true;
  el.planContentTextarea.value = '';
  el.planStatusText.textContent = `Synthesizing (${state.currentSession.domainLabel || 'Boardroom'})...`;

  let text = '';
  let renderChain = Promise.resolve();

  try {
    const resp = await fetch(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seatId: el.planSeatSelect.value,
        planTitle: el.planTitleInput.value.trim() || state.currentSession.title,
      }),
      signal: controller.signal,
    });

    await consumeSse(resp, (event, data) => {
      if (event === 'delta') {
        text += data.delta;
        el.planContentTextarea.value = text;
        const snapshot = text;
        renderChain = renderChain.then(() => renderMarkdown(el.planPreview, snapshot));
      } else if (event === 'done') {
        text = data.content || text;
        el.planContentTextarea.value = text;
        renderChain = renderChain.then(() => renderMarkdown(el.planPreview, text));
        el.planStatusText.textContent = `Synthesized by ${data.seatName} (${formatNumber(data.usage?.totalTokens || 0)} tokens).`;
      } else if (event === 'error') {
        el.planStatusText.textContent = data.error || 'Synthesis stopped.';
      }
    });
    await renderChain;
  } catch (err) {
    if (err.name !== 'AbortError') {
      el.planStatusText.textContent = err.message;
      showToast(err.message, true);
    }
  } finally {
    state.planAbort = null;
    el.generatePlanBtn.disabled = false;
    el.stopPlanBtn.hidden = true;
  }
}

async function saveApprovedPlan() {
  const title = el.planTitleInput.value.trim();
  const content = el.planContentTextarea.value.trim();
  if (!content) {
    showToast('Generate or paste Markdown content before saving.', true);
    return;
  }
  try {
    el.savePlanBtn.disabled = true;
    const data = await apiJson('/api/plans', {
      method: 'POST',
      body: JSON.stringify({ title: title || 'Boardroom Brief', content, sessionId: state.currentSession?.id }),
    });
    const saved = data.plan;
    state.lastSavedPrompt = saved.antigravityPrompt;
    el.planSavedPath.textContent = saved.fullPath;
    el.planSavedPrompt.textContent = saved.antigravityPrompt;
    el.planSavedBox.hidden = false;
    el.planStatusText.textContent = `Saved ${saved.filename}`;
    await loadPlans();
    showToast('Saved to Plans folder!');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.savePlanBtn.disabled = false;
  }
}

async function copyTranscriptMarkdown() {
  if (!state.currentSession?.messages?.length) {
    showToast('No messages in this session to copy yet.', true);
    return;
  }
  try {
    const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}/transcript`);
    const okMsg = data.fullPath
      ? `Copied Markdown transcript! (Mirrored at Transcripts\\${data.filename})`
      : 'Copied Markdown transcript!';
    await copyText(data.markdown, okMsg);
  } catch (err) {
    showToast(err.message, true);
  }
}

function downloadTranscriptMarkdown() {
  if (!state.currentSession?.messages?.length) {
    showToast('No messages in this session to download yet.', true);
    return;
  }
  const url = `/api/sessions/${encodeURIComponent(state.currentSession.id)}/transcript?download=1`;
  const link = document.createElement('a');
  link.href = url;
  link.download = state.currentSession.transcriptFilename || 'transcript.md';
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast('Downloading Markdown transcript...');
}

async function openPlanViewer(filename) {
  try {
    const data = await apiJson(`/api/plans/${encodeURIComponent(filename)}`);
    const plan = data.plan;
    state.viewerPrompt = plan.antigravityPrompt;
    el.planViewerTitle.textContent = plan.title || plan.filename;
    el.planViewerPath.textContent = plan.fullPath;
    el.viewerPromptText.textContent = plan.antigravityPrompt;
    await renderMarkdown(el.viewerMarkdown, plan.content);
    el.planViewerDialog.showModal();
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------------------------------------------------------------------------
// Events & Boot
// ---------------------------------------------------------------------------

function wireEvents() {
  attachDialogFallbacks();

  el.themeToggleBtn.addEventListener('click', cycleTheme);
  el.newSessionBtn.addEventListener('click', () => {
    if (!state.isStreaming) openNewSessionWizard();
  });

  // New Session Wizard
  el.recommendTeamBtn.addEventListener('click', recommendTeamWithAI);
  el.wizardAddSeatBtn.addEventListener('click', () => {
    state.wizardSeats.push(createSeatFromTemplate(null, state.wizardSeats.length + 1));
    renderSeatEditorList(el.wizardSeatsContainer, state.wizardSeats, () => {}, { compact: true });
  });
  el.startSessionBtn.addEventListener('click', confirmCreateSession);

  // Context Attachments
  el.openContextBtn.addEventListener('click', openContextDialog);
  el.ctxTabWorkspaceBtn.addEventListener('click', () => switchContextTab('workspace'));
  el.ctxTabUploadBtn.addEventListener('click', () => switchContextTab('upload'));
  let searchDebounce = null;
  el.workspaceSearchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => fetchWorkspaceFiles(el.workspaceSearchInput.value.trim()), 200);
  });
  el.workspaceRefreshBtn.addEventListener('click', () => fetchWorkspaceFiles(el.workspaceSearchInput.value.trim()));
  el.contextFileInput.addEventListener('change', (ev) => attachUploadedFile(ev.target.files?.[0]));
  el.attachNoteBtn.addEventListener('click', attachPastedNote);

  // Settings
  el.openSettingsBtn.addEventListener('click', () => openSettingsDialog('keys'));
  el.bannerAddKeysBtn.addEventListener('click', () => openSettingsDialog('keys'));
  el.manageRosterBtn.addEventListener('click', () => openSettingsDialog('sessionSeats'));
  el.tabKeysBtn.addEventListener('click', () => switchSettingsTab('keys'));
  el.tabSessionSeatsBtn.addEventListener('click', () => switchSettingsTab('sessionSeats'));
  el.tabSkillBtn.addEventListener('click', () => switchSettingsTab('skill'));
  el.tabGlobalSeatsBtn.addEventListener('click', () => switchSettingsTab('globalSeats'));
  el.saveKeysBtn.addEventListener('click', saveKeys);
  el.saveSessionOrchBtn.addEventListener('click', saveSessionOrchestrator);
  el.saveSkillBtn.addEventListener('click', () => saveSkill(false));
  el.resetSkillBtn.addEventListener('click', () => saveSkill(true));
  el.compressHistoryBtn.addEventListener('click', compressCurrentSessionHistory);

  el.addSessionSeatBtn.addEventListener('click', () => {
    state.draftSessionSeats.push(createSeatFromTemplate(null, state.draftSessionSeats.length + 1));
    el.sessionSeatsDirtyHint.textContent = 'Unsaved session team changes — click "Save Session Team".';
    el.sessionSeatsDirtyHint.classList.add('seats-dirty-hint');
    renderSeatEditorList(el.sessionSeatsFormContainer, state.draftSessionSeats, () => {
      el.sessionSeatsDirtyHint.textContent = 'Unsaved session team changes — click "Save Session Team".';
      el.sessionSeatsDirtyHint.classList.add('seats-dirty-hint');
    });
  });
  for (const tplBtn of document.querySelectorAll('[data-session-template]')) {
    tplBtn.addEventListener('click', () => {
      state.draftSessionSeats.push(createSeatFromTemplate(tplBtn.dataset.sessionTemplate, state.draftSessionSeats.length + 1));
      el.sessionSeatsDirtyHint.textContent = 'Unsaved session team changes — click "Save Session Team".';
      el.sessionSeatsDirtyHint.classList.add('seats-dirty-hint');
      renderSeatEditorList(el.sessionSeatsFormContainer, state.draftSessionSeats, () => {
        el.sessionSeatsDirtyHint.textContent = 'Unsaved session team changes — click "Save Session Team".';
        el.sessionSeatsDirtyHint.classList.add('seats-dirty-hint');
      });
    });
  }
  el.saveSessionSeatsBtn.addEventListener('click', saveSessionSeats);
  el.saveAsPresetBtn.addEventListener('click', saveTeamAsCustomPreset);

  el.addGlobalSeatBtn.addEventListener('click', () => {
    state.draftGlobalSeats.push(createSeatFromTemplate(null, state.draftGlobalSeats.length + 1));
    el.globalSeatsDirtyHint.textContent = 'Unsaved global defaults — click "Save Global Defaults".';
    el.globalSeatsDirtyHint.classList.add('seats-dirty-hint');
    renderSeatEditorList(el.globalSeatsFormContainer, state.draftGlobalSeats, () => {
      el.globalSeatsDirtyHint.textContent = 'Unsaved global defaults — click "Save Global Defaults".';
      el.globalSeatsDirtyHint.classList.add('seats-dirty-hint');
    });
  });
  el.saveGlobalSeatsBtn.addEventListener('click', saveGlobalSeats);

  // Transcripts & Plans
  el.copyTranscriptBtn.addEventListener('click', copyTranscriptMarkdown);
  el.downloadTranscriptBtn.addEventListener('click', downloadTranscriptMarkdown);
  el.refreshPlansBtn.addEventListener('click', () => loadPlans().then(() => showToast('Refreshed saved briefs.')));
  el.openPlanBtn.addEventListener('click', openPlanDialog);
  el.generatePlanBtn.addEventListener('click', generatePlanDraft);
  el.stopPlanBtn.addEventListener('click', () => state.planAbort?.abort());
  el.savePlanBtn.addEventListener('click', saveApprovedPlan);
  el.copySavedPromptBtn.addEventListener('click', () => copyText(state.lastSavedPrompt, 'Copied Antigravity prompt!'));
  el.viewerCopyPromptBtn.addEventListener('click', () => copyText(state.viewerPrompt, 'Copied Antigravity prompt!'));
  el.planContentTextarea.addEventListener('input', () => {
    renderMarkdown(el.planPreview, el.planContentTextarea.value || '*Preview will appear here...*');
  });

  // Session rename
  el.sessionTitleInput.addEventListener('change', async () => {
    if (!state.currentSession) return;
    const newTitle = el.sessionTitleInput.value.trim();
    if (!newTitle) {
      el.sessionTitleInput.value = state.currentSession.title;
      return;
    }
    try {
      const data = await apiJson(`/api/sessions/${encodeURIComponent(state.currentSession.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: newTitle }),
      });
      state.currentSession = data.session;
      await loadSessions();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Turn mode toggle
  for (const btn of [el.modeOrchBtn, el.modeSeqBtn, el.modeParBtn]) {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      el.modeOrchBtn.classList.toggle('chip-active', state.mode === 'orchestrator');
      el.modeSeqBtn.classList.toggle('chip-active', state.mode === 'sequential');
      el.modeParBtn.classList.toggle('chip-active', state.mode === 'parallel');
      renderFactCheckToggle();
    });
  }

  el.factCheckToggle.addEventListener('change', saveFactCheckSetting);

  // Send / Stop / Debate
  el.sendBtn.addEventListener('click', sendChatMessage);
  el.stopBtn.addEventListener('click', stopActiveRun);
  el.promptInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      sendChatMessage();
    }
  });
  el.runDebateBtn.addEventListener('click', runDebateRound);
}

async function boot() {
  applyTheme(state.themePref);
  wireEvents();
  try {
    await Promise.all([loadConfig(), loadDomains(), loadSessions(), loadPlans()]);
    if (state.sessions.length > 0) {
      await openSession(state.sessions[0].id);
    } else {
      openNewSessionWizard();
    }
  } catch (err) {
    showToast(`Startup error: ${err.message}`, true);
  }
}

boot();
