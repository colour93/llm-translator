import { createApplication } from "./app";

const application = createApplication();
const host = process.env.LOC_HOST ?? "127.0.0.1";
const port = Number(process.env.LOC_PORT ?? 4317);

application.engine.recover();

const server = Bun.serve({
  hostname: host,
  port,
  fetch: application.fetch,
});

process.stderr.write(
  `${JSON.stringify({ timestamp: new Date().toISOString(), type: "service.started", url: server.url.href })}\n`,
);

const shutdown = (): void => {
  server.stop();
  application.database.close();
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
