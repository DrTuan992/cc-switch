// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach } from "vitest";
import App from "../src/App";
import type { Bridge, Store, Discovery, Edit } from "../src/manager";
afterEach(cleanup);
function bridge(): Bridge {
  let store: Store = { version: 1, root: "", snapshots: {} };
  const live: Discovery = {
    root: "C:/test",
    profiles: [
      {
        name: "default",
        path: "C:/test/config.yaml",
        text: 'model: ""\nproviders:\n  openai-codex: {extra: true, api_key: secret-hidden}\n',
      },
      {
        name: "coder",
        path: "C:/test/profiles/coder/config.yaml",
        text: "model: coder",
      },
    ],
  };
  return {
    hints: async () => ["C:/test"],
    loadStore: async () => structuredClone(store),
    saveStore: vi.fn(async (s) => {
      store = structuredClone(s);
    }),
    discover: async () => structuredClone(live),
    commit: vi.fn(async (_r: string, edits: Edit[]) => {
      for (const e of edits)
        live.profiles.find((p) => p.path === e.path)!.text = e.after;
      return edits.map((e) => ({ path: e.path, status: "written" }));
    }),
  };
}
it("shows explicit profile scope and paths; native dict is editable without live writes", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Mo root Hermes" }));
  await screen.findByRole("heading", {
    name: "Provider native (providers dict)",
  });
  expect(screen.getByText("C:/test/config.yaml")).toBeTruthy();
  expect(screen.queryByDisplayValue("secret-hidden")).toBeNull();
  fireEvent.change(screen.getByLabelText("Pham vi dong bo"), {
    target: { value: "all" },
  });
  expect(screen.getByText("C:/test/profiles/coder/config.yaml")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Xoa native openai-codex" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Luu ban quan ly" }));
  await waitFor(() => expect(b.saveStore).toHaveBeenCalledTimes(2));
  expect(b.commit).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "Khoi phuc / Dong bo 1 click" }),
  );
  await waitFor(() => expect(b.commit).toHaveBeenCalled());
});
it("constructs primary model without undefined and manages ordered fallback routes", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Mo root Hermes" }));
  await screen.findByRole("heading", {
    name: "Model chinh & fallback co thu tu",
  });
  fireEvent.change(screen.getByLabelText("Chon route"), {
    target: { value: "native:openai-codex" },
  });
  fireEvent.change(screen.getByLabelText("Model ID thu cong"), {
    target: { value: "gpt-one" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Dat model chinh" }));
  fireEvent.click(screen.getByRole("button", { name: "Them fallback" }));
  fireEvent.change(screen.getByLabelText("Model ID thu cong"), {
    target: { value: "gpt-two" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Them fallback" }));
  fireEvent.click(screen.getByRole("button", { name: "Len fallback 2" }));
  fireEvent.click(screen.getByRole("button", { name: "Luu ban quan ly" }));
  await waitFor(() => expect(b.saveStore).toHaveBeenCalledTimes(2));
  const store = await b.loadStore();
  expect(store.snapshots["C:/test/config.yaml"].model).toEqual({
    provider: "openai-codex",
    default: "gpt-one",
  });
  expect(
    store.snapshots["C:/test/config.yaml"].fallback_providers.map(
      (p) => p.model,
    ),
  ).toEqual(["gpt-two", "gpt-one"]);
  fireEvent.click(
    screen.getByRole("button", { name: "Khoi phuc / Dong bo 1 click" }),
  );
  await waitFor(() => expect(b.commit).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).toBeNull();
});
it("does not pretend browser preview can access live config", async () => {
  render(<App />);
  await screen.findByText(/Mo bang ung dung desktop/);
});
