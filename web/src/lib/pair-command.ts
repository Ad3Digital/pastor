/** A side-by-side preview uses a dedicated command and pairing store.
 * The build flag only selects a fixed label. Never accept a command from the network. */
export function pairCommand(fromCheckout = false): string {
  if (import.meta.env.VITE_PASTOR_NEXT_COMMAND === "1") return "pastor-next pair";
  return fromCheckout ? "bin/pastor pair" : "pastor pair";
}
