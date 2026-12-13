import { ArrowRight, ListFilter } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SectionHeader } from "@/components/section-header";
import { ListGroup } from "@/components/ui/list-group";
import { SearchField } from "@/components/ui/search-field";
import { ToggleButton } from "@/components/ui/toggle-button";
import { useLocale } from "@/hooks/use-locale";
import { t } from "@/lib/i18n";
import { conversationName } from "@/lib/pane-name";
import { activityAt } from "@/lib/pane-order";
import { triage } from "@/lib/triage";
import type { AgentView } from "@/lib/types";

interface AgentInboxProps {
  headingId: string;
  pinned: AgentView[];
  panes: AgentView[];
  needsYouOnly: boolean;
  onNeedsYouOnlyChange?: (on: boolean) => void;
  onOpen: (pane: AgentView) => void;
  renderRow: (pane: AgentView) => ReactNode;
  onShowSpaces?: () => void;
  hidden: boolean;
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// Work only on visible metadata. No captures or network requests on a keystroke.
function matches(pane: AgentView, words: string[]) {
  if (words.length === 0) return true;
  const text = fold([
    conversationName(pane), pane.agent, pane.workspaceLabel, pane.workspaceId, pane.tabLabel,
    pane.session, pane.host, pane.cwd, pane.paneId,
  ].join(" "));
  return words.every((word) => text.includes(word));
}

export function AgentInbox({
  headingId, pinned, panes, needsYouOnly, onNeedsYouOnlyChange, onOpen, renderRow, hidden, onShowSpaces,
}: AgentInboxProps) {
  useLocale();
  const [query, setQuery] = useState("");
  const words = fold(query).split(/\s+/u).filter(Boolean);
  const pins = pinned.filter((p) => matches(p, words));
  const agents: AgentView[] = [];
  const shells: AgentView[] = [];
  for (const pane of panes) {
    if (matches(pane, words)) (pane.kind === "shell" ? shells : agents).push(pane);
  }
  const total = pins.length + agents.length + shells.length;
  function openMatch() {
    const match = pins[0] ?? agents[0] ?? shells[0];
    if (words.length && total === 1 && match) onOpen(match);
  }

  function section(key: string, label: string, rows: AgentView[]) {
    if (!rows.length) return null;
    return (
      <section key={key} aria-label={label} className="flex flex-col gap-2">
        <SectionHeader label={label} count={rows.length} tone="strong" className="px-1.5" />
        <ListGroup className="rounded-xl border-transparent bg-card">
          {rows.map(renderRow)}
        </ListGroup>
      </section>
    );
  }

  return (
    <div data-slot="agent-inbox" className="flex flex-col gap-5 px-4 pt-2 pb-6">
      <div className="flex flex-col gap-2">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <h1 id={headingId} tabIndex={-1} className="text-[28px] leading-tight font-bold tracking-tight">
            {t("home.inbox.title")}
          </h1>
          {onNeedsYouOnlyChange && (
            <ToggleButton
              pressed={needsYouOnly}
              onPressedChange={onNeedsYouOnlyChange}
              label={t("home.needsYouOnly")}
              icon={<ListFilter className="size-4" />}
              text={t("home.inbox.pending")}
              className="gap-1.5 rounded-full px-2.5 text-[13px] font-semibold"
            />
          )}
        </div>
        <SearchField
          label={t("home.inbox.find")}
          clearLabel={t("changes.filter.clearText")}
          value={query}
          onChange={setQuery}
          onSubmit={openMatch}
          className="rounded-xl"
        />
      </div>
      {section("pinned", t("home.pinned.title"), pins)}
      {triage(agents).map(({ key, label, agents: rows }) => {
        if (key === "recent") rows.sort((a, b) => activityAt(b) - activityAt(a));
        return section(key, key === "recent" ? t("home.inbox.recent") : label, rows);
      })}
      {section("shell", t("home.sidebar.shells"), shells)}
      {total === 0 && (
        <div role="status" className="flex flex-col items-center gap-2 px-3 py-8 text-center text-sm text-muted-foreground">
          {words.length ? t("home.inbox.noMatch") : hidden ? t("home.workspaceFilter.showHidden") : t("home.allClear")}
          {hidden && onShowSpaces && (
            <button type="button" className="flex min-h-11 items-center gap-2 px-3 font-semibold text-primary" onClick={onShowSpaces}>
              {t("home.tabs.dashboard")} <ArrowRight className="size-4" aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
