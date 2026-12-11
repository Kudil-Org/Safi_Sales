// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { resolve } from "node:path";

export interface AppConfig {
  host: string;
  port: number;
  nodeEnv: string;
  authMode: "local" | "supabase";
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseServiceRoleKey?: string;
  gatewayUrl?: string;
  calnodeBookingUrl?: string;
  calnodeToken?: string;
  clickhouseUrl?: string;
  clickhouseUsername?: string;
  clickhousePassword?: string;
  clickhouseDatabase?: string;
  windmillRunToken?: string;
  litellmBaseUrl?: string;
  litellmApiKey?: string;
  litellmModel: string;
  publicServiceUrl: string;
  dataFile: string;
  allowTestClock: boolean;
}

function optional(name: string) { return process.env[name]?.trim() || undefined; }

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const authMode = (process.env.AUTH_MODE ?? (nodeEnv === "production" ? "supabase" : "local")) as AppConfig["authMode"];
  if (authMode !== "local" && authMode !== "supabase") throw new Error("AUTH_MODE must be local or supabase.");
  return {
    host: process.env.HOST ?? "127.0.0.1",
    port: Number(process.env.PORT ?? 3000),
    nodeEnv,
    authMode,
    supabaseUrl: optional("SUPABASE_URL"),
    supabaseAnonKey: optional("SUPABASE_ANON_KEY"),
    supabaseServiceRoleKey: optional("SUPABASE_SERVICE_ROLE_KEY"),
    gatewayUrl: optional("GATEWAY_URL"),
    calnodeBookingUrl: optional("CALNODE_BOOKING_URL"),
    calnodeToken: optional("CALNODE_TOKEN"),
    clickhouseUrl: optional("CLICKHOUSE_URL"),
    clickhouseUsername: optional("CLICKHOUSE_USERNAME"),
    clickhousePassword: optional("CLICKHOUSE_PASSWORD"),
    clickhouseDatabase: process.env.CLICKHOUSE_DATABASE ?? "default",
    windmillRunToken: optional("WINDMILL_RUN_TOKEN"),
    litellmBaseUrl: optional("LITELLM_BASE_URL"),
    litellmApiKey: optional("LITELLM_API_KEY"),
    litellmModel: process.env.LITELLM_MODEL ?? "standard",
    publicServiceUrl: process.env.PUBLIC_SERVICE_URL ?? "http://127.0.0.1:3000",
    dataFile: resolve(process.env.DATA_FILE ?? "data/safi-sales.json"),
    allowTestClock: process.env.ALLOW_TEST_CLOCK === "true",
  };
}

