import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { NewButton } from "./new-button";

describe("NewButton", () => {
  it("fits the footer slot with a full touch target and an accessible name", () => {
    const { container } = render(<NewButton label="New" onClick={vi.fn()} />);
    const button = screen.getByRole("button", { name: "New" });
    expect(container).toContainElement(button);
    expect(button).toHaveClass("h-11", "w-full", "rounded-lg", "bg-primary", "text-primary-foreground");
    expect(button).toHaveTextContent("New");
    expect(button.querySelector("span")).toHaveClass("truncate");
    expect(button.querySelector("span")).toHaveAttribute("aria-hidden", "true");
  });

  it("fires on a tap", async () => {
    const onClick = vi.fn();
    render(<NewButton label="New" onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("swaps the glyph for a spinner in place while busy, disabled and at full ink", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<NewButton label="New" onClick={onClick} />);
    const idle = screen.getByRole("button", { name: "New" });
    expect(idle.querySelector(".animate-spin")).toBeNull();
    rerender(<NewButton label="New" onClick={onClick} busy />);
    const busy = screen.getByRole("button", { name: "New" });
    expect(busy).toBe(idle);
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(busy).toHaveClass("disabled:opacity-100");
    expect(busy.querySelector(".animate-spin")).not.toBeNull();
    await userEvent.click(busy);
    expect(onClick).not.toHaveBeenCalled();
  });
});
