import { useState } from "react";
import { Check, ChevronDown, Copy, MonitorDown, Share } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapse } from "@/components/ui/collapse";
import { HandoffActions, PasteAccess } from "@/components/browser-handoff";
import { useLocale } from "@/hooks/use-locale";
import { basePath } from "@/lib/base-path";
import { copyText } from "@/lib/clipboard";
import { t } from "@/lib/i18n";
import { probeAndroidInstall, probeInstalledApple, probeShareSheetInstall, promptInstall, useInstallState } from "@/lib/install";
import { usePairing } from "@/lib/pairing";

// Copy only the public entry point for this installation. A conversation URL can carry
// a pane, a server, a pairing fragment or other state that should stay in this browser.
function SafariLink() {
  const [result, setResult] = useState<"idle" | "copied" | "manual">("idle");
  const link = window.location.origin + basePath();
  async function copy() {
    try {
      await copyText(link);
      setResult("copied");
    } catch {
      setResult("manual");
    }
  }
  return result === "manual" ? (
    <div role="status" className="mt-2">
      <p>{t("copyable.failed")}</p>
      <code className="block select-all rounded-md bg-background p-2 text-sm wrap-anywhere">{link}</code>
    </div>
  ) : (
    <Button
      type="button"
      variant="outline"
      className="mt-2 h-auto min-h-11 w-full whitespace-normal px-2 text-primary"
      onClick={() => void copy()}
    >
      {result === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">
        {result === "copied" ? t("status.detail.copied") : t("settings.install.copySafari")}
      </span>
    </Button>
  );
}

function InstallGuide({ apple, expanded }: { apple: boolean; expanded: boolean }) {
  const Icon = apple ? Share : MonitorDown;
  const { token, refused } = usePairing();
  const connected = !!token && !refused;
  return (
    <details className="group w-full rounded-xl border bg-card text-left text-card-foreground" open={expanded}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 font-medium [&::-webkit-details-marker]:hidden">
        <Icon aria-hidden className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">{t("settings.install.title")}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 group-open:rotate-180" />
      </summary>
      {apple ? (
        <ol className="list-decimal space-y-3 pb-4 pl-8 pr-3 text-sm leading-relaxed marker:font-semibold marker:text-primary">
          <li>
            {connected ? (
              <><p>{t("handoff.hint")}</p><HandoffActions /></>
            ) : (
              <><p>{t("settings.install.iosHint")}</p><SafariLink /></>
            )}
          </li>
          <li>{t("settings.install.iosShare")}</li>
          <li>{t("settings.install.iosConfirm")}</li>
          <li>{t("settings.install.iosOpen")}</li>
        </ol>
      ) : (
        <div className="space-y-2 px-3 pb-4 text-sm leading-relaxed">
          <p>{t("settings.install.normalTab")}</p>
          <p>{t("settings.install.androidBrave")}</p>
          <p>{t("settings.install.androidChrome")}</p>
        </div>
      )}
    </details>
  );
}

// Settings can offer the native prompt on desktop too. Pairing and alerts show only
// phone-specific guidance, expanded where iOS actually requires installation for push.
export function InstallControl({
  shareSheet = probeShareSheetInstall(),
  placement = "settings",
}: {
  shareSheet?: boolean;
  placement?: "settings" | "pair" | "alerts";
}) {
  useLocale();
  const state = useInstallState();
  if (placement === "pair" && probeInstalledApple()) return <PasteAccess />;
  const mobile = shareSheet || probeAndroidInstall();
  if (state === "installed" || (!mobile && placement !== "settings")) return null;
  const offered = state === "offered";

  return (
    <>
      <Collapse open={offered}>
        {offered ? (
          <Card className="gap-0 py-0">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 text-left">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <MonitorDown aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0 wrap-anywhere">
                  <div className="font-medium">{t("settings.install.title")}</div>
                  {placement === "settings" && (
                    <p className="text-sm text-muted-foreground">{t("settings.install.description")}</p>
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0 px-4"
                onClick={() => void promptInstall()}
              >
                {t("settings.install.button")}
              </Button>
            </div>
          </Card>
        ) : null}
      </Collapse>
      {mobile && !offered && (
        <InstallGuide apple={shareSheet} expanded={placement === "alerts" && shareSheet} />
      )}
    </>
  );
}
