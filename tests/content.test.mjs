import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../content.js', import.meta.url), 'utf8');
const listeners = new Map();
const writes = [];
let clipboardText = '';
const assistant = { getAttribute: () => 'assistant-message' };
const turn = { querySelector: selector => selector === '[data-message-author-role="assistant"]' ? assistant : null };
const button = {
  dataset: { testid: 'copy-turn-action-button' },
  closest: selector => selector === '[data-testid^="conversation-turn-"]' ? turn : null
};
const context = {
  window: { addEventListener() {}, removeEventListener() {} },
  location: { href: 'https://chatgpt.com/c/example' },
  document: {
    title: 'Example conversation', body: { appendChild() {} },
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener() {}, getElementById() { return null; },
    createElement() { return { style: {}, setAttribute() {}, remove() {} }; }
  },
  navigator: {
    clipboard: {
      async readText() { return clipboardText; },
      async writeText(value) { clipboardText = value; writes.push(value); }
    }
  },
  Date: class extends Date { toISOString() { return '2026-08-11T00:00:00.000Z'; } },
  Promise, setTimeout, clearTimeout, console
};

vm.runInNewContext(source, context);
listeners.get('click')({ target: { closest: selector => selector === 'button' ? button : null } });
await context.navigator.clipboard.writeText('# Native Markdown\n\nPreserved.');
await new Promise(resolve => setTimeout(resolve, 0));

assert.equal(writes.length, 1);
assert.match(writes[0], /^---\nsource: "chatgpt"\nconversation_title: "Example conversation"\nurl: "https:\/\/chatgpt\.com\/c\/example"\ncopied_at: "2026-08-11T00:00:00\.000Z"\n---\n\n# Native Markdown\n\nPreserved\.$/);
context.window.__CHATGPT_YAML_COPY__.cleanup();
console.log('content YAML copy ok');
