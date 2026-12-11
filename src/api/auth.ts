// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { SalesError, type Guid } from "../domain/types.js";

export interface UserContext { ownerGuid: Guid; token: string }
export interface AuthOptions { mode: "local" | "supabase"; supabase?: SupabaseClient }

const localToken = z.string().regex(/^local:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const users = new WeakMap<FastifyRequest, UserContext>();

export function userContext(request: FastifyRequest): UserContext {
  const context = users.get(request);
  if (!context) throw new SalesError("not-signed-in", "Sign in is required.", 401);
  return context;
}

export function requireUser(options: AuthOptions) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const authorization = request.headers.authorization;
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) throw new SalesError("not-signed-in", "Sign in is required.", 401);
    if (options.mode === "local") {
      const parsed = localToken.safeParse(token);
      if (!parsed.success) throw new SalesError("not-signed-in", "The local sign-in token is invalid.", 401);
      users.set(request, { ownerGuid: token.slice(6), token });
      return;
    }
    if (!options.supabase) throw new SalesError("not-signed-in", "Sign-in validation is unavailable.", 401);
    const { data, error } = await options.supabase.auth.getUser(token);
    if (error || !data.user?.id) throw new SalesError("not-signed-in", "The sign-in token is invalid or expired.", 401);
    users.set(request, { ownerGuid: data.user.id, token });
  };
}

