import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Provider } from "@/types";
import {
  HERMES_PROVIDER_SOURCE_CUSTOM_LIST,
  HERMES_PROVIDER_SOURCE_DICT,
  HERMES_PROVIDER_SOURCE_FIELD,
} from "@/config/hermesProviderMeta";
import { hermesApi } from "@/lib/api/hermes";
import HermesFallbackDialog from "@/components/hermes/HermesFallbackDialog";
vi.mock("@/lib/api/hermes", () => ({
  hermesApi: { getFallbackConfig: vi.fn(), setFallbackConfig: vi.fn() },
}));
const path = "G:/isolated/profiles/work/config.yaml";
const onOpenChange = vi.fn();
function show(
  providers: Record<string, Provider> = {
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
  },
) {
  return render(
    <HermesFallbackDialog
      open
      onOpenChange={onOpenChange}
      providers={providers}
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

  it.each([
    { api_key: "old-inline-key" },
    { key_env: "OLD_ENDPOINT_KEY" },
    { api_key: "old-inline-key", key_env: "OLD_ENDPOINT_KEY" },
  ])(
    "clears endpoint credentials %j on every endpoint edit",
    async (credentials) => {
      vi.mocked(hermesApi.getFallbackConfig).mockResolvedValue({
        configPath: path,
        entries: [
          {
            provider: "custom",
            model: "first",
            base_url: "https://old.test/v1",
            api_mode: "chat_completions",
            future: { flag: true },
            ...credentials,
          },
        ],
      });
      show();
      await screen.findByText(path);
      fireEvent.change(screen.getByLabelText("Base URL 1"), {
        target: { value: "https://new.test/v1" },
      });
      expect(screen.getByLabelText("Key environment variable 1")).toHaveValue(
        "",
      );
      expect(
        screen.queryByText(/Stored API key preserved/),
      ).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Key environment variable 1"), {
        target: { value: "EXPLICIT_NEW_KEY" },
      });
      // Removing an endpoint is also an edit and must revoke the new reference.
      fireEvent.change(screen.getByLabelText("Base URL 1"), {
        target: { value: "" },
      });
      expect(screen.getByLabelText("Key environment variable 1")).toHaveValue(
        "",
      );
      fireEvent.change(screen.getByLabelText("Base URL 1"), {
        target: { value: "https://final.test/v1" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(hermesApi.setFallbackConfig).toHaveBeenCalledWith(path, [
          {
            provider: "custom",
            model: "first",
            base_url: "https://final.test/v1",
            api_mode: "chat_completions",
            future: { flag: true },
          },
        ]),
      );
    },
  );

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

  it.each([
    {
      label: "native OAuth without an endpoint",
      settings: {
        name: "Codex subscription",
        provider_key: "openai-codex",
        [HERMES_PROVIDER_SOURCE_FIELD]: HERMES_PROVIDER_SOURCE_DICT,
        model: "gpt-5.4",
      },
      expected: { provider: "openai-codex", model: "gpt-5.4" },
    },
    {
      label: "native builtin with its default endpoint",
      settings: {
        name: "OpenRouter account",
        provider_key: "openrouter",
        [HERMES_PROVIDER_SOURCE_FIELD]: HERMES_PROVIDER_SOURCE_DICT,
        base_url: "https://openrouter.ai/api/v1",
        key_env: "OPENROUTER_API_KEY",
        models: [{ id: "native-model" }],
      },
      expected: {
        provider: "openrouter",
        model: "native-model",
        base_url: "https://openrouter.ai/api/v1",
        key_env: "OPENROUTER_API_KEY",
      },
    },
    {
      label: "explicit custom list route with a builtin name",
      settings: {
        name: "openrouter",
        [HERMES_PROVIDER_SOURCE_FIELD]: HERMES_PROVIDER_SOURCE_CUSTOM_LIST,
        base_url: "https://proxy.test/v1",
        api_key: "own-custom-key",
        api_mode: "chat_completions",
        models: [{ id: "proxy-model" }],
      },
      expected: {
        provider: "custom",
        model: "proxy-model",
        base_url: "https://proxy.test/v1",
        api_key: "own-custom-key",
        api_mode: "chat_completions",
      },
    },
    {
      label: "explicit custom dict key with a builtin display name",
      settings: {
        name: "openai-codex",
        provider_key: "custom:subscription-proxy",
        [HERMES_PROVIDER_SOURCE_FIELD]: HERMES_PROVIDER_SOURCE_DICT,
        base_url: "https://subscription-proxy.test/v1",
        key_env: "PROXY_KEY",
        api_mode: "codex_responses",
        model: "proxy-codex",
      },
      expected: {
        provider: "custom",
        model: "proxy-codex",
        base_url: "https://subscription-proxy.test/v1",
        key_env: "PROXY_KEY",
        api_mode: "codex_responses",
      },
    },
  ])(
    "selects $label without inheriting the previous route or credentials",
    async ({ settings, expected }) => {
      vi.mocked(hermesApi.getFallbackConfig).mockResolvedValue({
        configPath: path,
        entries: [
          {
            provider: "custom",
            model: "old-model",
            base_url: "https://old.test/v1",
            api_key: "old-inline-key",
            key_env: "OLD_KEY",
            api_mode: "anthropic_messages",
            future: { flag: true },
          },
        ],
      });
      show({
        card: { id: "card", name: "Saved account", settingsConfig: settings },
      });
      await screen.findByText(path);
      fireEvent.change(screen.getByLabelText("Saved provider 1"), {
        target: { value: "card" },
      });
      expect(screen.getByLabelText("Provider 1")).toHaveValue(
        expected.provider,
      );
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(hermesApi.setFallbackConfig).toHaveBeenCalledWith(path, [
          { ...expected, future: { flag: true } },
        ]),
      );
    },
  );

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
