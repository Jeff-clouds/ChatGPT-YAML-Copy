# ChatGPT YAML Copy

一个独立的 Manifest V3 Chrome 扩展：点击 ChatGPT 每条回答的官方“复制回复”按钮时，保留 ChatGPT 原生复制出的 Markdown，并在其前面添加 YAML 表头。

表头只包含 `source`、`conversation_title`、`url`、`copied_at`；不写入 conversation ID 或 message ID。`url` 使用私有扩展深链：打开后会定位到对应回答。

## 行为边界

- 仅处理 `data-testid="copy-turn-action-button"` 的整条回答复制按钮。
- 不处理代码块、输入框或页面其他复制操作。
- 原生复制无法包装时，扩展保留原复制结果并尝试补加表头；若剪贴板权限被拒绝，原结果不会被破坏。
- 成功时右下角显示“已复制，并添加 YAML 表头”。
- 深链只在安装本扩展的浏览器中生效。对于虚拟化长对话，扩展会从当前会话分支将回答映射到对应的用户问题序号，最多等待 30 秒让 ChatGPT 原生 `Prompt N` 导航出现；只有目标回答实际被 ChatGPT 挂载并进入原页面视口时才提示成功。

## 本地加载

1. 打开 `chrome://extensions` 并开启开发者模式。
2. 选择“加载已解压的扩展程序”。
3. 选择本目录 `ChatGPT-YAML-Copy`。

## 验证

```bash
node tests/content.test.mjs
```
