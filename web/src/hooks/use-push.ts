import { useCallback, useEffect, useRef, useState } from "react";

import {
  disablePush,
  enablePush,
  getPushState,
  isPushDisabledByUser,
  pushSupported,
  type EnableResult,
  type PushState,
} from "@/lib/push";

// Repair a previously granted subscription once after onboarding. Only a deliberate
// tap in the tour or settings may bring up the browser permission sheet.
export function usePushSetup(paused: boolean) {
  const attempted = useRef(false);
  useEffect(() => {
    if (paused || attempted.current) return;
    if (isPushDisabledByUser() || !pushSupported() || Notification.permission !== "granted") return;
    attempted.current = true;
    let cancelled = false;
    void (async () => {
      try {
        await enablePush();
      } catch (e) {
        if (!cancelled) console.warn("[push] setup skipped:", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [paused]);
}

// Settings-page controller: the current push state plus an enable/disable action that refreshes it.
export function usePushControl() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  const probe = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++probe.current;
    const latest = await getPushState();
    if (probe.current === id) setState(latest);
  }, []);

  useEffect(() => {
    void refresh();
    // The user may have switched to system settings to unblock this site.
    function onVisible() {
      if (document.visibilityState === "visible") void refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const setEnabled = useCallback(
    async (enabled: boolean): Promise<EnableResult> => {
      setBusy(true);
      try {
        if (enabled) {
          return await enablePush();
        }
        await disablePush();
        return { ok: true };
      } finally {
        try {
          await refresh();
        } finally {
          setBusy(false);
        }
      }
    },
    [refresh],
  );

  return { state, busy, setEnabled };
}
