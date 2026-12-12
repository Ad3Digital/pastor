/** The build flag selects a fixed label. Never accept a command from the network. */
export function pastorCommand(fromCheckout = false): string {
  if (import.meta.env.VITE_PASTOR_NEXT_COMMAND === "1") return "pastor-next";
  return fromCheckout ? "bin/pastor" : "pastor";
}

export function pairCommand(fromCheckout = false): string {
  return `${pastorCommand(fromCheckout)} pair`;
}
