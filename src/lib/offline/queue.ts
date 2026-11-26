import { AppError, errorCode, isAppError, type ErrorCode } from "@/lib/errors";
import type { Sale } from "@/lib/domain/types";
import type { CheckoutInput } from "@/lib/services";
import type { KV } from "./kv";

// Offline sales queue. A sale that could not reach the server is stored locally with its
// unique local transaction id. Sync submits it with that same id, and the database refuses
// to create a second sale for it — so retries never duplicate. A sale is only removed from
// the queue after the server confirms it.

export type PendingSale = {
  id: string; // = localTransactionId
  userId: string;
  createdAt: string;
  payload: CheckoutInput;
  preview: Sale;
  status: "pending" | "conflict";
  attempts: number;
  lastError?: { code: ErrorCode; message: string } | undefined;
};

const key = (userId: string, id = "") => `pending:${userId}:${id}`;

export async function listPending(kv: KV, userId: string): Promise<PendingSale[]> {
  const rows = await kv.entries<PendingSale>(key(userId));
  return rows.map(([, v]) => v).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export const putPending = (kv: KV, p: PendingSale) => kv.set(key(p.userId, p.id), p);
export const removePending = (kv: KV, p: Pick<PendingSale, "userId" | "id">) =>
  kv.del(key(p.userId, p.id));

/** Transport problems and expired sessions are retried later; anything else needs a person. */
export function classify(e: unknown): "retry" | "conflict" {
  const c = errorCode(e);
  if (
    !isAppError(e) ||
    c === "NETWORK" ||
    c === "SERVER_ERROR" ||
    c === "UNAUTHENTICATED" ||
    c === "RATE_LIMITED" ||
    c === "CONFIG_MISSING"
  )
    return "retry";
  return "conflict";
}

export type SyncResult = {
  synced: Sale[];
  conflicts: PendingSale[];
  stoppedBy?: AppError | undefined;
};

/** Submits pending sales oldest-first. Stops at the first transport failure (still offline). */
export async function syncPending(
  kv: KV,
  userId: string,
  submit: (payload: CheckoutInput) => Promise<Sale>,
  opts: { only?: string; force?: boolean } = {},
): Promise<SyncResult> {
  const result: SyncResult = { synced: [], conflicts: [] };
  for (const p of await listPending(kv, userId)) {
    if (opts.only ? p.id !== opts.only : p.status === "conflict") continue;
    const payload: CheckoutInput = opts.force ? { ...p.payload, force: true } : p.payload;
    try {
      const sale = await submit(payload);
      await removePending(kv, p);
      result.synced.push(sale);
    } catch (e) {
      const err = isAppError(e) ? e : new AppError("SERVER_ERROR");
      const next: PendingSale = {
        ...p,
        attempts: p.attempts + 1,
        lastError: { code: err.code, message: err.message },
      };
      if (classify(err) === "retry") {
        await putPending(kv, next);
        result.stoppedBy = err;
        break;
      }
      next.status = "conflict";
      await putPending(kv, next);
      result.conflicts.push(next);
    }
  }
  return result;
}
