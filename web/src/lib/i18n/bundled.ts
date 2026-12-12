// Build-time alternative to bundled-pt.ts. Keep the other dictionary lazy.
export const DEFAULT_LOCALE = "en";
export { en as bundled } from "./messages/en";
export const alternate = { pt: async () => (await import("./messages/pt")).pt };
