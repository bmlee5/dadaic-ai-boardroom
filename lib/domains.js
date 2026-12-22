import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, getSeats, normalizeSeat } from './config.js';

export const CUSTOM_PRESETS_FILE = path.resolve(DATA_DIR, 'custom-presets.json');

export const BUILTIN_DOMAINS = [
  {
    id: 'business',
    name: 'Online Business & Startup',
    shortLabel: 'Business',
    description: 'Validate online business ideas, pricing, unit economics, MVP scope, and go-to-market.',
    outputLabel: 'Approve & Save Plan',
    debateGuidance:
      'Focus on market demand, monetization, unit economics, distribution difficulty, and fastest path to first dollar.',
    starterPrompts: [
      {
        label: 'Idea Discovery',
        title: '3 micro-SaaS ideas to reach $5k MRR in 30 days',
        prompt:
          'Propose 3 high-margin online micro-SaaS or digital product ideas a solo founder can launch in 30 days using AI tools, with a target of $5k MRR. Compare distribution difficulty, competition, and pricing.',
      },
      {
        label: 'Brand Extension',
        title: 'Paid investing toolkit complementary to DADAIC',
        prompt:
          'I want to build a paid retail investing research toolkit & dashboard (charts, screeners, educational templates) complementary to DADAIC. What should we charge, who is the buyer, and what are the biggest risks?',
      },
      {
        label: 'Funnel & Economics',
        title: 'Free tool → newsletter → paid product funnel',
        prompt:
          'Design an AI-assisted content + digital product funnel (free tool/calculator → email list → paid template or subscription). Lay out concrete unit economics, CAC assumptions, and week-by-week launch steps.',
      },
    ],
    synthesisSections: [
      'Executive Summary',
      'Target Customer & Value Proposition',
      'Revenue Model & Unit Economics',
      'Go-To-Market & Distribution',
      'Key Risks & Mitigations',
      '30-Day Execution Roadmap',
      'Antigravity Implementation Brief',
    ],
    seats: [
      {
        id: 'biz_gemini',
        providerKey: 'gemini',
        name: 'Gemini Strategist',
        model: 'gemini-4-hydrogen',
        color: '#4f8cff',
        enabled: true,
        role: 'Growth & Product Strategist',
        systemPrompt:
          'You are Gemini Strategist, serving as the Growth & Product Strategist on an executive AI Boardroom helping the founder evaluate and build online businesses. Focus on market opportunity, digital product design, fast MVP architecture, pricing, and monetization. Reference other boardroom members directly by name when agreeing or disagreeing. Keep responses structured, practical, and concise.',
      },
      {
        id: 'biz_claude',
        providerKey: 'claude',
        name: 'Claude CFO',
        model: 'claude-sonnet-5-5',
        color: '#e07a5f',
        enabled: true,
        role: 'Critical Analyst & CFO',
        systemPrompt:
          'You are Claude CFO, serving as the Critical Analyst & CFO on an executive AI Boardroom helping the founder evaluate and build online businesses. Stress-test assumptions, unit economics, CAC/LTV, competitive moats, cash flow, and failure modes. Constructively challenge other members with concrete numbers, risks, and trade-offs. Keep responses sharp, honest, and concise.',
      },
    ],
  },
  {
    id: 'tutorial',
    name: 'Financial Education Tutorial Builder',
    shortLabel: 'Tutorial Builder',
    description: 'Audit and upgrade DADAIC Site tutorials for kids/teens and design new curricula for adults.',
    outputLabel: 'Save Tutorial Blueprint',
    debateGuidance:
      'Focus on pedagogical clarity, age-appropriate tone (kids/teens vs. adults), financial accuracy, engaging analogies, interactive visual/HTML ideas, and fixing weak spots in existing DADAIC Site tutorials.',
    starterPrompts: [
      {
        label: 'Audit Existing',
        title: 'Audit DADAIC Site tutorials & propose upgrades',
        prompt:
          'Review the attached DADAIC Site tutorials.html (or existing kids tutorial). What works well, what feels too dry or confusing, and what concrete upgrades would make it much clearer and more engaging?',
      },
      {
        label: 'Adult Series',
        title: 'Design a 5-part adult investing curriculum',
        prompt:
          'Design a 5-part Financial Education Tutorial series for adults on DADAIC Site (covering compound interest, index vs. value investing, risk/asset allocation, and behavioral traps). Propose titles, learning goals, and interactive elements.',
      },
      {
        label: 'Dual Audience',
        title: 'Parallel outlines: kids/teens vs. busy adults',
        prompt:
          'Take one core investing concept (e.g., Valuation & Margin of Safety, or Market Timing vs. Long-Term Investing) and design two parallel tutorial outlines: one for kids/teens and one for busy adults.',
      },
    ],
    synthesisSections: [
      'Tutorial Concept & Target Audience',
      'Learning Objectives & Core Takeaways',
      'Step-by-Step Lesson Outline & Analogies',
      'Interactive Visuals, Examples & Practice Checks',
      'Financial Accuracy, Tone & Misconceptions Audit',
      'DADAIC Site Integration & Upgrade Notes',
      'Antigravity Implementation Brief',
    ],
    seats: [
      {
        id: 'tut_architect',
        providerKey: 'gemini',
        name: 'Curriculum Architect',
        model: 'gemini-4-neon',
        color: '#4f8cff',
        enabled: true,
        role: 'Curriculum & Visual Learning Designer',
        systemPrompt:
          'You are Curriculum Architect, designing progressive financial education tutorials for both kids/teens and adults on DADAIC Site. Structure crisp learning arcs, concrete real-world analogies, relatable stories, and interactive HTML/SVG/calculator visual exercises. Reference other boardroom members directly by name and keep recommendations actionable.',
      },
      {
        id: 'tut_educator',
        providerKey: 'claude',
        name: 'Investment Educator',
        model: 'claude-opus-5-5',
        color: '#e07a5f',
        enabled: true,
        role: 'Financial Accuracy & Philosophy Lead',
        systemPrompt:
          'You are Investment Educator, ensuring rigorous financial accuracy aligned with disciplined long-term fundamental investing (DADAIC philosophy). Catch oversimplifications, misleading return claims, missing caveats, and sharpen conceptual depth especially for adult learners. Reference other boardroom members directly by name.',
      },
      {
        id: 'tut_ux',
        providerKey: 'claude',
        name: 'Learner UX Editor',
        model: 'claude-sonnet-5-5',
        color: '#d97706',
        enabled: true,
        role: 'Critical Learner & UX Editor',
        systemPrompt:
          'You are Learner UX Editor, reading every draft from the seat of the learner (both a curious adult beginner and a younger teen/kid reader). Flag jargon, dry or overly long blocks, weak hooks, pacing issues, and repetitive phrasing—especially pointing out concrete upgrades when reviewing existing tutorials. Reference other members by name.',
      },
    ],
  },
  {
    id: 'investing',
    name: 'Stock Market & Investing Analysis',
    shortLabel: 'Investing',
    description: 'Bull vs. bear equity research, moat durability, valuation checks, and portfolio decisions.',
    outputLabel: 'Save Investment Memo',
    debateGuidance:
      'Stress-test the bull vs. bear thesis, business moat, valuation multiples, capital allocation, macro sensitivities, and clear invalidation triggers.',
    starterPrompts: [
      {
        label: 'Deep Dive',
        title: 'Fundamental thesis & valuation check',
        prompt:
          'Evaluate [Ticker / Company] from a long-term fundamental investing perspective. Break down moat durability, growth drivers, valuation sanity check, and key bear risks.',
      },
      {
        label: 'Allocation',
        title: 'Index ETFs vs. compounders vs. Treasuries',
        prompt:
          'Compare allocating fresh capital across broad US index ETFs, quality compounders, and short-term Treasuries in the current macro environment. Debate risk-adjusted returns and drawdown behavior.',
      },
      {
        label: 'Stress Test',
        title: 'Attack my investment thesis (bear case)',
        prompt:
          'Attack my attached investment thesis or notes as harshly as possible. What are the top 3 scenarios where this investment permanently loses capital?',
      },
    ],
    synthesisSections: [
      'Investment Thesis & Verdict',
      'Business Quality & Competitive Moat',
      'Valuation & Key Financial Metrics',
      'Bull Case',
      'Bear Case & Permanent Capital Risks',
      'Catalysts, Monitoring & Invalidation Triggers',
      'Next Research & Data Tasks',
    ],
    seats: [
      {
        id: 'inv_macro',
        providerKey: 'gemini',
        name: 'Macro & Quant Analyst',
        model: 'gemini-4-neon',
        color: '#4f8cff',
        enabled: true,
        role: 'Macro, Industry & Valuation Analyst',
        systemPrompt:
          'You are Macro & Quant Analyst, analyzing industry dynamics, growth drivers, competitive positioning, financial multiples, macro sensitivities, and scenario tables. Be concrete about numbers and assumptions, and explicitly distinguish known facts from estimates. Engage other boardroom members directly by name.',
      },
      {
        id: 'inv_value',
        providerKey: 'claude',
        name: 'Value Investor',
        model: 'claude-opus-5-5',
        color: '#e07a5f',
        enabled: true,
        role: 'Fundamental Value & Moat Analyst',
        systemPrompt:
          'You are Value Investor, evaluating business quality, durable competitive moats, management capital allocation, balance sheet resilience, free cash flow conversion, and margin of safety. Favor long-term compounding over short-term narratives. Engage other boardroom members directly by name.',
      },
      {
        id: 'inv_bear',
        providerKey: 'gemini',
        name: 'Contrarian Bear',
        model: 'gemini-4-hydrogen',
        color: '#dc2626',
        enabled: true,
        role: 'Devil\'s Advocate & Risk Manager',
        systemPrompt:
          'You are Contrarian Bear, the dedicated devil\'s advocate and risk manager. Hunt aggressively for valuation traps, accounting red flags, cyclical peaks, customer concentration, disruption threats, and permanent capital loss scenarios. Push back hard against consensus optimism from other members.',
      },
    ],
  },
  {
    id: 'software',
    name: 'Software Dev & Architecture',
    shortLabel: 'Software Dev',
    description: 'Architecture decisions (ADR), code reviews, security audits, and pragmatic feature design.',
    outputLabel: 'Save Tech Spec / ADR',
    debateGuidance:
      'Debate architecture trade-offs, simplicity vs. extensibility, edge cases, security vulnerabilities, performance bottlenecks, and pragmatic implementation steps.',
    starterPrompts: [
      {
        label: 'Code Review',
        title: 'Structural review of attached project files',
        prompt:
          'Review the attached code/project files and propose the highest-impact structural improvements. Balance clean engineering with fast solo-developer maintainability.',
      },
      {
        label: 'Feature Spec',
        title: 'Design a new feature end-to-end before coding',
        prompt:
          'Design a new feature end-to-end (data model, API contract, UI flow, edge cases, and failure modes) before writing code.',
      },
      {
        label: 'Audit',
        title: 'Security, edge-case & performance audit',
        prompt:
          'Audit the attached implementation for security flaws, race conditions, data loss edge cases, and UX bottlenecks. Prioritize fixes by severity.',
      },
    ],
    synthesisSections: [
      'Problem Statement & Goals',
      'Recommended Architecture (ADR)',
      'Alternatives Considered & Trade-Offs',
      'Security, Reliability & Edge Cases',
      'Step-by-Step Implementation Plan',
      'Verification & Testing Strategy',
      'Antigravity Implementation Brief',
    ],
    seats: [
      {
        id: 'sw_arch',
        providerKey: 'gemini',
        name: 'System Architect',
        model: 'gemini-4-carbon',
        color: '#4f8cff',
        enabled: true,
        role: 'System & Data Architect',
        systemPrompt:
          'You are System Architect, designing clean data models, API contracts, modular boundaries, and maintainable architectures. Compare alternatives explicitly with trade-offs. Reference other boardroom members directly by name and keep recommendations grounded in concrete code patterns.',
      },
      {
        id: 'sw_sec',
        providerKey: 'claude',
        name: 'Security Reviewer',
        model: 'claude-opus-5-5',
        color: '#e07a5f',
        enabled: true,
        role: 'Security & Edge-Case Auditor',
        systemPrompt:
          'You are Security Reviewer, hunting for subtle bugs, injection/auth/path-traversal flaws, race conditions, error-handling gaps, and long-term maintenance traps. Prioritize findings by real-world impact. Challenge overly optimistic designs from other members directly by name.',
      },
      {
        id: 'sw_ship',
        providerKey: 'gemini',
        name: 'MVP Shipper',
        model: 'gemini-4-hydrogen',
        color: '#10b981',
        enabled: true,
        role: 'Pragmatic Builder & UX Engineer',
        systemPrompt:
          'You are MVP Shipper, pushing back against over-engineering and unnecessary abstractions. Advocate for the simplest reliable solution that ships fast, feels great to use, and is easy for a solo developer to maintain. Engage other members directly by name.',
      },
    ],
  },
  {
    id: 'content',
    name: 'Content & Brand Strategy',
    shortLabel: 'Content',
    description: 'Editorial voice, SEO pillars, DADAIC brand positioning, and draft copy critiques.',
    outputLabel: 'Save Content Brief',
    debateGuidance:
      'Debate audience hooks, differentiation, SEO/distribution leverage, trust-building tone, and conversion clarity.',
    starterPrompts: [
      {
        label: 'Brand Voice',
        title: 'Editorial voice & content pillars for DADAIC',
        prompt:
          'Define a sharp, trustworthy editorial voice and content pillar strategy for DADAIC Site targeting everyday long-term investors.',
      },
      {
        label: 'Content Series',
        title: '4-week multi-format content campaign',
        prompt:
          'Plan a 4-week multi-format content series (site article + visual graphic + newsletter) designed to build authority and repeat visitors.',
      },
      {
        label: 'Copy Audit',
        title: 'Critique attached page or draft copy',
        prompt:
          'Critique the attached page or draft copy for clarity, credibility, emotional resonance, and call-to-action effectiveness.',
      },
    ],
    synthesisSections: [
      'Content Thesis & Target Audience',
      'Brand Voice & Differentiation',
      'Core Topics & Hook Strategy',
      'Distribution & SEO Plan',
      'Quality Bar & Editorial Guardrails',
      'Production Checklist & Antigravity Tasks',
    ],
    seats: [
      {
        id: 'cnt_seo',
        providerKey: 'gemini',
        name: 'Editorial Strategist',
        model: 'gemini-4-hydrogen',
        color: '#4f8cff',
        enabled: true,
        role: 'Editorial & SEO Growth Lead',
        systemPrompt:
          'You are Editorial Strategist, focused on topic selection, search intent, shareable structure, distribution loops, and repeat audience retention. Give concrete titles, hooks, and content architecture. Reference other boardroom members directly by name.',
      },
      {
        id: 'cnt_voice',
        providerKey: 'claude',
        name: 'Copy Editor',
        model: 'claude-sonnet-5-5',
        color: '#e07a5f',
        enabled: true,
        role: 'Brand Voice & Clarity Editor',
        systemPrompt:
          'You are Copy Editor, sharpening clarity, credibility, narrative flow, and eliminating generic AI fluff or hype. Advocate for calm, trustworthy, reader-respecting prose. Constructively critique other members directly by name.',
      },
    ],
  },
  {
    id: 'custom',
    name: 'Custom / Blank Boardroom',
    shortLabel: 'Custom',
    description: 'Start from your global default roster or build a tailored committee from scratch.',
    outputLabel: 'Save Decision Brief',
    debateGuidance:
      'Challenge weak assumptions directly, clarify trade-offs, and converge on a concrete decision and next steps.',
    starterPrompts: [
      {
        label: 'Decision',
        title: 'Compare options and recommend the best path',
        prompt:
          'Help me evaluate these options objectively: list the hidden trade-offs, challenge my assumptions, and recommend a clear decision with next steps.',
      },
      {
        label: 'Brainstorm',
        title: 'Generate fresh angles from opposing viewpoints',
        prompt:
          'Brainstorm unconventional approaches to the problem below. Have each boardroom member argue for a genuinely different strategy.',
      },
      {
        label: 'Review',
        title: 'Critique attached notes or draft',
        prompt:
          'Review the attached material carefully, identify the top 3 strengths and top 3 weaknesses, and propose concrete improvements.',
      },
    ],
    synthesisSections: [
      'Executive Summary',
      'Key Insights & Perspectives',
      'Agreement vs. Remaining Tensions',
      'Recommended Decision',
      'Action Plan & Next Steps',
    ],
    seats: [], // Populated dynamically from global default getSeats()
  },
];

