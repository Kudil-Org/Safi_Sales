// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";

const source = resolve("windmill/safi-sales-followups.ts");
const destination = resolve("handover/windmill/safi-sales-followups.ts");
await mkdir(resolve("handover/windmill"), { recursive: true });
await copyFile(source, destination);
process.stdout.write(`Exported Windmill script to ${destination}\n`);

