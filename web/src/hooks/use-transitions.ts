import { useEffect, useRef } from "react";

import type { AgentStatus } from "@/lib/types";
import type { HomeData } from "@/lib/loaders";
import { findPane, paneRowKey, scopeHostKey } from "@/lib/hosts";
import { t } from "@/lib/i18n";
import { setStatus } from "@/lib/status";

// In-app lifecycle notifications. We diff each snapshot against the previous one and surface a
// header status line when an agent crosses into a state that wants attention.
//
// Nothing the operator did produced these — they are a poll noticing that a machine somewhere
// finished a job, and they are the case the Pastor mark's orbit round earns its keep on: the eye is
// not on the header, so something has to fetch it. A whole herd finishing at once arrives as a burst
// of these, and the mark turns ONCE for the burst (components/pastor-home.tsx drops a status that
// lands mid-round), which is the right reading — the world moved, not five times. Background/OS
// notifications are handled separately by the server via Web Push; this is the foreground equivalent.
//
// The first snapshot never fires (prev is null), so opening the app doesn't spam the status line
// for agents that were already blocked — matching the server's transition semantics.
export function useAgentTransitions(
  { agents, scope, servers, sessions }: Pick<HomeData, "agents" | "scope" | "servers" | "sessions">,
  openPaneId: string | null,
) {
  const prev = useRef<Map<string, AgentStatus> | null>(null);

  useEffect(() => {
    const open = openPaneId === null ? undefined : findPane(agents, openPaneId, scope, servers, sessions);
    const addressed = scopeHostKey(scope, servers);
    const now = new Map<string, AgentStatus>();
    for (const a of agents) {
      // A narrow snapshot leaves the addressed session implicit. Switching
      // sessions must never count as a change to the previous agent.
      const host = a.host ?? addressed;
      const session = a.session ?? (host === addressed ? scope.session : undefined);
      const key = paneRowKey({ paneId: a.paneId, host, session });
      const was = prev.current?.get(key);
      now.set(key, a.status);
      if (!was || was === a.status || a === open) continue;
      if (a.status === "blocked") {
        setStatus(`${t("pushTitle.agent.blocked", { agent: a.agent })} · ${a.workspaceLabel}`, "warn");
      } else if (a.status === "done" || (was === "working" && a.status === "idle")) {
        // Match the bridge's completion rule for adapters without a done state.
        setStatus(`${t("pushTitle.agent.done", { agent: a.agent })} · ${a.workspaceLabel}`, "success");
      }
    }
    prev.current = now;
  }, [agents, openPaneId, scope, servers, sessions]);
}
