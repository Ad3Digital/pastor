import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";

import { pastorMark, markAccent, markIsLive, markPaper } from "@/test/pastor-mark";

import { PastorMark } from "./pastor-mark";

// Check the class and opacity that drive the animation. jsdom has no getAnimations().
describe("PastorMark", () => {
  it("is still at rest — no cm-live class — and gains it while loading", () => {
    const { container, rerender } = render(<PastorMark />);
    expect(pastorMark(container)?.classList.contains("cm-live")).toBe(false);
    expect(markIsLive(container)).toBe(false);
    rerender(<PastorMark loading />);
    expect(pastorMark(container)?.classList.contains("cm-live")).toBe(true);
    expect(markIsLive(container)).toBe(true);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });

  it("shows the two orbiting beads only while loading", () => {
    const { container, rerender } = render(<PastorMark />);
    expect(pastorMark(container)?.querySelector(".cm-b")).toHaveAttribute("opacity", "0");
    rerender(<PastorMark loading />);
    expect(pastorMark(container)?.querySelector(".cm-b")).toHaveAttribute("opacity", "1");
    expect(pastorMark(container)?.querySelectorAll(".cm-b circle")).toHaveLength(2);
  });

  it("keeps the header and both static startup marks on the same paths and viewBox", () => {
    const { container } = render(<PastorMark weight="header" />);
    const mark = pastorMark(container);
    if (!mark) throw new Error("Missing Pastor mark");
    const paths = (svg: Element) => Array.from(svg.querySelectorAll("path"), (path) => path.getAttribute("d"));
    expect(paths(mark)).toHaveLength(3);
    for (const theme of ["light", "dark"]) {
      const source = readFileSync(resolve(import.meta.dirname, "../../public/pastor-mark-header-" + theme + ".svg"), "utf8");
      const splash = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
      expect(splash.getAttribute("viewBox")).toBe(mark.getAttribute("viewBox"));
      expect(paths(splash)).toEqual(paths(mark));
    }
  });

  it("blooms in COLOUR too, not only by turning on", () => {
    // The regression this exists to stop: a version that changed nothing but whether it turns.
    // Under `prefers-reduced-motion` the turning stops dead (see below), so if the accents did not
    // also come up to full chroma, `loading` would say nothing at all to a reduced-motion reader.
    const { container, rerender } = render(<PastorMark />);
    const resting = markAccent(container);
    expect(resting).not.toBe("");
    rerender(<PastorMark loading />);
    expect(markAccent(container)).not.toBe(resting);
  });

  it("forwards className to the element, so a host can mute or size the mark", () => {
    const { container } = render(<PastorMark className="opacity-40 grayscale" />);
    expect(pastorMark(container)?.getAttribute("class")).toBe("opacity-40 grayscale");
  });

  it("hands the caller's paper to the knockout, never the built-in default", () => {
    // The knockout is what makes a near-side bead read as being IN FRONT of the head. It has to be
    // the colour of whatever the mark sits on, so the caller's value must reach the element.
    const { container } = render(<PastorMark paper="var(--muted)" />);
    expect(markPaper(container)).toBe("var(--muted)");
  });

  it("carries every per-instance difference on the element, so two marks never fight", () => {
    // A <style> inside an inline SVG is DOCUMENT-scoped: if the rules themselves differed per
    // instance, a resting mark and a blooming one on the same page would overwrite each other.
    const { container } = render(
      <div>
        <PastorMark />
        <PastorMark loading />
      </div>,
    );
    const marks = [...container.querySelectorAll<SVGSVGElement>("svg")];
    expect(marks.map((m) => m.classList.contains("cm-live"))).toStrictEqual([false, true]);
    const sheets = [...container.querySelectorAll("svg > style")].map((s) => s.textContent);
    expect(sheets[0]).toBe(sheets[1]);
  });

  it("is decorative unless given a title, and an image when it has one", () => {
    const { rerender } = render(<PastorMark />);
    expect(screen.queryByRole("img")).toBeNull();
    rerender(<PastorMark title="Pastor" />);
    expect(screen.getByRole("img", { name: "Pastor" })).toBeInTheDocument();
  });

  it("stops every bead under prefers-reduced-motion", () => {
    // Survives the copy from the generator: without this rule the orbit keeps turning for a reader
    // who asked the whole OS for stillness. It stops the MOTION only — the accent colours are
    // variables, not animations, which is why the bloom still reads.
    const { container } = render(<PastorMark loading />);
    const css = pastorMark(container)?.querySelector("style")?.textContent ?? "";
    const reduce = /prefers-reduced-motion: reduce\)\{([^{]*)\{animation:none!important\}\}/.exec(css);
    expect(reduce).not.toBeNull();
    const stopped = (reduce?.[1] ?? "").split(",");
    expect(stopped).toContain(".cm-b");

    // Checked by DERIVING the animated classes rather than by pinning the list. The mark has gained
    // moving parts twice — the beads' own turn, then a tumbling rock and a turning sun — and a test
    // that spells out the selectors fails on the addition instead of on the thing that would matter,
    // which is a new moving part that nobody remembered to stop.
    const animated = [...css.matchAll(/\.cm-live [^{]*?(\.[\w-]+)\{[^}]*animation:/g)].map((m) => m[1]);
    expect(animated.length).toBeGreaterThan(0);
    for (const cls of new Set(animated)) {
      expect(stopped.some((s) => cls.startsWith(s))).toBe(true);
    }
  });

  it("crops to the header weight's own viewBox, not the full mark's", () => {
    // Below about 80px the full mark's ring and beads thin past a pixel, so the header weight crops
    // to different geometry with its own viewBox rather than just scaling the same artwork down.
    const { container, rerender } = render(<PastorMark />);
    const fullViewBox = pastorMark(container)?.getAttribute("viewBox");
    rerender(<PastorMark weight="header" />);
    expect(pastorMark(container)?.getAttribute("viewBox")).not.toBe(fullViewBox);
  });
});
