import { afterEach, expect, it, vi } from "vitest";
import { pairCommand } from "./pair-command";

afterEach(() => vi.unstubAllEnvs());

it("points every pairing path at the preview when the dedicated shortcut is installed", () => {
  vi.stubEnv("VITE_PASTOR_NEXT_COMMAND", "1");
  expect(pairCommand()).toBe("pastor-next pair");
  expect(pairCommand(true)).toBe("pastor-next pair");
});

it("keeps the usual commands in a standalone build, ignoring arbitrary values", () => {
  vi.stubEnv("VITE_PASTOR_NEXT_COMMAND", "other");
  expect(pairCommand()).toBe("pastor pair");
  expect(pairCommand(true)).toBe("bin/pastor pair");
});
