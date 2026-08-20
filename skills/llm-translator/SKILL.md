---
name: llm-translator
description: Operate llm-translator through its MCP tools to inspect projects, run resumable game or structured-resource translation jobs, resolve failures, validate results, and export localized resources.
---

# llm-translator

Use the `llm-translator` MCP server as the sole control plane. The service owns batching, context, provider calls, retries, checkpoints, validation, and export.

## Workflow

1. Call `list_projects`, then `inspect_project` and `inspect_resource` before creating work. Reuse a compatible existing project, resource, and job when possible.
2. Call `list_translation_profiles`. Prefer a profile whose language pair and model behavior match the project; do not silently change a running job's semantic configuration.
3. Call `create_translation_job`, then `start_translation_job`. Do not split entries or call an LLM directly—the engine preserves context and recovery guarantees.
4. Poll `get_translation_job_status` at reasonable intervals. Do not subscribe to individual entry events or request all translations as a status mechanism.
5. If the job fails, call `get_translation_issues`, then `retry_translation_failures`. Stop after the configured service retry policy or when the remaining issue requires human or provider configuration changes.
6. Call `validate_translation_job` before export. Resolve error-severity issues and revalidate.
7. Call `export_translation` only when the job is complete and validation has no unresolved errors.

## Invariants

- Never overwrite or retranslate a `LOCKED` translation. Ask for explicit human intent before unlocking it.
- Resume an existing paused or recovered job instead of creating a duplicate.
- Treat service state as authoritative across Web, CLI, and MCP clients.
- Use job controls for pause, resume, cancel, and retry; never manipulate batches or checkpoints directly.
