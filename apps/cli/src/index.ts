#!/usr/bin/env bun
import { LocalizationClient } from "@loc/sdk";

const args = process.argv.slice(2);
const endpoint = flag("--endpoint") ?? process.env.LOC_ENDPOINT ?? "http://127.0.0.1:4317";
const client = new LocalizationClient(endpoint);

try {
  const [group, action] = args.filter((argument) => !argument.startsWith("--"));
  if (group === "serve") {
    const child = Bun.spawn(["bun", "apps/svc/src/index.ts"], {
      cwd: process.cwd(),
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });
    process.exit(await child.exited);
  }
  if (group === "project" && action === "list") print(await client.listProjects());
  else if (group === "job" && action === "create") {
    print(
      await client.createJob({
        projectId: required("--project"),
        resourceId: required("--resource"),
        profileId: required("--profile"),
      }),
    );
  } else if (
    group === "job" &&
    ["start", "pause", "resume", "cancel", "retry"].includes(action ?? "")
  ) {
    print(
      await client.controlJob(
        required("--job"),
        action as "start" | "pause" | "resume" | "cancel" | "retry",
      ),
    );
  } else if (group === "job" && action === "status") print(await client.getJob(required("--job")));
  else if (group === "validate") print(await client.validate(required("--job")));
  else if (group === "export") {
    const output = flag("--output");
    const content = await client.export(required("--job"));
    if (output) {
      await Bun.write(output, content);
      print({ output });
    } else process.stdout.write(content);
  } else usage();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}

function flag(name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function required(name: string): string {
  const value = flag(name);
  if (!value) throw new Error(`Missing required option ${name}`);
  return value;
}

function print(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function usage(): never {
  process.stdout.write(`loc commands:
  loc serve
  loc project list
  loc job create --project ID --resource ID --profile ID
  loc job start|pause|resume|cancel|retry --job ID
  loc job status --job ID
  loc validate --job ID
  loc export --job ID [--output FILE]

All client commands accept --endpoint URL.\n`);
  process.exit(0);
}
