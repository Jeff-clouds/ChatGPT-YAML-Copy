# ChatGPT YAML Copy

一个独立的 Manifest V3 Chrome 扩展：点击 ChatGPT 每条回答的官方“复制回复”按钮时，保留 ChatGPT 原生复制出的 Markdown，并在其前面添加 YAML 表头。

最新公开 Release 为 `v0.4.0`；本地工作区如有未提交改动，以代码和 `git status` 为准，不能视为已发布版本。

表头只包含 `source`、`conversation_title`、`url`、`created`；不写入 conversation ID 或 message ID。`url` 使用私有扩展深链，并在复制时写入 `toc=1` 或 `toc=0`，打开后会直接选择对应定位路径。

## 行为边界

- 仅处理 `data-testid="copy-turn-action-button"` 的整条回答复制按钮。
- 不处理代码块、输入框或页面其他复制操作。
- 复制逻辑只绑定 ChatGPT 官方“复制回复”按钮；不会在文档层监听所有点击。
- 原生复制无法包装时，扩展保留原复制结果并尝试补加表头；若剪贴板权限被拒绝，原结果不会被破坏。
- 成功时右下角显示“已复制，并添加 YAML 表头”。
- 深链只在安装本扩展的浏览器中生效。`toc=1` 时，扩展最多等待 30 秒让 ChatGPT 原生 `Prompt N` 导航出现，再由宿主跳转；只有目标回答实际被挂载并进入原页面视口时才提示成功。
- `toc=0` 时，扩展完全跳过 TOC 和会话树推断，最多等待 30 秒让短对话的目标回答节点直接挂载或获得 `data-message-id` 后定位；节点挂载后会在布局稳定时再次对齐滚动位置。
- 定位成功的回答会保持绿色描边，直到打开另一条深链、刷新页面或扩展被卸载；即使 ChatGPT 在原生 Prompt 跳转后重建回答节点，当前深链目标也会自动恢复高亮，便于核对实际落点。
- 只有 URL 带有本扩展写入的 `#chatgpt-yaml-copy=` 标识时才会启动定位监听；普通浏览和 ChatGPT 自己的 hash 跳转不会运行定位逻辑。
- 普通浏览不拦截页面请求；仅旧式深链缺少用户问题锚点时，才会按需读取一次会话数据。

## 本地加载

1. 打开 `chrome://extensions` 并开启开发者模式。
2. 选择“加载已解压的扩展程序”。
3. 选择本目录 `ChatGPT-YAML-Copy`。

## 验证

```bash
node tests/content.test.mjs
```
