import { promises as fs } from "node:fs";
import path from "node:path";
import { id, now } from "../ids";
import type { AuditEntry, Ledger } from "./types";

const EMPTY: Ledger = { version: 1, agents: [], events: [], approvals: [], spts: [], escrows: [], audit: [] };

function ledgerPath(): string {
  return process.env.LEDGER_PATH ?? path.join(process.cwd(), ".data", "ledger.json");
}

let cache: Ledger | null = null;
let isFileSystemAvailable = true;

/** In-memory fallback for serverless environments (Vercel) where filesystem is read-only. */
let memoryLedger: Ledger = structuredClone(EMPTY);

async function load(): Promise<Ledger> {
  if (cache) return cache;

  if (isFileSystemAvailable) {
    try {
      const raw = await fs.readFile(ledgerPath(), "utf8");
      const parsed = JSON.parse(raw) as Ledger;
      cache = { ...EMPTY, ...parsed };
      return cache;
    } catch {
      // Filesystem not available or file doesn't exist - fall back to memory
      isFileSystemAvailable = false;
      cache = structuredClone(EMPTY);
      return cache;
    }
  }

  return structuredClone(memoryLedger);
}

let writeChain: Promise<void> = Promise.resolve();

async function persist(ledger: Ledger): Promise<void> {
  if (isFileSystemAvailable) {
    try {
      const file = ledgerPath();
      await fs.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(ledger, null, 2), "utf8");
      await fs.rename(tmp, file);
      return;
    } catch {
      isFileSystemAvailable = false;
    }
  }

  // In-memory fallback
  memoryLedger = structuredClone(ledger);
}

export async function readLedger(): Promise<Ledger> {
  return structuredClone(await load());
}

export async function mutate(mutator: (ledger: Ledger) => void): Promise<Ledger> {
  const current = await load();
  mutator(current);
  const snapshot = structuredClone(current);
  writeChain = writeChain.then(() => persist(snapshot));
  await writeChain;
  return structuredClone(current);
}

export function audit(ledger: Ledger, actor: string, action: string, subject: string, detail: Record<string, unknown>): void {
  const entry: AuditEntry = { id: id("aud"), at: now(), actor, action, subject, detail };
  ledger.audit.unshift(entry);
  ledger.audit = ledger.audit.slice(0, 2000);
}

export async function resetLedger(): Promise<void> {
  cache = structuredClone(EMPTY);
  memoryLedger = structuredClone(EMPTY);
  await persist(cache);
}
