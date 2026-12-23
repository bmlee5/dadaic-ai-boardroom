import { marked } from '/vendor/marked.esm.js';

marked.setOptions({
  gfm: true,
  breaks: true,
});

const ALLOWED_ELEMENTS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'br', 'hr',
  'ul', 'ol', 'li',
  'blockquote', 'pre', 'code',
  'strong', 'b', 'em', 'i', 'del', 's',
  'a',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
];

const ALLOWED_ATTRIBUTES = ['href', 'title', 'class', 'target', 'rel'];

const SVG_NS = 'http://www.w3.org/2000/svg';

let domPurifyPromise;

function loadDOMPurify() {
  domPurifyPromise ??= import('/vendor/purify.es.mjs').then((mod) => mod.default ?? mod);
  return domPurifyPromise;
}

export async function safeSetHTML(el, html) {
  if (!el) return;
  if ('setHTML' in Element.prototype) {
    el.setHTML(html, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES,
      },
    });
  } else {
    const DOMPurify = await loadDOMPurify();
    el.innerHTML = DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
      ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
    });
  }
}

export async function copyToClipboardWithFallback(text) {
  const value = String(text ?? '');

  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';

  const previouslyFocused = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;

  document.body.appendChild(textarea);
  let ok = false;
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    textarea.remove();
    if (previouslyFocused && document.contains(previouslyFocused)) {
      previouslyFocused.focus({ preventScroll: true });
    }
  }
  return ok;
}

function createCopyIconSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'code-copy-icon');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('x', '9');
  rect.setAttribute('y', '9');
  rect.setAttribute('width', '13');
  rect.setAttribute('height', '13');
  rect.setAttribute('rx', '2');
  rect.setAttribute('ry', '2');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');

  svg.append(rect, path);
  return svg;
}

function enhanceCodeBlocks(container) {
  for (const pre of container.querySelectorAll('pre')) {
    if (pre.parentElement?.classList.contains('code-block-wrapper')) continue;
    const codeEl = pre.querySelector('code');
    if (!codeEl) continue;

    const langMatch = String(codeEl.className || '').match(/\blanguage-([^\s]+)/i);
    const langTag = langMatch ? langMatch[1] : '';

    const wrapper = document.createElement('div');
    wrapper.className = 'code-block-wrapper';

    const header = document.createElement('div');
    header.className = 'code-block-header';

    const langSpan = document.createElement('span');
    langSpan.className = 'code-block-lang';
    langSpan.textContent = langTag;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'code-copy-btn';
    copyBtn.setAttribute('aria-label', 'Copy code');

    const icon = createCopyIconSvg();
    const labelSpan = document.createElement('span');
    labelSpan.className = 'code-copy-label';
    labelSpan.textContent = 'Copy';

    copyBtn.append(icon, labelSpan);

    copyBtn.addEventListener('click', async () => {
      const rawCode = codeEl.textContent ?? '';
      const ok = await copyToClipboardWithFallback(rawCode);

      if (copyBtn._copyTimer) {
        clearTimeout(copyBtn._copyTimer);
      }

      if (ok) {
        copyBtn.classList.remove('copy-failed');
        copyBtn.classList.add('copied');
        labelSpan.textContent = 'Copied ✓';
      } else {
        copyBtn.classList.remove('copied');
        copyBtn.classList.add('copy-failed');
        labelSpan.textContent = 'Failed';
      }

      copyBtn._copyTimer = setTimeout(() => {
        copyBtn.classList.remove('copied', 'copy-failed');
        labelSpan.textContent = 'Copy';
        copyBtn._copyTimer = null;
      }, 1500);
    });

    header.append(langSpan, copyBtn);
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.append(header, pre);
  }
}

export async function renderMarkdown(el, markdownText) {
  const html = marked.parse(String(markdownText ?? ''));
  await safeSetHTML(el, html);
  // Make rendered links open safely in a new tab
  for (const link of el.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href) && !href.startsWith('#')) {
      link.removeAttribute('href');
    } else if (/^https?:\/\//i.test(href)) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  }
  enhanceCodeBlocks(el);
}
