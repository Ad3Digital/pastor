import { Search, X } from "lucide-react";
import { useRef } from "react";

import { cn } from "@/lib/utils";

interface SearchFieldProps {
  label: string;
  placeholder?: string;
  clearLabel: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  className?: string;
}

/** Local filtering with a 16px input and a clear button that keeps the keyboard open. */
export function SearchField({ label, placeholder, clearLabel, value, onChange, onSubmit, className }: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  function clear() {
    onChange("");
    input.current?.focus({ preventScroll: true });
  }
  return (
    <div
      data-slot="search-field"
      className={cn(
        "flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-transparent bg-muted pl-3.5 pr-1",
        "focus-within:border-ring focus-within:ring-1 focus-within:ring-ring",
        className,
      )}
    >
      <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
      <input
        ref={input}
        type="search"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        className="min-h-11 min-w-0 flex-1 appearance-none bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        aria-label={label}
        placeholder={placeholder ?? label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && value) {
            event.preventDefault();
            event.stopPropagation();
            clear();
          } else if (event.key === "Enter" && onSubmit) {
            event.preventDefault();
            onSubmit();
          }
        }}
      />
      {value !== "" && (
        <button
          type="button"
          aria-label={clearLabel}
          className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground active:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          onPointerDown={(event) => event.preventDefault()}
          onClick={clear}
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
