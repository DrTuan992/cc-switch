import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hermesApi } from "@/lib/api/hermes";
import HermesFallbackDialog from "@/components/hermes/HermesFallbackDialog";
vi.mock("@/lib/api/hermes", () => ({
  hermesApi: { getFallbackConfig: vi.fn(), setFallbackConfig: vi.fn() },
}));
const path = "G:/isolated/profiles/work/config.yaml";
const onOpenChange = vi.fn();
function show() {
  return render(
    <HermesFallbackDialog
      open
      onOpenChange={onOpenChange}
      providers={{
        backup: {
          id: "backup",
          name: "Saved backup",
          settingsConfig: {
            base_url: "https://backup.test/v1",
            api_key: "secret-not-rendered",
            key_env: "BACKUP_KEY",
            api_mode: "chat_completions",
            models: [{ id: "backup-model" }],
          },
        },
      }}
    />,
  );
}
beforeEach(() => {
  vi.mocked(hermesApi.getFallbackConfig).mockResolvedValue({
    configPath: path,
    entries: [
      {
        provider: "openrouter",
        model: "first",
        api_key: "hidden-secret",
        future: { flag: true },
      },
      { provider: "openai", model: "second" },
    ],
  });
  vi.mocked(hermesApi.setFallbackConfig).mockResolvedValue({});
  onOpenChange.mockReset();
});
describe("Hermes fallback chain", () => {
  it("keeps saving disabled while loading and reports a load error without exposing details", async () => {
    let reject!: (reason: Error) => void;
    vi.mocked(hermesApi.getFallbackConfig).mockReturnValue(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    show();
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    reject(new Error("sensitive-config-content"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load",
    );
    expect(
      screen.queryByText("sensitive-config-content"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("locks editing during save and retains the draft on failure", async () => {
    let reject!: (reason: Error) => void;
    vi.mocked(hermesApi.setFallbackConfig).mockReturnValue(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    show();
    await screen.findByText(path);
    fireEvent.change(screen.getByLabelText("Model 1"), {
      target: { value: "unsaved" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(screen.getByLabelText("Model 1")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    reject(new Error("secret"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save",
    );
    expect(screen.getByLabelText("Model 1")).toHaveValue("unsaved");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("requires both provider and model for new manual entries", async () => {
    show();
    await screen.findByText(path);
    fireEvent.click(screen.getByRole("button", { name: "Add fallback" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Provider 3"), {
      target: { value: "openai" },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Model 3"), {
      target: { value: "manual-model" },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
  it("does not carry the old route or secret when manually changing provider", async () => {
    show();
    await screen.findByText(path);
    fireEvent.change(screen.getByLabelText("Provider 1"), {
      target: { value: "anthropic" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(hermesApi.setFallbackConfig).toHaveBeenCalled());
    expect(vi.mocked(hermesApi.setFallbackConfig).mock.calls[0][1][0]).toEqual({
      provider: "anthropic",
      model: "first",
      future: { flag: true },
    });
  });

  it("blocks saving a custom route without an explicit endpoint", async () => {
    show();
    await screen.findByText(path);
    fireEvent.change(screen.getByLabelText("Provider 1"), {
      target: { value: "custom" },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Base URL 1"), {
      target: { value: "https://manual.test/v1" },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
  it("selects a saved provider with its own endpoint, credential reference and model", async () => {
    show();
    await screen.findByText(path);
    fireEvent.click(screen.getByRole("button", { name: "Add fallback" }));
    fireEvent.change(screen.getByLabelText("Saved provider 3"), {
      target: { value: "backup" },
    });
    expect(screen.getByLabelText("Provider 3")).toHaveValue("custom");
    expect(screen.getByLabelText("Model 3")).toHaveValue("backup-model");
    expect(screen.getByLabelText("Base URL 3")).toHaveValue(
      "https://backup.test/v1",
    );
    expect(screen.getByLabelText("Key environment variable 3")).toHaveValue(
      "BACKUP_KEY",
    );
    expect(
      screen.queryByDisplayValue("secret-not-rendered"),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(hermesApi.setFallbackConfig).toHaveBeenCalled());
    expect(vi.mocked(hermesApi.setFallbackConfig).mock.calls[0][1][2]).toEqual({
      provider: "custom",
      model: "backup-model",
      base_url: "https://backup.test/v1",
      key_env: "BACKUP_KEY",
      api_mode: "chat_completions",
    });
  });

  it("removes every entry and saves an empty list to disable fallback", async () => {
    show();
    await screen.findByText(path);
    fireEvent.click(screen.getByRole("button", { name: "Remove 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(hermesApi.setFallbackConfig).toHaveBeenCalledWith(path, []),
    );
  });
  it("shows the exact profile target, reorders and edits without dropping secrets or unknown options", async () => {
    show();
    expect(await screen.findByText(path)).toBeInTheDocument();
    expect(screen.queryByDisplayValue("hidden-secret")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move down 1" }));
    fireEvent.change(screen.getByLabelText("Model 2"), {
      target: { value: "edited" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(hermesApi.setFallbackConfig).toHaveBeenCalledWith(path, [
        { provider: "openai", model: "second" },
        {
          provider: "openrouter",
          model: "edited",
          api_key: "hidden-secret",
          future: { flag: true },
        },
      ]),
    );
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
