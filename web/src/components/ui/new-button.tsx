import { Loader2, Plus } from "lucide-react";

interface NewButtonProps {
  label: string;
  onClick: () => void;
  busy?: boolean;
}

export function NewButton({ label, onClick, busy = false }: NewButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      aria-busy={busy}
      data-slot="new-button"
      className="flex h-11 w-full items-center justify-center gap-1 rounded-lg bg-primary px-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/95 active:bg-primary/90 disabled:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {busy ? <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden /> : <Plus className="size-5 shrink-0" aria-hidden />}
      <span className="truncate" aria-hidden>{label}</span>
    </button>
  );
}
