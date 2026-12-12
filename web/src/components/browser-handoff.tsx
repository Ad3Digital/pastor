import { useEffect, useRef, useState } from "react";
import { Check, Copy, KeyRound, Loader2, X } from "lucide-react";
import { useRevalidator } from "react-router";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/hooks/use-locale";
import { issueHandoff } from "@/lib/api";
import {
  connectBrowser,
  dismissHandoffNotice,
  handoffNotice,
  newBrowserLink,
  ticketFromLink,
} from "@/lib/browser-handoff";
import { copyText } from "@/lib/clipboard";
import { t } from "@/lib/i18n";
import { usePairing } from "@/lib/pairing";

const actionClass = "h-auto min-h-11 w-full whitespace-normal px-2";

// Safari checks that the clipboard write *starts* during the tap. A promised Blob keeps that
// gesture even though the PC still has to issue the grant. Other engines can copy on a fresh tap.
function copyAccess(link: Promise<string>): Promise<void> {
  if (navigator.clipboard && "write" in navigator.clipboard && "ClipboardItem" in window) {
    const text = link.then((url) => new Blob([url], { type: "text/plain" }));
    // Some browsers refuse the write before inspecting the promised item.
    void text.catch(() => undefined);
    return navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
  }
  return link.then(copyText);
}

export function HandoffActions({ installOnly = false }: { installOnly?: boolean }) {
  const [phase, setPhase] = useState<"idle" | "copying" | "again" | "copied" | "preparing" | "ready" | "failed">("idle");
  const retry = useRef<{ link: string; until: number } | null>(null);
  const busy = phase === "copying" || phase === "preparing";
  useEffect(() => {
    if (phase !== "copied" && phase !== "again" && phase !== "ready") return;
    const until = retry.current?.until ?? Date.now() + (phase === "ready" ? 300_000 : 120_000);
    const timer = window.setTimeout(() => {
      retry.current = null;
      setPhase("idle");
    }, Math.max(0, until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [phase]);

  async function copy() {
    if (busy) return;
    setPhase("copying");
    const held = retry.current;
    const until = Date.now() + 120_000;
    const link = held && held.until > Date.now() ? null : newBrowserLink();
    try {
      if (link) await copyAccess(link);
      else if (held) await copyText(held.link);
      retry.current = null;
      setPhase("copied");
    } catch {
      // Never print a credential if clipboard permission was denied. Give the user one
      // synchronous copy attempt, then leave the ordinary pairing routes available.
      const value = link ? await link.catch(() => null) : null;
      retry.current = value ? { link: value, until } : null;
      setPhase(value ? "again" : "failed");
    }
  }

  async function prepare() {
    if (busy) return;
    setPhase("preparing");
    retry.current = null;
    try {
      await issueHandoff("install");
      setPhase("ready");
    } catch {
      setPhase("failed");
    }
  }

  return (
    <div className="mt-2 space-y-2">
      {!installOnly && (
        <Button type="button" className={actionClass} onClick={() => void copy()} disabled={busy}>
          {phase === "copying" ? <Loader2 className="animate-spin" aria-hidden /> :
            phase === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
          {phase === "again" ? t("status.detail.copy") :
            phase === "copied" ? t("handoff.another") : t("handoff.connect")}
        </Button>
      )}
      {phase === "copied" && <p role="status" className="font-medium text-primary">{t("handoff.copied")}</p>}
      {phase === "again" && <p role="status">{t("handoff.again")}</p>}
      {phase !== "copied" && phase !== "again" && phase !== "ready" && (
        <Button type="button" variant="outline" className={actionClass} onClick={() => void prepare()} disabled={busy}>
          {phase === "preparing" && <Loader2 className="animate-spin" aria-hidden />}
          {t("handoff.prepare")}
        </Button>
      )}
      {phase === "ready" && <p role="status" className="font-medium text-primary">{t("handoff.ready")}</p>}
      {phase === "failed" && <p role="alert" className="text-status-blocked">{t("handoff.failed")}</p>}
    </div>
  );
}

/** A short acknowledgement when Safari receives the link. There is no secret in this state. */
export function BrowserArrival() {
  useLocale();
  const [notice, setNotice] = useState(handoffNotice);
  const { refused, token } = usePairing();
  if (!notice) return null;
  return (
    <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border bg-card p-3 text-sm">
      <KeyRound className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1" role="status">
        {notice === "failed" || refused || !token ? <p>{t("handoff.expired")}</p> : (
          <>
            <p className="font-medium">{t("handoff.connected")}</p>
            {notice === "current" ? <HandoffActions installOnly /> : <p>{t("handoff.ready")}</p>}
            <p>{t("settings.install.iosShare")}</p>
          </>
        )}
      </div>
      <Button
        type="button" size="icon" variant="ghost" className="-my-2 -mr-2 size-11 shrink-0"
        aria-label={t("updateScreen.close")}
        onClick={() => { dismissHandoffNotice(); setNotice(null); }}
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}

// An icon installed before the cookie was issued has its own storage. Only read a link the
// person explicitly pastes in this field. Never inspect the phone's clipboard on launch.
export function PasteAccess() {
  const revalidator = useRevalidator();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function accept() {
    const field = input.current;
    if (!field || busy) return;
    const ticket = ticketFromLink(field.value);
    field.value = "";
    setBusy(true);
    setFailed(false);
    if (ticket && await connectBrowser(ticket).catch(() => false)) {
      // The address is already clean. Keep the document and refresh the agent list with its
      // new credential, as the ordinary pairing form does. A reload cancels WebKit's first reads.
      void revalidator.revalidate();
      return;
    }
    setBusy(false);
    setFailed(true);
  }
  return (
    <details className="peer/access w-full rounded-xl border text-left text-sm">
      <summary className="min-h-11 cursor-pointer p-3 font-medium text-primary">{t("handoff.paste")}</summary>
      <form className="space-y-2 px-3 pb-3" onSubmit={(event) => { event.preventDefault(); void accept(); }}>
        <p>{t("handoff.pasteHint")}</p>
        <input
          ref={input} type="text" inputMode="url" autoCapitalize="none" autoComplete="off"
          spellCheck={false} aria-label={t("handoff.paste")} required
          className="h-11 w-full min-w-0 rounded-lg border bg-background px-2 text-base"
        />
        <Button type="submit" className={actionClass} disabled={busy}>{t("tour.pair.button")}</Button>
        {failed && <p role="alert" className="text-status-blocked">{t("handoff.expired")}</p>}
      </form>
    </details>
  );
}
