import { Activity } from "lucide-react";
import { useState } from "react";

import { AgentIcon } from "@/components/agent-icon";
import { BottomSheet } from "@/components/ui/sheet";
import { useLocale } from "@/hooks/use-locale";
import { dateTime, timeAgoShort } from "@/lib/format";
import { t } from "@/lib/i18n";
import { conversationName } from "@/lib/pane-name";
import type { AgentUsage, AgentView, Allowance } from "@/lib/types";
import { cn } from "@/lib/utils";

type Rate = AgentUsage["rate"];

const numbers = new Map<string, Intl.NumberFormat>();
function number(value: number, locale: string) {
  let formatter = numbers.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    numbers.set(locale, formatter);
  }
  return formatter.format(value);
}

function valid(rate: Rate): rate is NonNullable<Rate> {
  return !!rate && Number.isFinite(rate.tps) && rate.tps > 0 && Number.isFinite(rate.at);
}

function speed(rate: Rate, locale: string) {
  if (!valid(rate)) return "— tok/s";
  return (rate.basis === "reported" ? "" : "≈") + number(rate.tps, locale) + " tok/s";
}

function cap(limit: Allowance | undefined, now: number, hours: number) {
  if (!limit || !Number.isFinite(limit.remaining) || !Number.isFinite(limit.observedAt) ||
      limit.remaining < 0 || limit.remaining > 100 || limit.observedAt > now + 60_000) return undefined;
  const expiry = limit.resetsAt ?? limit.observedAt + hours * 3600_000;
  if (!Number.isFinite(expiry) || expiry <= now || expiry > 8.64e15) return undefined;
  return now - limit.observedAt > 15 * 60_000 ? { ...limit, stale: true } : limit;
}

// One whole reading. Never combine the weekly number of one account with another's five hours,
// or add up concurrent generators and show the sum as one agent's speed.
export function overviewAgent(agents: readonly AgentView[], now: number): AgentView | undefined {
  let pick: AgentView | undefined;
  let bestRank = -1;
  let latest = 0;
  for (const pane of agents) {
    if (pane.kind === "shell" || pane.agent === "shell") continue;
    const usage = pane.usage;
    const at = Math.max(cap(usage?.week, now, 168)?.observedAt ?? 0, cap(usage?.fiveHour, now, 5)?.observedAt ?? 0);
    const rank = at === 0 ? 0 : pane.agent === "codex" ? 2 : 1;
    const when = at || (valid(usage?.rate) ? usage.rate.at : 0);
    if (rank > bestRank || (rank === bestRank && when > latest)) {
      bestRank = rank;
      latest = when;
      pick = pane;
    }
  }
  return pick;
}

export function AgentSpeed({ pane, showEmpty = false }: { pane: AgentView; showEmpty?: boolean }) {
  const { locale } = useLocale();
  if (pane.kind === "shell" || pane.agent === "shell" || (!showEmpty && !valid(pane.usage?.rate))) return null;
  return (
    <span data-slot="agent-speed" className="ml-auto shrink-0 whitespace-nowrap text-[11px]/4 tabular-nums text-muted-foreground">
      {speed(pane.usage?.rate, locale)}
    </span>
  );
}

function Meter({ label, limit, locale }: { label: string; limit?: Allowance; locale: string }) {
  const low = limit && limit.remaining <= 10;
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className="flex min-w-0 items-baseline justify-between gap-1">
        <span className="truncate text-muted-foreground">{label}</span>
        <span className={cn("shrink-0 font-semibold", low && "text-status-blocked")}>
          {limit ? (limit.stale ? "~" : "") + number(limit.remaining, locale) + "%" : "—"}
        </span>
      </span>
      <span className="h-1 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
        {limit && <span className={cn("block h-full rounded-full", low ? "bg-status-blocked" : "bg-primary", limit.stale && "opacity-60")} style={{ width: String(limit.remaining) + "%" }} />}
      </span>
    </span>
  );
}

function LimitDetail({ label, limit, locale }: { label: string; limit?: Allowance; locale: string }) {
  return (
    <div className="space-y-1.5 py-3">
      <div className="flex items-baseline justify-between gap-3 font-medium">
        <span>{label}</span>
        <span className="tabular-nums">{limit ? number(limit.remaining, locale) + "%" : "—"}</span>
      </div>
      {limit ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          {limit.resetsAt !== undefined && <p>{t("usage.resets", { time: dateTime(limit.resetsAt) })}</p>}
          <p>{limit.stale && t("usage.stale") + " · "}{t("cache.sheet.lastRead", { age: timeAgoShort(limit.observedAt) })}</p>
        </div>
      ) : <p className="text-xs text-muted-foreground">{t("usage.unknown")}</p>}
    </div>
  );
}

export function UsageBar({ pane, overview, offline }: { pane?: AgentView; overview?: boolean; offline?: boolean }) {
  const [open, setOpen] = useState(false);
  const { locale } = useLocale();
  const now = Date.now();
  const five = cap(pane?.usage?.fiveHour, now, 5);
  const week = cap(pane?.usage?.week, now, 168);
  const rate = pane?.usage?.rate;
  const name = pane && conversationName(pane);
  return (
    <>
      <button
        type="button"
        data-slot="usage-bar"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={cn("flex min-h-11 w-full shrink-0 items-center gap-2.5 border-b border-rule bg-chrome px-3 py-1.5 text-xs tabular-nums hover:bg-muted active:bg-muted sm:gap-4 sm:px-4", offline && "opacity-65")}
      >
        <span className="sr-only">{t("usage.remaining")}{overview && name ? " · " + name : ""}</span>
        {overview && pane && <span aria-hidden><AgentIcon agent={pane.agent} className="size-4" /></span>}
        <span className="grid min-w-0 flex-1 grid-cols-2 gap-3 sm:gap-5">
          <Meter label={t("usage.five")} limit={five} locale={locale} />
          <Meter label={t("usage.week")} limit={week} locale={locale} />
        </span>
        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap border-l border-rule pl-2.5 font-medium text-primary sm:pl-4">
          <Activity className="hidden size-3.5 min-[375px]:block" aria-hidden />
          {speed(rate, locale)}
        </span>
      </button>
      {open && (
        <BottomSheet open onClose={() => setOpen(false)} title={t("usage.remaining")}>
          <div className="divide-y divide-rule text-sm">
            {pane && <div className="flex items-start gap-2 pb-3 font-medium"><AgentIcon agent={pane.agent} className="size-5" /><span className="min-w-0 break-words">{name}</span></div>}
            <LimitDetail label={t("usage.five")} limit={five} locale={locale} />
            <LimitDetail label={t("usage.week")} limit={week} locale={locale} />
            <div className="space-y-1.5 py-3">
              <div className="flex justify-between gap-2 font-medium">
                <span>{t("usage.speed")}</span><span className="shrink-0 tabular-nums">{speed(rate, locale)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {!valid(rate) ? t("usage.unknown") : rate.basis === "estimated" ? t("usage.estimated") : rate.basis === "interval" ? t("usage.interval") : t("usage.reported")}
              </p>
              {valid(rate) && <p className="text-xs text-muted-foreground">{t("cache.sheet.lastRead", { age: timeAgoShort(rate.at) })}</p>}
            </div>
          </div>
        </BottomSheet>
      )}
    </>
  );
}
