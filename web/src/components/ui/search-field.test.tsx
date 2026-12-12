import { useState } from "react";
import { fireEvent, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { SearchField } from "./search-field";

function Filter({ submit }: { submit?: () => void }) {
  const [value, setValue] = useState("");
  return <SearchField label="Find a pane" clearLabel="Clear" value={value} onChange={setValue} onSubmit={submit} />;
}

it("clears from the keyboard or the touch control and keeps focus in the field", async () => {
  const user = userEvent.setup();
  const { container } = render(<Filter />);
  const view = within(container);
  const input = view.getByRole("searchbox", { name: "Find a pane" });
  await user.type(input, "temp{Escape}");
  expect(input).toHaveValue("");
  expect(view.queryByRole("button")).toBeNull();
  await user.type(input, "work");
  await user.click(view.getByRole("button", { name: "Clear" }));
  expect(input).toHaveFocus();
  expect(input).toHaveValue("");
});

it("waits for composition before accepting Enter", () => {
  const submit = vi.fn();
  const { container } = render(<Filter submit={submit} />);
  const input = within(container).getByRole("searchbox");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(submit).toHaveBeenCalledOnce();
});
