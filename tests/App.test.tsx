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
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  await screen.findByRole("heading", {
    name: "Native providers (providers dictionary)",
  });
  expect(screen.getByText("C:/test/config.yaml")).toBeTruthy();
  expect(screen.queryByDisplayValue("secret-hidden")).toBeNull();
  fireEvent.change(screen.getByLabelText("Sync scope"), {
    target: { value: "all" },
  });
  expect(screen.getByText("C:/test/profiles/coder/config.yaml")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Remove native override openai-codex" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
  await waitFor(() => expect(b.saveStore).toHaveBeenCalledTimes(2));
  expect(b.commit).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "Restore / Sync in one click" }),
  );
  await waitFor(() => expect(b.commit).toHaveBeenCalled());
});
it("constructs primary model without undefined and manages ordered fallback routes", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  await screen.findByRole("heading", {
    name: "Primary model & ordered fallbacks",
  });
  fireEvent.change(screen.getByLabelText("Select route"), {
    target: { value: "native:openai-codex" },
  });
  fireEvent.change(screen.getByLabelText("Model ID"), {
    target: { value: "gpt-one" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Set primary model" }));
  fireEvent.click(screen.getByRole("button", { name: "Add fallback" }));
  fireEvent.change(screen.getByLabelText("Model ID"), {
    target: { value: "gpt-two" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add fallback" }));
  fireEvent.click(screen.getByRole("button", { name: "Move fallback 2 up" }));
  fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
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
    screen.getByRole("button", { name: "Restore / Sync in one click" }),
  );
  await waitFor(() => expect(b.commit).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).toBeNull();
});
it("does not pretend browser preview can access live config", async () => {
  render(<App />);
  await screen.findByText(/Open the desktop app/);
});

it("resets custom route selection when deleting an endpoint instead of retargeting by index", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  await screen.findByRole("heading", { name: "Primary model & ordered fallbacks" });
  fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
  fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
  fireEvent.change(screen.getByLabelText("Select route"), { target: { value: "custom:0" } });
  fireEvent.click(screen.getByRole("button", { name: "Remove endpoint 1" }));
  expect((screen.getByLabelText("Select route") as HTMLSelectElement).value).toBe("native:nous");
  fireEvent.change(screen.getByLabelText("Model ID"), { target: { value: "safe-model" } });
  fireEvent.click(screen.getByRole("button", { name: "Set primary model" }));
  fireEvent.click(screen.getByRole("button", { name: "Add fallback" }));
  fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
  await waitFor(() => expect(b.saveStore).toHaveBeenCalledTimes(2));
  const d = (await b.loadStore()).snapshots["C:/test/config.yaml"];
  expect(d.model).toEqual({ provider: "nous", default: "safe-model" });
  expect(d.fallback_providers).toEqual([{ provider: "nous", model: "safe-model" }]);
});

it("locks draft editing during an asynchronous save so newer edits cannot be lost", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  await screen.findByRole("heading", { name: "Primary model & ordered fallbacks" });
  fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const originalSave = b.saveStore;
  b.saveStore = vi.fn(async s => { await pending; await originalSave(s); });
  fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
  const name = screen.getByLabelText("Endpoint 1 name") as HTMLInputElement;
  expect(name.matches(":disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Add endpoint" }).matches(":disabled")).toBe(true);
  finish();
  await waitFor(() => expect(name.matches(":disabled")).toBe(false));
});

it("shows safe native string errors instead of discarding their guidance", async () => {
  const b = bridge();
  b.discover = async () => { throw "Root has changed; select it again."; };
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Root has changed; select it again.");
});

it("clears stale success notices and errors when editing the draft", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  await screen.findByRole("status");
  fireEvent.click(screen.getByRole("button", { name: "Add native provider" }));
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("preserves accented and unaccented Vietnamese user data in the English UI", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  await screen.findByRole("heading", { name: "Primary model & ordered fallbacks" });
  for (const [i, name] of ["Máy chủ riêng", "May chu rieng"].entries()) {
    fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
    fireEvent.change(screen.getByLabelText(`Endpoint ${i + 1} name`), { target: { value: name } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
  await waitFor(() => expect(b.saveStore).toHaveBeenCalledTimes(2));
  expect((await b.loadStore()).snapshots["C:/test/config.yaml"].custom_providers.map(p => p.name))
    .toEqual(["Máy chủ riêng", "May chu rieng"]);
  expect(b.commit).not.toHaveBeenCalled();
});

it("uses English labels, validation and confirmation dialogs", async () => {
  const b = bridge();
  render(<App bridge={b} />);
  await screen.findByDisplayValue("C:/test");
  fireEvent.click(screen.getByRole("button", { name: "Open Hermes root" }));
  await screen.findByRole("heading", { name: "Profiles & sync scope" });
  expect(screen.getByLabelText("New native provider ID").getAttribute("placeholder"))
    .toBe("New native provider ID, e.g. openai-codex");
  fireEvent.click(screen.getByRole("button", { name: "Add native provider" }));
  expect(screen.getByRole("alert").textContent).toBe("Provider ID is invalid or already exists.");
  fireEvent.click(screen.getByRole("button", { name: "Set primary model" }));
  expect(screen.getByRole("alert").textContent).toBe("Enter a model ID.");
  fireEvent.click(screen.getByRole("button", { name: "Open redacted JSON" }));
  const json = screen.getByLabelText("Advanced JSON");
  expect((json as HTMLTextAreaElement).value).not.toContain("secret-hidden");
  fireEvent.change(json, { target: { value: "{bad" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply JSON to draft" }));
  expect(screen.getByRole("alert").textContent).toBe("Invalid JSON.");
  fireEvent.click(screen.getByRole("button", { name: "Reimport from Hermes (replace saved configuration)" }));
  expect(screen.getByRole("dialog", { name: "Confirm action" }).textContent).toContain("Replace saved configuration?");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: "Apply this configuration to all profiles..." }));
  expect(screen.getByRole("dialog").textContent).toContain("Apply to all profiles?");
  expect(b.commit).not.toHaveBeenCalled();
});