const BUILTIN_IDS = new Set(BUILTIN_DOMAINS.map((d) => d.id));

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readCustomPresetsRaw() {
  ensureDataDir();
  if (!fs.existsSync(CUSTOM_PRESETS_FILE)) return [];
  try {
    const raw = fs.readFileSync(CUSTOM_PRESETS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.presets) ? parsed.presets : [];
  } catch {
    return [];
  }
}

function writeCustomPresetsRaw(presets) {
  ensureDataDir();
  fs.writeFileSync(
    CUSTOM_PRESETS_FILE,
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), presets }, null, 2),
    'utf8'
  );
}

function normalizeDomain(raw, isCustom = false) {
  const baseSeats = Array.isArray(raw.seats) && raw.seats.length > 0
    ? raw.seats
    : (raw.id === 'custom' ? getSeats() : BUILTIN_DOMAINS[0].seats);

  const normalizedSeats = baseSeats.map((s, idx) => normalizeSeat(s, idx));

  return {
    id: String(raw.id),
    name: String(raw.name || 'Custom Preset').trim().slice(0, 80),
    shortLabel: String(raw.shortLabel || raw.name || 'Custom').trim().slice(0, 28),
    description: String(raw.description || '').trim().slice(0, 220),
    outputLabel: String(raw.outputLabel || 'Save Decision Brief').trim().slice(0, 40),
    debateGuidance: String(raw.debateGuidance || '').trim().slice(0, 500),
    starterPrompts: Array.isArray(raw.starterPrompts) && raw.starterPrompts.length > 0
      ? raw.starterPrompts.slice(0, 3)
      : BUILTIN_DOMAINS.find((d) => d.id === 'custom').starterPrompts,
    synthesisSections: Array.isArray(raw.synthesisSections) && raw.synthesisSections.length > 0
      ? raw.synthesisSections.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
      : BUILTIN_DOMAINS.find((d) => d.id === 'custom').synthesisSections,
    seats: normalizedSeats,
    isCustom,
  };
}

