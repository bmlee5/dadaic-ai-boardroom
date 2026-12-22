import fs from 'node:fs';
import path from 'node:path';
import { PROJECTS_DIR } from './config.js';

export const WORKSPACE_ROOT = path.resolve(PROJECTS_DIR, '..');
export const MAX_CONTEXT_FILE_CHARS = 60_000;
export const MAX_SESSION_CONTEXT_CHARS = 150_000;

const DENIED_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  '.venv',
  'venv',
  '__pycache__',
  'dist',
  'build',
  '.next',
  '.cache',
]);

const DENIED_RELATIVE_PREFIXES = [
  'dadaic projects/ai boardroom/data',
];

const DENIED_FILENAME_PATTERNS = [
  /^\.env(\.|$)/i,
  /api[-_]?key/i,
  /secret/i,
  /credential/i,
  /\.pem$/i,
  /\.key$/i,
  /id_rsa/i,
  /\.p12$/i,
  /\.pfx$/i,
];

const ALLOWED_EXTENSIONS = new Set([
  '.md', '.txt', '.html', '.htm', '.css',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.py', '.json', '.csv', '.xml', '.yml', '.yaml',
  '.sql', '.sh', '.bat',
]);

function toPosixRel(absPath) {
  return path.relative(WORKSPACE_ROOT, absPath).split(path.sep).join('/');
}

function isBlockedRelativePath(posixRel) {
  const lower = posixRel.toLowerCase();
  if (!lower || lower.startsWith('..') || path.isAbsolute(posixRel)) {
    return true;
  }
  for (const prefix of DENIED_RELATIVE_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  const parts = lower.split('/');
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (DENIED_DIR_NAMES.has(parts[i])) {
      return true;
    }
  }
  const baseName = parts[parts.length - 1];
  if (DENIED_FILENAME_PATTERNS.some((re) => re.test(baseName))) {
    return true;
  }
  return false;
}

function isAllowedExtension(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ALLOWED_EXTENSIONS.has(ext);
}

function getPriorityRank(posixRel) {
  const lower = posixRel.toLowerCase();
  if (lower.startsWith('dadaic site/')) return 0;
  if (lower.startsWith('dadaic investment firm/')) return 1;
  if (lower.startsWith('dadaic projects/plans/')) return 2;
  if (lower.startsWith('dadaic projects/transcripts/')) return 3;
  if (lower.startsWith('dadaic projects/')) return 4;
  return 5;
}

function resolveSafeWorkspaceFile(inputRelPath) {
  if (typeof inputRelPath !== 'string' || !inputRelPath.trim()) {
    throw new Error('File path is required');
  }
  const normalizedInput = inputRelPath.trim().replace(/\\/g, '/');
  if (normalizedInput.includes('\0') || path.isAbsolute(normalizedInput)) {
    throw new Error('Invalid or restricted file path');
  }

  const resolved = path.resolve(WORKSPACE_ROOT, normalizedInput);
  const rel = path.relative(WORKSPACE_ROOT, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('File path escapes workspace root');
  }

  const posixRel = rel.split(path.sep).join('/');
  if (isBlockedRelativePath(posixRel)) {
    throw new Error('Access to secret or restricted files is blocked');
  }
  if (!isAllowedExtension(resolved)) {
    throw new Error(`Unsupported file type (${path.extname(resolved) || 'no extension'})`);
  }

  return { resolved, posixRel };
}

export function listWorkspaceFiles(query = '', limit = 200) {
  const q = String(query || '').trim().toLowerCase();
  const maxItems = Math.min(500, Math.max(1, Number(limit) || 200));
  const results = [];

  const walk = (dirPath, depth) => {
    if (depth > 5 || results.length >= 2500) return;
    let entries;
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= 2500) break;
      const fullPath = path.join(dirPath, entry.name);
      const posixRel = toPosixRel(fullPath);

      if (entry.isDirectory()) {
        if (DENIED_DIR_NAMES.has(entry.name.toLowerCase())) continue;
        const lowerRel = posixRel.toLowerCase();
        if (DENIED_RELATIVE_PREFIXES.some((p) => lowerRel === p || lowerRel.startsWith(`${p}/`))) {
          continue;
        }
        walk(fullPath, depth + 1);
        continue;
      }

      if (!entry.isFile()) continue;
      if (isBlockedRelativePath(posixRel)) continue;
      if (!isAllowedExtension(entry.name)) continue;
      if (q && !posixRel.toLowerCase().includes(q)) continue;

      try {
        const stat = fs.statSync(fullPath);
        results.push({
          relativePath: posixRel,
          name: entry.name,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        });
      } catch {
        // Skip unreadable entry
      }
    }
  };

  walk(WORKSPACE_ROOT, 0);

  results.sort((a, b) => {
    const rankDiff = getPriorityRank(a.relativePath) - getPriorityRank(b.relativePath);
    if (rankDiff !== 0) return rankDiff;
    return a.relativePath.localeCompare(b.relativePath);
  });

  return results.slice(0, maxItems);
}

export function readWorkspaceFile(relativePath) {
  const { resolved, posixRel } = resolveSafeWorkspaceFile(relativePath);
  if (!fs.existsSync(resolved)) {
    throw new Error('File not found');
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error('Selected path is not a file');
  }

  let content = fs.readFileSync(resolved, 'utf8');
  let truncated = false;
  if (content.length > MAX_CONTEXT_FILE_CHARS) {
    content = `${content.slice(0, MAX_CONTEXT_FILE_CHARS)}\n\n[...truncated at ${MAX_CONTEXT_FILE_CHARS.toLocaleString()} characters...]`;
    truncated = true;
  }

  return {
    relativePath: posixRel,
    name: path.basename(resolved),
    content,
    charCount: content.length,
    truncated,
  };
}
