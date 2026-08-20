# llm-translator

`llm-translator` 是一个本地优先的 LLM 游戏文本本地化服务。它将语义连续的文本组成批次，通过 OpenAI-compatible API 翻译，并使用 SQLite 保存任务、检查点、译文和校验结果。

同一套业务状态可由 Web、CLI、MCP 和 Agent Skill 共同操作，适合长时间、大批量且需要暂停、恢复、重试和人工校对的翻译任务。

## 主要功能

- 语义批处理以及前后文、术语表、角色信息和自定义提示词注入
- 自定义 OpenAI-compatible Endpoint、模型、请求头和限流参数
- 并发翻译、自动重试、局部重试、断点续传和崩溃恢复
- 翻译校验、人工编辑、锁定与重新翻译
- React Web 控制台、CLI、MCP Server 和 Agent Skill
- Codex 与 Claude Code 插件清单

## 快速启动

需要 [Bun](https://bun.sh/) 1.3 或更高版本。

```bash
bun install
bun run dev
```

打开 <http://127.0.0.1:4173> 使用 Web 控制台。HTTP/SSE 服务默认监听 <http://127.0.0.1:4317>。

如需分别启动服务与 Web：

```bash
bun run dev:svc
bun run dev:web
```

模型服务、数据库和端口等配置见 [.env.example](./.env.example)。

## Codex / Claude Code

仓库提供统一 namespace 为 `llm-translator` 的 Skill 与 MCP Server：

- Skill：[`skills/llm-translator/SKILL.md`](./skills/llm-translator/SKILL.md)
- MCP：[`apps/mcp/src/index.ts`](./apps/mcp/src/index.ts)
- Agent 安装：[`docs/AGENT_INSTALL.md`](./docs/AGENT_INSTALL.md)

请让 Codex 或 Claude Code 读取 Agent 安装文档，以完成依赖安装、Skill/MCP 注册和连通性验证。

## 项目校验

```bash
bun run check
bun run build
```
