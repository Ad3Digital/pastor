import { useState, type ReactNode } from "react";
import { Bell, BellRing, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { usePushControl } from "@/hooks/use-push";
import { useLocale } from "@/hooks/use-locale";
import { t } from "@/lib/i18n";
import { probeShareSheetInstall } from "@/lib/install";
import { pastorCommand } from "@/lib/pair-command";
import { previewPush } from "@/lib/push";
import { availabilityNote, reasonText } from "@/lib/push-copy";
import { describeThrownError } from "@/lib/api-error-message";

// Probe once per page. Bridge-wide preferences stay visible while the probe runs
// and on unsupported devices, so loading never shifts them down the screen.
export function PushControl({ children }: { children?: ReactNode }) {
  useLocale();
  const { state, busy, setEnabled } = usePushControl();
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<"idle" | "sending" | "sent">("idle");
  const on = Boolean(state && !state.userDisabled && state.subscribed);
  const blocked = Boolean(state && state.availability !== "ready");
  const installFirst = probeShareSheetInstall();
  const sending = preview === "sending";
  const toggleDisabled = busy || sending || !state || installFirst ||
    (blocked && !on && state.availability !== "unavailable");

  async function toggle(next: boolean) {
    setError(null);
    setPreview("idle");
    try {
      const res = await setEnabled(next);
      if (next && !res.ok) setError(reasonText(res.reason));
    } catch (err) {
      setError(describeThrownError(err));
    }
  }

  async function testHere() {
    setError(null);
    setPreview("sending");
    try {
      await previewPush();
      setPreview("sent");
    } catch (err) {
      setPreview("idle");
      setError(describeThrownError(err));
    }
  }

  return (
    <>
      <Card className="gap-0 py-0">
        <div className="flex items-start gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            <Bell className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{t("settings.push.title")}</div>
            <p className="mt-1 text-sm text-muted-foreground">{t("settings.push.description")}</p>
          </div>
          <div className="flex h-9 w-11 shrink-0 items-center justify-center">
            {state ? (
              <Switch
                checked={on}
                disabled={toggleDisabled}
                onCheckedChange={toggle}
                aria-label={t("settings.push.title")}
              />
            ) : (
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            )}
          </div>
        </div>
        {installFirst ? (
          <p className="mx-4 mb-4 rounded-lg bg-primary/10 p-3 text-sm leading-relaxed">
            {t("settings.install.iosHint")}
          </p>
        ) : state && blocked && (
          <div className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
            <p>{availabilityNote(state.availability)}</p>
            {state.availability === "server-off" && (
              <code className="mt-2 block rounded-md bg-muted p-3 text-foreground">
                {pastorCommand()} push-keys<br />
                {pastorCommand()} restart
              </code>
            )}
          </div>
        )}
        {on && !blocked && !installFirst && (
          <div className="px-4 pb-4">
            <Button
              type="button"
              variant="secondary"
              className="h-11 w-full rounded-lg"
              disabled={busy || sending}
              onClick={testHere}
            >
              {sending ? <Loader2 className="animate-spin" aria-hidden /> : <BellRing aria-hidden />}
              {t("settings.push.test")}
            </Button>
            {preview === "sent" && (
              <p role="status" className="pt-2 text-sm text-muted-foreground">{t("settings.push.sent")}</p>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="border-t border-border px-4 py-3 text-sm text-status-blocked">
            {error}
          </p>
        )}
      </Card>
      {state?.availability !== "server-off" && children}
    </>
  );
}
