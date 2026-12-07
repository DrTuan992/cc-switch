import { invoke } from "@tauri-apps/api/core";
import type {
  HermesMemoryKind,
  HermesMemoryLimits,
  HermesModelConfig,
} from "@/types";

/**
 * Hermes Agent configuration API (CC Switch side).
 *
 * CC Switch manages the active provider, memory files and the ordered fallback
 * chain. Deep configuration remains in the Hermes Web UI. Fallback writes use
 * the resolved profile target returned on load and never change `model`.
 */
export interface HermesFallbackEntry {
  provider: string;
  model: string;
  base_url?: string;
  key_env?: string;
  api_key?: string;
  api_mode?: string;
  [key: string]: unknown;
}

export interface HermesFallbackConfig {
  configPath: string;
  entries: HermesFallbackEntry[];
}

export const hermesApi = {
  async getFallbackConfig(): Promise<HermesFallbackConfig> {
    return await invoke("get_hermes_fallback_config");
  },

  async setFallbackConfig(
    configPath: string,
    entries: HermesFallbackEntry[],
  ): Promise<{ backupPath?: string }> {
    return await invoke("set_hermes_fallback_config", { configPath, entries });
  },
  async getModelConfig(): Promise<HermesModelConfig | null> {
    return await invoke("get_hermes_model_config");
  },

  /**
   * Probe the local Hermes Web UI and open it in the system browser.
   * Optional `path` lets callers deep-link to specific pages like `/config`.
   */
  async openWebUI(path?: string): Promise<void> {
    await invoke("open_hermes_web_ui", { path: path ?? null });
  },

  /** Open the preferred terminal and run `hermes dashboard` (non-blocking). */
  async launchDashboard(): Promise<void> {
    await invoke("launch_hermes_dashboard");
  },

  /**
   * Read one of Hermes' memory blobs (`MEMORY.md` or `USER.md`). Returns an
   * empty string when the file hasn't been created yet.
   */
  async getMemory(kind: HermesMemoryKind): Promise<string> {
    return await invoke("get_hermes_memory", { kind });
  },

  /** Atomically overwrite a Hermes memory file. */
  async setMemory(kind: HermesMemoryKind, content: string): Promise<void> {
    await invoke("set_hermes_memory", { kind, content });
  },

  /**
   * Character budgets + enable flags for both memory blobs, read from
   * config.yaml with Hermes defaults as fallback.
   */
  async getMemoryLimits(): Promise<HermesMemoryLimits> {
    return await invoke("get_hermes_memory_limits");
  },

  /**
   * Toggle the on/off flag for one memory blob. Other fields in the `memory:`
   * section (budgets, external provider config) are preserved.
   */
  async setMemoryEnabled(
    kind: HermesMemoryKind,
    enabled: boolean,
  ): Promise<void> {
    await invoke("set_hermes_memory_enabled", { kind, enabled });
  },
};
