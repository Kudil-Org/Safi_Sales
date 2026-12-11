// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { CreationIntent, Guid, Lead, Pipeline, QueuedMessage } from "../domain/types.js";
import { InMemorySalesStore, type MemorySnapshot } from "./memory-store.js";

export class FileSalesStore extends InMemorySalesStore {
  private persistQueue: Promise<void> = Promise.resolve();

  private constructor(private readonly filename: string, snapshot?: MemorySnapshot) {
    super(snapshot);
  }

  static async open(filename: string): Promise<FileSalesStore> {
    let snapshot: MemorySnapshot | undefined;
    try {
      snapshot = JSON.parse(await readFile(filename, "utf8")) as MemorySnapshot;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return new FileSalesStore(filename, snapshot);
  }

  override async savePipeline(pipeline: Pipeline) { await super.savePipeline(pipeline); await this.persist(); }
  override async saveIdempotentPipeline(owner: Guid, key: Guid, pipelineGuid: Guid) { await super.saveIdempotentPipeline(owner, key, pipelineGuid); await this.persist(); }
  override async saveCreationIntent(owner: Guid, key: Guid, intent: CreationIntent) { await super.saveCreationIntent(owner, key, intent); await this.persist(); }
  override async deleteCreationIntent(owner: Guid, key: Guid) { await super.deleteCreationIntent(owner, key); await this.persist(); }
  override async saveLead(lead: Lead) { await super.saveLead(lead); await this.persist(); }
  override async saveMessage(message: QueuedMessage) { await super.saveMessage(message); await this.persist(); }

  private persist(): Promise<void> {
    this.persistQueue = this.persistQueue.then(async () => {
      await mkdir(dirname(this.filename), { recursive: true });
      const temporary = `${this.filename}.${process.pid}.tmp`;
      await writeFile(temporary, JSON.stringify(this.snapshot()), { encoding: "utf8", mode: 0o600 });
      await rename(temporary, this.filename);
    });
    return this.persistQueue;
  }
}

