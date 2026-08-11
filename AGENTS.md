# ChatGPT YAML Copy

## Purpose

Minimal Manifest V3 extension for ChatGPT: preserve the native answer Markdown copy and prepend local YAML metadata plus a private answer deep link.

## Run and verify

```bash
node tests/content.test.mjs
```

Load this directory unpacked from `chrome://extensions`; the extension has no build step.

## Structure

- `manifest.json` — MV3 permissions and MAIN-world document-start injection.
- `content.js` — copy interception, deep-link parsing, native Prompt navigation, and status UI.
- `tests/content.test.mjs` — content-script behavior regression test.

## Constraints

- Handle only ChatGPT's `copy-turn-action-button`; never modify code-block or unrelated copies.
- Keep ChatGPT's native copied Markdown as the body; do not reconstruct it from DOM/API data.
- Do not add standalone conversation ID or message ID fields to YAML.
- At copy time, store the UI's TOC state in the URL: `toc=1` uses native `Prompt N`; `toc=0` waits for the direct answer node.
- A deep link succeeds only when the original ChatGPT page mounts and scrolls to the target assistant message; do not claim success from API data alone.
- Keep observers and timers bounded and clean them up during reinjection.

## Current state

`v0.3.0` is the latest published release. The local `main` worktree may contain unreleased follow-up changes; verify status before releasing.
