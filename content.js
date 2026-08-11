(() => {
  'use strict';

  const VERSION = '1.4.0';
  const STATUS_ID = 'chatgpt-yaml-copy-status';
  const TARGET_MARKER = 'data-chatgpt-yaml-copy-target';
  const DEEP_LINK_PREFIX = 'chatgpt-yaml-copy=';
  const existing = window.__CHATGPT_YAML_COPY__;
  if (existing?.version === VERSION) return;
  existing?.cleanup?.();

  let statusTimer = null;
  let stopDeepLinkWatch = null;
  let stopTargetHighlightWatch = null;
  let stopCopyButtonBinding = null;
  const copyButtons = new Set();
  const originalFetch = window.fetch?.bind(window);
  const conversationPayloads = new Map();

  function yamlString(value) {
    return JSON.stringify(String(value || ''));
  }

  function answerUrl(messageId, promptIndex, hasToc) {
    const url = new URL(location.href);
    const prompt = Number.isInteger(promptIndex) && promptIndex >= 0 ? `&prompt=${promptIndex}` : '';
    url.hash = `${DEEP_LINK_PREFIX}${encodeURIComponent(messageId)}${prompt}&toc=${hasToc ? 1 : 0}`;
    return url.href;
  }

  function formatCopy(nativeMarkdown, messageId, promptIndex, hasToc) {
    return [
      '---',
      'source: "chatgpt"',
      `conversation_title: ${yamlString(document.title)}`,
      `url: ${yamlString(answerUrl(messageId, promptIndex, hasToc))}`,
      `created: ${yamlString(new Date().toISOString())}`,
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
    const tocButton = document.querySelector('button[data-toc-item-index]');
    const activePrompt = Number(document.querySelector('button[data-toc-active]')?.dataset?.tocItemIndex);
    const promptIndex = Number.isInteger(activePrompt) && activePrompt >= 0
      ? activePrompt
      : promptIndexForAnswer(conversationPayloads.get(conversationIdFromLocation()), messageId);
    return messageId ? { messageId, promptIndex, hasToc: Boolean(tocButton) } : null;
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

  async function appendAfterNativeCopy(messageId, promptIndex, hasToc) {
    if (!navigator.clipboard?.readText || !navigator.clipboard?.writeText) return;
    try {
      const nativeMarkdown = await navigator.clipboard.readText();
      if (!nativeMarkdown || nativeMarkdown.startsWith('---\nsource: "chatgpt"\n')) return;
      await navigator.clipboard.writeText(formatCopy(nativeMarkdown, messageId, promptIndex, hasToc));
      showSuccess();
    } catch (error) {
      console.debug('ChatGPT YAML Copy: native copy was left unchanged', error);
    }
  }

  function wrapClipboardWrite(messageId, promptIndex, hasToc) {
    const clipboard = navigator.clipboard;
    const original = clipboard?.writeText;
    if (typeof original !== 'function') return null;
    let used = false;
    let restored = false;
    try {
      clipboard.writeText = function yamlCopyWrite(text) {
        used = true;
        const result = original.call(clipboard, formatCopy(String(text || ''), messageId, promptIndex, hasToc));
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

  function onCopyButtonClick(event) {
    const target = getAnswerCopyTarget(event.currentTarget);
    if (!target) return;
    const copiedFromUrl = location.href;
    const transaction = wrapClipboardWrite(target.messageId, target.promptIndex, target.hasToc);
    setTimeout(() => {
      transaction?.restore();
      if (!transaction?.used() && location.href === copiedFromUrl) void appendAfterNativeCopy(target.messageId, target.promptIndex, target.hasToc);
    }, 0);
  }

  function bindCopyButton(button) {
    if (!button || copyButtons.has(button)) return;
    copyButtons.add(button);
    button.addEventListener('click', onCopyButtonClick, true);
  }

  function bindCopyButtons(root) {
    if (root?.matches?.('button[data-testid="copy-turn-action-button"]')) bindCopyButton(root);
    for (const button of root?.querySelectorAll?.('button[data-testid="copy-turn-action-button"]') || []) {
      bindCopyButton(button);
    }
  }

  function startCopyButtonBinding() {
    bindCopyButtons(document);
    if (typeof MutationObserver !== 'function' || !document.documentElement) return;
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) bindCopyButtons(node);
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    stopCopyButtonBinding = () => {
      observer.disconnect();
      for (const button of copyButtons) button.removeEventListener('click', onCopyButtonClick, true);
      copyButtons.clear();
      stopCopyButtonBinding = null;
    };
  }

  function deepLinkTargetFromHash() {
    if (!location.hash.startsWith(`#${DEEP_LINK_PREFIX}`)) return '';
    try {
      const [encodedId, ...params] = location.hash.slice(DEEP_LINK_PREFIX.length + 1).split('&');
      const prompt = new URLSearchParams(params.join('&')).get('prompt');
      const toc = new URLSearchParams(params.join('&')).get('toc');
      return { messageId: decodeURIComponent(encodedId), promptIndex: prompt === null ? -1 : Number(prompt), hasToc: toc === null ? null : toc === '1' };
    } catch (_) {
      return '';
    }
  }

  function hasYamlCopyDeepLink() {
    return location.hash.startsWith(`#${DEEP_LINK_PREFIX}`);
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
      observer.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['data-toc-item-index']
      });
    });
  }

  function escapeAttributeValue(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function clearTargetHighlight() {
    for (const message of document.querySelectorAll?.(`[${TARGET_MARKER}]`) || []) {
      message.removeAttribute(TARGET_MARKER);
      message.style.outline = '';
      message.style.outlineOffset = '';
      message.style.boxShadow = '';
    }
  }

  function highlightTarget(message) {
    clearTargetHighlight();
    message.setAttribute(TARGET_MARKER, 'true');
    message.style.outline = '3px solid #10a37f';
    message.style.outlineOffset = '6px';
    message.style.boxShadow = '0 0 0 6px rgba(16, 163, 127, .16)';
  }

  function watchTargetHighlight(selector) {
    stopTargetHighlightWatch?.();
    stopTargetHighlightWatch = null;
    if (typeof MutationObserver !== 'function' || !document.documentElement) return;
    const restore = () => {
      const message = document.querySelector(selector);
      if (!message || message.hasAttribute(TARGET_MARKER)) return;
      highlightTarget(message);
    };
    const observer = new MutationObserver(restore);
    observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['data-message-id']
    });
    stopTargetHighlightWatch = () => {
      observer.disconnect();
      if (stopTargetHighlightWatch) stopTargetHighlightWatch = null;
    };
  }

  function scrollToTarget(message) {
    const scroll = () => message.isConnected !== false && message.scrollIntoView({ behavior: 'auto', block: 'center' });
    message.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // ChatGPT may attach the message before its scroll root finishes its layout.
    // Re-align after that layout settles; this is especially common on no-TOC chats.
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(scroll);
    setTimeout(scroll, 160);
  }

  function waitForMountedAnswer(locate, timeoutMs = 30000) {
    if (locate()) return Promise.resolve(true);
    if (typeof MutationObserver !== 'function' || !document.documentElement) return Promise.resolve(false);
    return new Promise(resolve => {
      const observer = new MutationObserver(() => {
        if (!locate()) return;
        observer.disconnect();
        clearTimeout(timeout);
        resolve(true);
      });
      const timeout = setTimeout(() => {
        observer.disconnect();
        resolve(false);
      }, timeoutMs);
      observer.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['data-message-id']
      });
    });
  }

  async function navigateToDeepLinkedAnswer() {
    stopDeepLinkWatch?.();
    stopDeepLinkWatch = null;
    stopTargetHighlightWatch?.();
    stopTargetHighlightWatch = null;
    clearTargetHighlight();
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
      scrollToTarget(message);
      highlightTarget(message);
      watchTargetHighlight(selector);
      showStatus('已定位到该回答');
      return true;
    };
    if (locate()) return;
    if (targetInfo.hasToc === false) {
      if (await waitForMountedAnswer(locate)) return;
      showStatus('该短对话没有 TOC，目标回答 30 秒内未挂载');
      return;
    }
    // Short conversations do not render ChatGPT's Prompt TOC. Their complete
    // conversation is mounted directly, so wait for the exact answer instead.
    if (targetInfo.hasToc === null && !document.querySelector('button[data-toc-item-index]')) {
      if (await waitForMountedAnswer(locate)) return;
    }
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
      } else { showStatus('链接标记为含 TOC，但原生 Prompt 导航 30 秒内未出现'); return; }
    } else {
      showStatus('旧链接缺少用户问题导航锚点，请重新复制回答');
      return;
    }
    if (typeof MutationObserver !== 'function' || !document.documentElement) {
      showStatus('原生 Prompt 已跳转，但目标回答 30 秒内未挂载');
      return;
    }
    observer = new MutationObserver(locate);
    observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['data-message-id']
    });
    timeout = setTimeout(() => {
      stop();
      showStatus('目标回答尚未加载，请先正常滚动到该位置');
    }, 30000);
    stopDeepLinkWatch = stop;
  }

  function stopDeepLinkMonitoring() {
    stopDeepLinkWatch?.();
    stopDeepLinkWatch = null;
    stopTargetHighlightWatch?.();
    stopTargetHighlightWatch = null;
    clearTargetHighlight();
  }

  function onHashChange() {
    // Normal ChatGPT hash navigation is unrelated to this extension. Do not
    // start a locator or observer unless the URL was created by this extension.
    if (hasYamlCopyDeepLink()) {
      void navigateToDeepLinkedAnswer();
    } else {
      stopDeepLinkMonitoring();
    }
  }

  startCopyButtonBinding();
  window.addEventListener('hashchange', onHashChange);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onHashChange, { once: true });
  } else if (hasYamlCopyDeepLink()) {
    void navigateToDeepLinkedAnswer();
  }
  window.__CHATGPT_YAML_COPY__ = {
    version: VERSION,
    cleanup() {
      stopCopyButtonBinding?.();
      window.removeEventListener('hashchange', onHashChange);
      stopDeepLinkMonitoring();
      if (statusTimer) clearTimeout(statusTimer);
      document.getElementById(STATUS_ID)?.remove();
    }
  };
})();
