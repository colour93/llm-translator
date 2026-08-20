# llm-translator Agent 快速安装

本文供 Codex、Claude Code 或其他 coding agent 读取。目标是从当前仓库安装并验证统一 namespace 为 `llm-translator` 的 Skill 与 MCP Server。

## 1. 前置条件

- Bun 1.3 或更高版本已加入 `PATH`
- 当前仓库的绝对路径已知，以下记为 `<repo>`
- 不覆盖用户已有配置；修改配置时合并 `llm-translator` 条目

先在仓库根目录执行：

```bash
bun install
bun run check
```

## 2. 启动业务服务

MCP 是业务服务的适配器，使用前必须保持服务运行：

```bash
bun run dev:svc
```

默认地址为 `http://127.0.0.1:4317`。如使用其他地址，同时为 MCP 设置 `LOC_ENDPOINT`。

## 3. Codex

仓库包含 `.codex-plugin/plugin.json` 和 `.mcp.json`。如果当前 Codex 环境通过本地 marketplace 安装插件，应将此仓库作为 `llm-translator` 插件源；不要复制或改名其中的 Skill/MCP namespace。

未使用插件 marketplace 时，可以直接安装 Skill 并注册 MCP：

1. 将 `<repo>/skills/llm-translator` 链接或复制到 `$CODEX_HOME/skills/llm-translator`；未设置 `CODEX_HOME` 时使用 `~/.codex/skills/llm-translator`。
2. 使用绝对路径注册 MCP：

```bash
codex mcp add llm-translator \
  --env LOC_ENDPOINT=http://127.0.0.1:4317 \
  -- bun run <repo>/apps/mcp/src/index.ts
```

若已存在同名 MCP，先检查其配置，仅在确认它属于本项目后更新。

## 4. Claude Code

仓库包含 `.claude-plugin/plugin.json`、`skills/llm-translator/SKILL.md` 和 `.mcp.json`。临时加载并验证：

```bash
claude --plugin-dir <repo>
```

也可以按 Claude Code 的 skills-directory plugin 方式，将整个 `<repo>` 链接到 `~/.claude/skills/llm-translator`，然后重新启动 Claude Code。不要只链接内部 `SKILL.md`，否则不会同时加载插件附带的 MCP Server。

如需绕过插件机制直接注册 MCP：

```bash
claude mcp add --transport stdio llm-translator \
  --env LOC_ENDPOINT=http://127.0.0.1:4317 \
  -- bun run <repo>/apps/mcp/src/index.ts
```

## 5. 验证

安装后开启一个新会话，并确认：

1. Skill 名或插件 namespace 显示为 `llm-translator`。
2. MCP server 名显示为 `llm-translator`。
3. MCP 提供 `list_projects`、`inspect_project`、`create_translation_job`、`get_translation_job_status`、`validate_translation_job` 和 `export_translation` 等工具。
4. 调用 `list_projects` 能连接到正在运行的业务服务，而不是返回连接失败。

仓库级验证命令：

```bash
bun run check
bun run build
```
