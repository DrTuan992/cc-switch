import { describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { hermesApi } from "@/lib/api/hermes";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
describe("Hermes fallback IPC", () => {
  it("loads the resolved config target and saves the ordered chain to that exact target", async () => {
    const snapshot = {
      configPath: "G:/isolated/profiles/work/config.yaml",
      entries: [],
    };
    vi.mocked(invoke).mockResolvedValue(snapshot);
    expect(await hermesApi.getFallbackConfig()).toEqual(snapshot);
    const entries = [
      {
        provider: "openrouter",
        model: "vendor/model",
        key_env: "BACKUP_KEY",
        future: true,
      },
    ];
    await hermesApi.setFallbackConfig(snapshot.configPath, entries);
    expect(invoke).toHaveBeenCalledWith("get_hermes_fallback_config");
    expect(invoke).toHaveBeenCalledWith("set_hermes_fallback_config", {
      configPath: snapshot.configPath,
      entries,
    });
  });
});
