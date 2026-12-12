// Portuguese-first deployments still honour English devices and saved choices.
export const DEFAULT_LOCALE = "pt";
export { pt as bundled } from "./messages/pt";
export const alternate = { en: async () => (await import("./messages/en")).en };
