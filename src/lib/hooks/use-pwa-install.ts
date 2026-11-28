import { useCallback, useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "pettipos_pwa_later_at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let globalPrompt: BeforeInstallPromptEvent | null = null;
let globalInstalled = false;
let listenersBound = false;
const subscribers = new Set<() => void>();

function notify() {
  for (const fn of subscribers) fn();
}

export function initPwaInstallListener() {
  if (typeof window === "undefined" || listenersBound) return;
  listenersBound = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    globalPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    globalInstalled = true;
    globalPrompt = null;
    notify();
  });
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return true;
  const nav = window.navigator as { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true || nav.standalone === true
  );
}

function isDismissedRecently(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    return Number.isFinite(at) && Date.now() - at < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [installing, setInstalling] = useState(false);
  const [dismissed, setDismissed] = useState(() => isDismissedRecently());
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    initPwaInstallListener();
    setStandalone(isStandaloneMode());
    setDismissed(isDismissedRecently());
    const sub = () => setTick((t) => t + 1);
    subscribers.add(sub);
    return () => {
      subscribers.delete(sub);
    };
  }, []);

  const dismissLater = useCallback(() => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }, []);

  const triggerInstall = useCallback(async (): Promise<
    "accepted" | "dismissed" | "unavailable"
  > => {
    if (!globalPrompt) return "unavailable";
    setInstalling(true);
    try {
      await globalPrompt.prompt();
      const choice = await globalPrompt.userChoice;
      if (choice.outcome === "accepted") {
        globalInstalled = true;
        globalPrompt = null;
        notify();
      }
      return choice.outcome;
    } finally {
      setInstalling(false);
    }
  }, []);

  return {
    hasNativePrompt: !!globalPrompt,
    installed: globalInstalled || standalone,
    canShowBanner: !globalInstalled && !standalone && !dismissed,
    installing,
    triggerInstall,
    dismissLater,
  };
}
