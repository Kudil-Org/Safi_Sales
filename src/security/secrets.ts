// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { SalesError } from "../domain/types.js";

const sensitiveKey = /(?:password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|private[_-]?key|authorization)/i;
const secretValue = /(?:\bsk_(?:live|test)_[A-Za-z0-9]{12,}\b|\bsk-[A-Za-z0-9_-]{20,}\b|\bAKIA[0-9A-Z]{16}\b|\bBearer\s+[A-Za-z0-9._~+/-]{16,})/;

export function containsSecret(value: unknown, key = ""): boolean {
  if (sensitiveKey.test(key)) return true;
  if (typeof value === "string") return secretValue.test(value);
  if (Array.isArray(value)) return value.some((entry) => containsSecret(entry));
  if (value && typeof value === "object") return Object.entries(value).some(([childKey, child]) => containsSecret(child, childKey));
  return false;
}

export function refuseSecrets(value: unknown): void {
  if (containsSecret(value)) throw new SalesError("secret-found", "A secret-shaped value is not allowed.", 400);
}

