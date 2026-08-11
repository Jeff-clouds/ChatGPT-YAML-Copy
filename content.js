(() => {
  'use strict';

  const VERSION = '1.0.0';
  const STATUS_ID = 'chatgpt-yaml-copy-status';
  const existing = window.__CHATGPT_YAML_COPY__;
  if (existing?.version === VERSION) return;
  existing?.cleanup?.();

  let statusTimer = null;

  function yamlString(value) {
    return JSON.stringify(String(value || ''));
  }

  function formatCopy(nativeMarkdown) {
    return [
      '---',
      'source: "chatgpt"',
      `conversation_title: ${yamlString(document.title)}`,
      `url: ${yamlString(location.href)}`,
      `copied_at: ${yamlString(new Date().toISOString())}`,
      '---',
      '',
      nativeMarkdown
    ].join('\n');
  }

  function isAnswerCopyButton(target) {
    const button = target?.closest?.('button');
    if (!button || button.dataset?.testid !== 'copy-turn-action-button') return false;
    const turn = button.closest('[data-testid^="conversation-turn-"]');
    return Boolean(turn?.querySelector('[data-message-author-role="assistant"]'));
  }

  function showSuccess() {
    const previous = document.getElementById(STATUS_ID);
    const status = previous || document.createElement('div');
    status.id = STATUS_ID;
    status.setAttribute('role', 'status');
    status.textContent = '已复制，并添加 YAML 表头';
    Object.assign(status.style, {
      position: 'fixed', right: '20px', bottom: '20px', zIndex: '2147483647',
      padding: '8px 12px', borderRadius: '8px', background: 'rgba(0, 0, 0, .78)',
      color: '#fff', fontSize: '13px', pointerEvents: 'none'
    });
    if (!previous) document.body?.appendChild(status);
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => status.remove(), 2400);
  }

  async function appendAfterNativeCopy() {
    if (!navigator.clipboard?.readText || !navigator.clipboard?.writeText) return;
    try {
      const nativeMarkdown = await navigator.clipboard.readText();
      if (!nativeMarkdown || nativeMarkdown.startsWith('---\nsource: "chatgpt"\n')) return;
      await navigator.clipboard.writeText(formatCopy(nativeMarkdown));
      showSuccess();
    } catch (error) {
      console.debug('ChatGPT YAML Copy: native copy was left unchanged', error);
    }
  }

  function wrapClipboardWrite() {
    const clipboard = navigator.clipboard;
    const original = clipboard?.writeText;
    if (typeof original !== 'function') return null;
    let used = false;
    let restored = false;
    try {
      clipboard.writeText = function yamlCopyWrite(text) {
        used = true;
        const result = original.call(clipboard, formatCopy(String(text || '')));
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
    if (!isAnswerCopyButton(event.target)) return;
    const copiedFromUrl = location.href;
    const transaction = wrapClipboardWrite();
    setTimeout(() => {
      transaction?.restore();
      if (!transaction?.used() && location.href === copiedFromUrl) void appendAfterNativeCopy();
    }, 0);
  }

  document.addEventListener('click', onClick, true);
  window.__CHATGPT_YAML_COPY__ = {
    version: VERSION,
    cleanup() {
      document.removeEventListener('click', onClick, true);
      if (statusTimer) clearTimeout(statusTimer);
      document.getElementById(STATUS_ID)?.remove();
    }
  };
})();