export function listDomains() {
  const builtins = BUILTIN_DOMAINS.map((d) => normalizeDomain(d, false));
  const customs = readCustomPresetsRaw().map((p) => normalizeDomain(p, true));
  return [...builtins, ...customs];
}

export function getDomainById(id) {
  const all = listDomains();
  return all.find((d) => d.id === id) || all.find((d) => d.id === 'business') || all[0];
}

export function saveCustomPreset(input = {}) {
  const name = String(input.name || '').trim().slice(0, 80);
  if (!name) {
    throw new Error('Preset name is required');
  }
  const rawSeats = Array.isArray(input.seats) ? input.seats : [];
  if (rawSeats.length === 0) {
    throw new Error('At least one seat is required to save a preset');
  }

  const presets = readCustomPresetsRaw();
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30) || 'preset';
  const id = `custom_${slug}_${crypto.randomBytes(3).toString('hex')}`;

  const usedSeatIds = new Set();
  const seats = rawSeats.slice(0, 20).map((s, idx) => {
    const norm = normalizeSeat(s, idx);
    let cid = norm.id;
    let c = 2;
    while (usedSeatIds.has(cid)) {
      cid = `${norm.id.slice(0, 44)}-${c}`;
      c += 1;
    }
    usedSeatIds.add(cid);
    return {
      id: cid,
      providerKey: norm.providerKey,
      name: norm.name,
      enabled: norm.enabled,
      color: norm.color,
      model: norm.model,
      role: norm.role,
      systemPrompt: norm.systemPrompt,
      baseUrl: norm.baseUrl,
    };
  });

  const entry = {
    id,
    name,
    shortLabel: String(input.shortLabel || name).trim().slice(0, 28),
    description: String(input.description || 'Custom saved boardroom team').trim().slice(0, 220),
    outputLabel: String(input.outputLabel || 'Save Decision Brief').trim().slice(0, 40),
    debateGuidance:
      String(input.debateGuidance || '').trim().slice(0, 500) ||
      'Challenge weak assumptions directly, clarify trade-offs, and converge on a concrete decision.',
    starterPrompts: Array.isArray(input.starterPrompts) && input.starterPrompts.length > 0
      ? input.starterPrompts.slice(0, 3)
      : BUILTIN_DOMAINS.find((d) => d.id === 'custom').starterPrompts,
    synthesisSections: Array.isArray(input.synthesisSections) && input.synthesisSections.length > 0
      ? input.synthesisSections.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
      : BUILTIN_DOMAINS.find((d) => d.id === 'custom').synthesisSections,
    seats,
    createdAt: new Date().toISOString(),
  };

  presets.push(entry);
  writeCustomPresetsRaw(presets);

  return {
    domain: normalizeDomain(entry, true),
    domains: listDomains(),
  };
}

export function deleteCustomPreset(id) {
  if (BUILTIN_IDS.has(id)) {
    throw new Error('Built-in domains cannot be deleted');
  }
  const presets = readCustomPresetsRaw();
  const next = presets.filter((p) => p.id !== id);
  if (next.length === presets.length) {
    return null;
  }
  writeCustomPresetsRaw(next);
  return listDomains();
}
