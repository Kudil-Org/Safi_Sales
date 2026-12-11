// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import Fastify from "fastify";
import { createClient } from "@supabase/supabase-js";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { loadConfig } from "./config.js";
import { HttpCalnodeClient, LocalCalnodeClient } from "./adapters/calendar.js";
import { HttpGatewayClient, LocalGatewayClient } from "./adapters/gateway.js";
import { ClickHouseEventSink, SafeConsoleEventSink } from "./events/sinks.js";
import { SalesError } from "./domain/types.js";
import { registerApiRoutes } from "./api/routes.js";
import { SalesService } from "./sales/sales-service.js";
import { FileSalesStore } from "./storage/file-store.js";
import { SupabaseSalesStore } from "./storage/supabase-store.js";
import { registerChatRoute } from "./ai/chat.js";

export async function buildServer() {
  const config = loadConfig();
  if (config.nodeEnv === "production" && config.authMode !== "supabase") {
    throw new Error("Supabase authentication is required in production; local demo authentication is not safe for deployment.");
  }
  if (config.authMode === "supabase" && (!config.supabaseUrl || !config.supabaseAnonKey || !config.supabaseServiceRoleKey)) {
    throw new Error("Supabase URL, anon key, and service role key are required when AUTH_MODE=supabase.");
  }
  const authClient = config.supabaseUrl && config.supabaseAnonKey
    ? createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : undefined;
  const store = config.supabaseUrl && config.supabaseServiceRoleKey
    ? SupabaseSalesStore.create(config.supabaseUrl, config.supabaseServiceRoleKey)
    : await FileSalesStore.open(config.dataFile);
  const gateway = config.gatewayUrl ? new HttpGatewayClient(config.gatewayUrl) : new LocalGatewayClient();
  const calendar = config.calnodeBookingUrl ? new HttpCalnodeClient(config.calnodeBookingUrl, config.calnodeToken) : new LocalCalnodeClient();
  const events = config.clickhouseUrl
    ? new ClickHouseEventSink(config.clickhouseUrl, config.clickhouseUsername, config.clickhousePassword, config.clickhouseDatabase)
    : new SafeConsoleEventSink();
  const service = new SalesService({ store, gateway, calendar, eventSink: events, instanceLocation: config.publicServiceUrl });
  const app = Fastify({ logger: { level: config.nodeEnv === "test" ? "silent" : "info", redact: ["req.headers.authorization", "req.headers.x-windmill-token"] } });
  app.setErrorHandler((error, request, reply) => sendProblem(error as Error & { statusCode?: number; code?: string; details?: Record<string, unknown> }, request, reply));
  await registerApiRoutes(app, {
    service, gateway,
    auth: { mode: config.authMode, supabase: authClient },
    windmillRunToken: config.windmillRunToken,
    allowTestClock: config.allowTestClock,
  });
  registerChatRoute(app, { service, config, auth: { mode: config.authMode, supabase: authClient } });
  await registerStaticFiles(app);
  app.addHook("onClose", async () => { if (events instanceof ClickHouseEventSink) await events.close(); });
  return app;
}

export async function sendProblem(error: Error & { statusCode?: number; code?: string; details?: Record<string, unknown> }, request: FastifyRequest, reply: FastifyReply) {
  const status = error instanceof SalesError ? error.statusCode : error.statusCode && error.statusCode >= 400 && error.statusCode < 600 ? error.statusCode : 500;
  if (!(error instanceof SalesError) && status >= 500) request.log.error({ err: error }, "Request failed");
  const known = new Set(["invalid-request", "template-fails-schema", "hash-mismatch", "secret-found", "not-signed-in", "not-allowed", "not-found", "internal"]);
  const type = known.has(error.code ?? "") ? error.code! : status === 401 ? "not-signed-in" : status === 403 ? "not-allowed" : status === 404 ? "not-found" : status >= 500 ? "internal" : "invalid-request";
  const detailErrors = error.details?.errors as Array<{ path?: string; message?: string }> | undefined;
  const missing = error.details?.missing as string[] | undefined;
  return reply.code(status).type("application/problem+json").send({
    type,
    title: error instanceof SalesError ? error.message : status >= 500 ? "The request could not be completed." : error.message,
    status,
    ...(detailErrors ? { errors: detailErrors } : missing ? { errors: missing.map((name) => ({ path: "/fields", message: `Missing required field: ${name}` })) } : undefined),
  });
}

async function registerStaticFiles(app: FastifyInstance) {
  const webRoot = resolve("apps/workshop/dist");
  const contentTypes: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
  app.get("/", async (_request, reply) => {
    try { return reply.type("text/html; charset=utf-8").send(await readFile(resolve(webRoot, "index.html"))); }
    catch { return reply.code(404).type("text/plain").send("Workshop build not found. Run npm run build."); }
  });
  app.get("/assets/*", async (request, reply) => {
    const relative = (request.params as { "*"?: string })["*"] ?? "";
    const filename = resolve(webRoot, "assets", relative);
    const assetRoot = resolve(webRoot, "assets") + sep;
    if (!filename.startsWith(assetRoot)) throw new SalesError("not-found", "Asset not found.", 404);
    try {
      await stat(filename);
      return reply.type(contentTypes[extname(filename)] ?? "application/octet-stream").send(createReadStream(filename));
    } catch { throw new SalesError("not-found", "Asset not found.", 404); }
  });
}

async function main() {
  const app = await buildServer();
  const config = loadConfig();
  await app.listen({ host: config.host, port: config.port });
  app.log.info({ address: `http://${config.host}:${config.port}` }, "Safi Sales is ready");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "Server failed"}\n`); process.exitCode = 1; });
}

