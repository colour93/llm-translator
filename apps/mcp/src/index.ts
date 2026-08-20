#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { LocalizationClient } from "@loc/sdk";
import { z } from "zod";

const endpoint = process.env.LOC_ENDPOINT ?? "http://127.0.0.1:4317";
const client = new LocalizationClient(endpoint);
const server = new McpServer({ name: "llm-translator", version: "0.1.0" });

const result = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
  structuredContent: isRecord(value) ? value : { result: value },
});

server.registerTool(
  "list_projects",
  { description: "List localization projects with compact metadata", inputSchema: {} },
  async () => result(await client.listProjects()),
);

server.registerTool(
  "inspect_project",
  {
    description: "Inspect one project, including its resources and jobs",
    inputSchema: { projectId: z.string().describe("Project ID") },
  },
  async ({ projectId }) => result(await client.inspectProject(projectId)),
);

server.registerTool(
  "inspect_resource",
  {
    description: "Inspect a normalized resource and its translation entries",
    inputSchema: { resourceId: z.string().describe("Resource ID") },
  },
  async ({ resourceId }) => {
    const resource = await client.inspectResource(resourceId);
    return result({
      ...resource,
      entries: resource.entries.slice(0, 100),
      truncated: resource.entries.length > 100,
    });
  },
);

server.registerTool(
  "list_translation_profiles",
  { description: "List reusable translation profiles", inputSchema: {} },
  async () => result(await client.listProfiles()),
);

server.registerTool(
  "create_translation_job",
  {
    description: "Create a persisted translation job using a resource and profile",
    inputSchema: {
      projectId: z.string(),
      resourceId: z.string(),
      profileId: z.string(),
    },
  },
  async (input) => result(await client.createJob(input)),
);

for (const [name, action] of [
  ["start_translation_job", "start"],
  ["pause_translation_job", "pause"],
  ["resume_translation_job", "resume"],
  ["cancel_translation_job", "cancel"],
] as const) {
  server.registerTool(
    name,
    { description: `${action} a persisted translation job`, inputSchema: { jobId: z.string() } },
    async ({ jobId }) => result(await client.controlJob(jobId, action)),
  );
}

server.registerTool(
  "get_translation_job_status",
  {
    description: "Get compact current job status and progress",
    inputSchema: { jobId: z.string() },
  },
  async ({ jobId }) => {
    const job = await client.getJob(jobId);
    return result({ ...job.progress, updatedAt: job.updatedAt, error: job.error });
  },
);

server.registerTool(
  "get_translation_issues",
  {
    description: "List validation and translation issues for a job",
    inputSchema: { jobId: z.string() },
  },
  async ({ jobId }) => result(await client.getIssues(jobId)),
);

server.registerTool(
  "retry_translation_failures",
  {
    description: "Retry only failed or missing entries in a job",
    inputSchema: { jobId: z.string() },
  },
  async ({ jobId }) => result(await client.controlJob(jobId, "retry")),
);

server.registerTool(
  "validate_translation_job",
  { description: "Run translation validators for a job", inputSchema: { jobId: z.string() } },
  async ({ jobId }) => result(await client.validate(jobId)),
);

server.registerTool(
  "export_translation",
  {
    description: "Export the translated standard JSON resource",
    inputSchema: { jobId: z.string() },
  },
  async ({ jobId }) => {
    const content = await client.export(jobId);
    return result({ jobId, content, bytes: new TextEncoder().encode(content).length });
  },
);

await server.connect(new StdioServerTransport());

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
