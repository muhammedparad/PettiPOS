import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { checkoutService, getServiceEntitlements, type CheckoutInput } from "@/lib/services";
import type { Sale } from "@/lib/domain/types";
import { getKV } from "@/lib/offline/kv";
import {
  listPending,
  putPending,
  removePending,
  syncPending,
  type PendingSale,
} from "@/lib/offline/queue";
import { invalidateAfterSale, useSession } from "@/lib/hooks/queries";

// Online/offline status and the pending-sales queue. Sales recorded without a connection
// are stored on this device (IndexedDB) and synced, oldest first, once the server can be
// reached. They are only removed after the server confirms them.

type Ctx = {
  online: boolean;
  pending: PendingSale[];
  syncing: boolean;
  enqueue: (payload: CheckoutInput, preview: Sale) => Promise<void>;
  syncNow: () => Promise<void>;
  resolve: (id: string, mode: "retry" | "force") => Promise<Sale | undefined>;
  discard: (id: string) => Promise<void>;
};

const OfflineCtx = createContext<Ctx | null>(null);

export function OfflineProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const userId = user?.id;
  const qc = useQueryClient();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<PendingSale[]>([]);
  const [syncing, setSyncing] = useState(false);
  const busy = useRef(false);

  const reload = useCallback(async () => {
    if (!userId) return setPending([]);
    try {
      setPending(await listPending(getKV(), userId));
    } catch {
      setPending([]);
    }
  }, [userId]);

  const run = useCallback(
    async (opts: { only?: string; force?: boolean } = {}) => {
      if (!userId || busy.current || getServiceEntitlements().storageMode === "local")
        return undefined;
      busy.current = true;
      setSyncing(true);
      try {
        const r = await syncPending(getKV(), userId, (p) => checkoutService.checkout(p), opts);
        if (r.synced.length) {
          await invalidateAfterSale(qc);
          toast.success(
            r.synced.length === 1
              ? `Offline sale synced as #${r.synced[0]!.number}`
              : `${r.synced.length} offline sales synced`,
          );
        }
        if (r.conflicts.length)
          toast.error(
            `${r.conflicts.length} offline sale${r.conflicts.length > 1 ? "s need" : " needs"} attention in More → Offline sales`,
          );
        return r;
      } finally {
        busy.current = false;
        setSyncing(false);
        await reload();
      }
    },
    [userId, qc, reload],
  );

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      void run();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [run]);

  useEffect(() => {
    void reload().then(() => run());
  }, [reload, run]);

  const waiting = pending.filter((p) => p.status === "pending").length;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void run(), 30_000);
    return () => clearInterval(t);
  }, [waiting, run]);

  const value = useMemo<Ctx>(
    () => ({
      online,
      pending,
      syncing,
      enqueue: async (payload, preview) => {
        if (!userId) throw new Error("Not signed in");
        await putPending(getKV(), {
          id: payload.localTransactionId,
          userId,
          createdAt: new Date().toISOString(),
          payload,
          preview,
          status: "pending",
          attempts: 0,
        });
        await reload();
      },
      syncNow: async () => void (await run()),
      resolve: async (id, mode) => {
        const r = await run({ only: id, force: mode === "force" });
        return r?.synced[0];
      },
      discard: async (id) => {
        if (!userId) return;
        await removePending(getKV(), { userId, id });
        await reload();
      },
    }),
    [online, pending, syncing, userId, run, reload],
  );

  return <OfflineCtx.Provider value={value}>{children}</OfflineCtx.Provider>;
}

export function useOffline() {
  const c = useContext(OfflineCtx);
  if (!c) throw new Error("useOffline outside OfflineProvider");
  return c;
}
