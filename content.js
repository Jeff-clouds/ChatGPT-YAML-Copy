(() => {
  'use strict';

  const VERSION = '1.1.0';
  const STATUS_ID = 'chatgpt-yaml-copy-status';
  const DEEP_LINK_PREFIX = 'chatgpt-yaml-copy=';
  const existing = window.__CHATGPT_YAML_COPY__;
  if (existing?.version === VERSION) return;
  existing?.cleanup?.();

  let statusTimer = null;
  let stopDeepLinkWatch = null;
  const originalFetch = window.fetch?.bind(window);
  const conversationPayloads = new Map();

  function yamlString(value) {
    return JSON.stringify(String(value || ''));
  }

  function answerUrl(messageId, promptIndex) {
    const url = new URL(location.href);
    const prompt = Number.isInteger(promptIndex) && promptIndex >= 0 ? `&prompt=${promptIndex}` : '';
    url.hash = `${DEEP_LINK_PREFIX}${encodeURIComponent(messageId)}${prompt}`;
    return url.href;
  }

  function formatCopy(nativeMarkdown, messageId, promptIndex) {
    return [
      '---',
      'source: "chatgpt"',
      `conversation_title: ${yamlString(document.title)}`,
      `url: ${yamlString(answerUrl(messageId, promptIndex))}`,
      `copied_at: ${yamlString(new Date().toISOString())}`,
      '---',
      '',
      nativeMarkdown
    ].join('\n');
  }

  function getAnswerCopyTarget(target) {
    const button = target?.closest?.('button');
    if (!button || button.dataset?.testid !== 'copy-turn-action-button') return null;
    const turn = button.closest('[data-testid^="conversation-turn-"]');
    const messages = Array.from(turn?.querySelectorAll?.('[data-message-author-role="assistant"][data-message-id]') || []);
    const messageId = messages.at(-1)?.getAttribute('data-message-id') || '';
    // ChatGPT's own TOC is the authority for visible prompt groups. When the user
    // clicks this answer's copy action, its group is the active native Prompt item.
    const activePrompt = Number(document.querySelector('button[data-toc-active]')?.dataset?.tocItemIndex);
    const promptIndex = Number.isInteger(activePrompt) && activePrompt >= 0
      ? activePrompt
      : promptIndexForAnswer(conversationPayloads.get(conversationIdFromLocation()), messageId);
    return messageId ? { messageId, promptIndex } : null;
  }

  function showStatus(text) {
    const previous = document.getElementById(STATUS_ID);
    const status = previous || document.createElement('div');
    status.id = STATUS_ID;
    status.setAttribute('role', 'status');
    status.textContent = text;
    Object.assign(status.style, {
      position: 'fixed', right: '20px', bottom: '20px', zIndex: '2147483647',
      padding: '8px 12px', borderRadius: '8px', background: 'rgba(0, 0, 0, .78)',
      color: '#fff', fontSize: '13px', pointerEvents: 'none'
    });
    if (!previous) document.body?.appendChild(status);
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => status.remove(), 2400);
  }

  function showSuccess() {
    showStatus('已复制，并添加 YAML 表头');
  }

  async function appendAfterNativeCopy(messageId, promptIndex) {
    if (!navigator.clipboard?.readText || !navigator.clipboard?.writeText) return;
    try {
      const nativeMarkdown = await navigator.clipboard.readText();
      if (!nativeMarkdown || nativeMarkdown.startsWith('---\nsource: "chatgpt"\n')) return;
      await navigator.clipboard.writeText(formatCopy(nativeMarkdown, messageId, promptIndex));
      showSuccess();
    } catch (error) {
      console.debug('ChatGPT YAML Copy: native copy was left unchanged', error);
    }
  }

  function wrapClipboardWrite(messageId, promptIndex) {
    const clipboard = navigator.clipboard;
    const original = clipboard?.writeText;
    if (typeof original !== 'function') return null;
    let used = false;
    let restored = false;
    try {
      clipboard.writeText = function yamlCopyWrite(text) {
        used = true;
        const result = original.call(clipboard, formatCopy(String(text || ''), messageId, promptIndex));
        Promise.resolve(result).then(showSuccess).catch(error => {
          console.debug('ChatGPT YAML Copy: YAML write failed', error);
        });
        return result;
      };
    } catch (_) {
      return null;
    }
    return {
      used: () => used,
      restore() {
        if (restored) return;
        restored = true;
        try { clipboard.writeText = original; } catch (_) {}
      }
    };
  }

  function onClick(event) {
    const target = getAnswerCopyTarget(event.target);
    if (!target) return;
    const copiedFromUrl = location.href;
    const transaction = wrapClipboardWrite(target.messageId, target.promptIndex);
    setTimeout(() => {
      transaction?.restore();
      if (!transaction?.used() && location.href === copiedFromUrl) void appendAfterNativeCopy(target.messageId, target.promptIndex);
    }, 0);
  }

  function deepLinkTargetFromHash() {
    if (!location.hash.startsWith(`#${DEEP_LINK_PREFIX}`)) return '';
    try {
      const [encodedId, ...params] = location.hash.slice(DEEP_LINK_PREFIX.length + 1).split('&');
      const prompt = new URLSearchParams(params.join('&')).get('prompt');
      return { messageId: decodeURIComponent(encodedId), promptIndex: prompt === null ? -1 : Number(prompt) };
    } catch (_) {
      return '';
    }
  }

  function conversationIdFromLocation() {
    return String(location.pathname || '').match(/\/c\/([^/?#]+)/)?.[1] || '';
  }

  function cacheConversation(conversationId, payload) {
    if (payload?.mapping && payload?.current_node) conversationPayloads.set(conversationId, payload);
  }

  function currentBranchMessages(payload) {
    const mapping = payload?.mapping || {};
    let node = mapping[payload?.current_node];
    const result = [];
    const seen = new Set();
    while (node && !seen.has(node.id)) {
      seen.add(node.id);
      const message = node.message;
      if (message?.author?.role && message.id) result.push(message);
      node = mapping[node.parent];
    }
    return result.reverse();
  }

  function promptIndexForAnswer(payload, messageId) {
    let promptIndex = -1;
    for (const message of currentBranchMessages(payload)) {
      if (message.author?.role === 'user') promptIndex++;
      if (message.id === messageId && message.author?.role === 'assistant') return promptIndex;
    }
    return -1;
  }

  function jumpWithNativePromptNavigation(promptIndex, timeoutMs = 30000) {
    const selector = `button[data-toc-item-index="${promptIndex}"]`;
    const click = () => {
      const button = document.querySelector(selector);
      if (!button) return false;
      button.click();
      return true;
    };
    if (click()) return Promise.resolve(true);
    if (typeof MutationObserver !== 'function' || !document.documentElement) return Promise.resolve(false);
    return new Promise(resolve => {
      const observer = new MutationObserver(() => {
        if (!click()) return;
        observer.disconnect();
        clearTimeout(timeout);
        resolve(true);
      });
      const timeout = setTimeout(() => {
        observer.disconnect();
        resolve(false);
      }, timeoutMs);
      observer.observe(document.documentElement, { childList: true, subtree: true });
    });
  }

  function escapeAttributeValue(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  async function navigateToDeepLinkedAnswer() {
    stopDeepLinkWatch?.();
    stopDeepLinkWatch = null;
    const targetInfo = deepLinkTargetFromHash();
    if (!targetInfo?.messageId) return;
    const { messageId } = targetInfo;
    const selector = `[data-message-id="${escapeAttributeValue(messageId)}"]`;
    let observer = null;
    let timeout = null;
    const stop = () => {
      observer?.disconnect();
      if (timeout) clearTimeout(timeout);
      if (stopDeepLinkWatch === stop) stopDeepLinkWatch = null;
    };
    const locate = () => {
      const message = document.querySelector(selector);
      if (!message) return false;
      stop();
      const previousOutline = message.style.outline;
      const previousOffset = message.style.outlineOffset;
      message.scrollIntoView({ behavior: 'smooth', block: 'center' });
      message.style.outline = '2px solid #10a37f';
      message.style.outlineOffset = '4px';
      setTimeout(() => {
        message.style.outline = previousOutline;
        message.style.outlineOffset = previousOffset;
      }, 2400);
      showStatus('已定位到该回答');
      return true;
    };
    if (locate()) return;
    const conversationId = conversationIdFromLocation();
    let payload = conversationPayloads.get(conversationId);
    if (!payload && originalFetch && conversationId) {
      try {
        const response = await originalFetch(`/backend-api/conversation/${conversationId}`, { credentials: 'include' });
        if (response.ok) {
          payload = await response.json();
          cacheConversation(conversationId, payload);
        }
      } catch (_) {}
    }
    const promptIndex = Number.isInteger(targetInfo.promptIndex) && targetInfo.promptIndex >= 0
      ? targetInfo.promptIndex
      : promptIndexForAnswer(payload, messageId);
    if (promptIndex >= 0) {
      if (await jumpWithNativePromptNavigation(promptIndex)) {
        if (locate()) return;
      } else { showStatus('未找到 ChatGPT 原生问题导航锚点'); return; }
    } else {
      showStatus('链接缺少用户问题导航锚点');
      return;
    }
    if (typeof MutationObserver !== 'function' || !document.documentElement) {
      showStatus('目标回答尚未加载，请先正常滚动到该位置');
      return;
    }
    observer = new MutationObserver(locate);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    timeout = setTimeout(() => {
      stop();
      showStatus('目标回答尚未加载，请先正常滚动到该位置');
    }, 30000);
    stopDeepLinkWatch = stop;
  }

  document.addEventListener('click', onClick, true);
  window.addEventListener('hashchange', navigateToDeepLinkedAnswer);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', navigateToDeepLinkedAnswer, { once: true });
  } else {
    navigateToDeepLinkedAnswer();
  }
  window.__CHATGPT_YAML_COPY__ = {
    version: VERSION,
    cleanup() {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('hashchange', navigateToDeepLinkedAnswer);
      stopDeepLinkWatch?.();
      if (statusTimer) clearTimeout(statusTimer);
      document.getElementById(STATUS_ID)?.remove();
      if (window.fetch !== originalFetch && originalFetch) window.fetch = originalFetch;
    }
  };
  if (originalFetch) {
    window.fetch = function yamlCopyFetch(input, init) {
      const request = originalFetch(input, init);
      try {
        const url = new URL(typeof input === 'string' ? input : input?.url, location.origin);
        const conversationId = url.pathname.match(/^\/backend-api\/conversation\/([^/?#]+)/)?.[1];
        if (conversationId) Promise.resolve(request).then(response => response.ok && response.clone().json())
          .then(payload => cacheConversation(conversationId, payload)).catch(() => {});
      } catch (_) {}
      return request;
    };
  }
})();
