// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.
// Import this file as a Windmill TypeScript script and schedule it at the chosen cadence.

interface WindmillInputs {
  serviceUrl: string;
  runToken: string;
}

export async function main({ serviceUrl, runToken }: WindmillInputs) {
  if (!serviceUrl || !runToken) throw new Error("serviceUrl and runToken are required.");
  const endpoint = new URL("/api/jobs/run-follow-ups", serviceUrl);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", "x-windmill-token": runToken },
    body: "{}",
  });
  const result = await response.json().catch(() => null) as { sent?: number; closed?: number; title?: string } | null;
  if (!response.ok) throw new Error(result?.title ?? `Safi Sales returned ${response.status}.`);
  return result;
}

