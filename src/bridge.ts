import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Bridge } from "./manager";
export function desktopBridge(): Bridge | null {
  if (!isTauri()) return null;
  return {
    hints: () => invoke("hints"),
    loadStore: () => invoke("load_store"),
    saveStore: (store) => invoke("save_store", { store }),
    discover: (root) => invoke("discover", { root }),
    catalog: (root) => invoke("catalog", { root }),
    commit: (root, edits) => invoke("commit", { root, edits }),
  };
}
