import { cn } from "@/lib/utils";

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  /** Name the switch from text already on screen, e.g. a column caption plus a row's name. */
  "aria-labelledby"?: string;
  /** Point at the sentence that says why a disabled switch is disabled. */
  "aria-describedby"?: string;
}

// Minimal accessible toggle (no Radix dependency): a button with role="switch". The thumb slides
// across a pill track; colors follow the theme tokens used elsewhere.
function Switch({ checked, onCheckedChange, disabled, id, ...rest }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      data-slot="switch"
      className={cn(
        // Extend the 24px track to a 44px target without moving the label.
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full before:absolute before:inset-x-0 before:-inset-y-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        // Keep the 2px inset and the same travel in both states.
        checked
          ? "border-2 border-transparent bg-primary"
          : "border-2 border-muted-foreground bg-muted",
      )}
      {...rest}
    >
      <span
        className={cn(
          "inline-block size-5 transform rounded-full shadow transition-transform motion-reduce:transition-none",
          checked ? "bg-primary-foreground" : "bg-muted-foreground",
          checked ? "translate-x-[1.25rem]" : "translate-x-0",
        )}
      />
    </button>
  );
}

export { Switch };
