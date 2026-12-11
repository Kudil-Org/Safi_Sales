// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { readdir, readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const skipped = new Set([".git", ".worktrees", ".npm-cache", "node_modules", "dist", "coverage", "data", ".env"]);
const extensions = new Set([".ts", ".tsx", ".js", ".json", ".yaml", ".yml", ".sql", ".md", ".css", ".html", ".txt"]);
const patterns = [
  /\bsk_(?:live|test)_[A-Za-z0-9]{12,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{24,}\b/g,
];
export async function scanProjectSecrets(root = resolve(".")): Promise<string[]> {
const hits: string[] = [];
async function visit(directory: string) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && skipped.has(entry.name)) continue;
    const filename = join(directory, entry.name);
    if (entry.isDirectory()) await visit(filename);
    else if (extensions.has(extname(entry.name).toLowerCase()) && !/^\.env(?:\.|$)/.test(entry.name)) {
      const text = await readFile(filename, "utf8");
      for (const pattern of patterns) { pattern.lastIndex = 0; if (pattern.test(text)) hits.push(`${filename}: secret-shaped value matched ${pattern}`); }
    }
  }
}

await visit(root);
return hits;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const hits = await scanProjectSecrets();
  if (hits.length) {
    process.stderr.write(`${hits.join("\n")}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write("No known secret patterns found in project text files.\n");
  }
}

