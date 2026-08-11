import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../content.js', import.meta.url), 'utf8');
const listeners = new Map();
const buttonListeners = new Map();
const writes = [];
let clipboardText = '';
const assistant = { getAttribute: name => name === 'data-message-id' ? 'assistant-message' : '' };
const turn = { querySelectorAll: selector => selector === '[data-message-author-role="assistant"][data-message-id]' ? [assistant] : [] };
const button = {
  dataset: { testid: 'copy-turn-action-button' },
  closest: selector => selector === 'button' ? button : selector === '[data-testid^="conversation-turn-"]' ? turn : null,
  addEventListener(type, listener) { buttonListeners.set(type, listener); },
  removeEventListener() {}
};
const context = {
  window: { addEventListener() {}, removeEventListener() {} },
  location: { href: 'https://chatgpt.com/c/example', hash: '' },
  document: {
    title: 'Example conversation', body: { appendChild() {} },
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener() {}, getElementById() { return null; },
    createElement() { return { style: {}, setAttribute() {}, remove() {} }; },
    querySelector(selector) { return /^button\[data-toc-(active|item-index)\]$/.test(selector) ? { dataset: { tocItemIndex: '1' } } : null; },
    querySelectorAll(selector) { return selector === 'button[data-testid="copy-turn-action-button"]' ? [button] : []; }
  },
  navigator: {
    clipboard: {
      async readText() { return clipboardText; },
      async writeText(value) { clipboardText = value; writes.push(value); }
    }
  },
  Date: class extends Date { toISOString() { return '2026-08-11T00:00:00.000Z'; } },
  URL, URLSearchParams, encodeURIComponent, decodeURIComponent, Promise, setTimeout, clearTimeout, console
};

vm.runInNewContext(source, context);
buttonListeners.get('click')({ currentTarget: button });
await context.navigator.clipboard.writeText('# Native Markdown\n\nPreserved.');
await new Promise(resolve => setTimeout(resolve, 0));

assert.equal(writes.length, 1);
assert.match(writes[0], /^---\nsource: "chatgpt"\nconversation_title: "Example conversation"\nurl: "https:\/\/chatgpt\.com\/c\/example#chatgpt-yaml-copy=assistant-message&prompt=1&toc=1"\ncreated: "2026-08-11T00:00:00\.000Z"\n---\n\n# Native Markdown\n\nPreserved\.$/);
context.window.__CHATGPT_YAML_COPY__.cleanup();

let scrolled = false;
const deepMessage = {
  style: {},
  setAttribute() {},
  removeAttribute() {},
  scrollIntoView(options) { scrolled = options.behavior === 'smooth' && options.block === 'center'; }
};
const deepContext = {
  window: { addEventListener() {}, removeEventListener() {} },
  location: {
    href: 'https://chatgpt.com/c/example#chatgpt-yaml-copy=assistant-message',
    hash: '#chatgpt-yaml-copy=assistant-message'
  },
  document: {
    title: 'Example conversation', readyState: 'complete', documentElement: {}, body: { appendChild() {} },
    addEventListener() {}, removeEventListener() {}, getElementById() { return null; },
    createElement() { return { style: {}, setAttribute() {}, remove() {} }; },
    querySelector(selector) { return selector === '[data-message-id="assistant-message"]' ? deepMessage : null; },
    querySelectorAll() { return []; }
  },
  navigator: { clipboard: {} },
  Date, URL, URLSearchParams, encodeURIComponent, decodeURIComponent, Promise, setTimeout, clearTimeout, console
};
vm.runInNewContext(source, deepContext);
assert.equal(scrolled, true, 'a YAML answer deep link must scroll to its mounted message');
deepContext.window.__CHATGPT_YAML_COPY__.cleanup();
console.log('content YAML copy ok');
