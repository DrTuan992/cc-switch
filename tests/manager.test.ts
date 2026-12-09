import { it, expect } from "vitest";
import {
  Manager,
  type Bridge,
  type Discovery,
  type Store,
  type Edit,
} from "../src/manager";
import { extract } from "../src/domain";
class TestBridge implements Bridge {
  store: Store = { version: 1, root: "", snapshots: {} };
  writes = 0;
  live: Discovery = {
    root: "C:/isolated",
    profiles: [
      {
        name: "default",
        path: "C:/isolated/config.yaml",
        text: "model: first\nmemory: {enabled: false}\n",
      },
      {
        name: "coder",
        path: "C:/isolated/profiles/coder/config.yaml",
        text: "model: second\ntools: {safe: true}\n",
      },
    ],
  };
  async hints() {
    return ["C:/isolated"];
  }
  async loadStore() {
    return structuredClone(this.store);
  }
  async saveStore(s: Store) {
    this.store = structuredClone(s);
  }
  async discover() {
    return structuredClone(this.live);
  }
  async commit(root: string, edits: Edit[]) {
    expect(root).toBe(this.live.root);
    this.writes++;
    for (const e of edits) {
      const p = this.live.profiles.find((p) => p.path === e.path)!;
      expect(p.text).toBe(e.before);
      p.text = e.after;
    }
    return edits.map((e) => ({
      path: e.path,
      status: "written",
      backup: e.path + ".bak",
    }));
  }
}
it("previews exact sync targets and deletions without writes, then rejects stale confirmation", async () => {
  const b = new TestBridge();
  b.live.profiles[0].text =
    "providers: {openai-codex: {}}\ncustom_providers: [{name: proxy, base_url: https://x/v1}]\nmodel: {provider: nous, default: first}\nfallback_providers: [{provider: nous, model: backup}]\nfallback_model: legacy\n";
  const m = new Manager(b);
  await m.open("C:/isolated");
  await m.save(m.profiles[0].path, extract({}));
  const preview = await m.preview(m.profiles[0].path);
  expect(preview.targets).toEqual([
    {
      path: "C:/isolated/config.yaml",
      native: 1,
      custom: 1,
      fallbacks: 1,
      primary: 1,
      legacy: 1,
      empty: true,
    },
  ]);
  expect(b.writes).toBe(0);
  b.live.profiles[0].text += "memory: {enabled: false}\n";
  await expect(m.sync(m.profiles[0].path, preview)).rejects.toThrow(
    "Sync targets or settings changed. Review a new preview before confirming.",
  );
  expect(b.writes).toBe(0);
  const fresh = await m.preview(m.profiles[0].path);
  await m.sync(m.profiles[0].path, fresh);
  expect(b.writes).toBe(1);
});

it("reports profile states and validation errors in English", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  expect(m.status(b.live.profiles[0])).toBe("not imported");
  await m.open("C:/isolated");
  expect(m.status(m.profiles[0])).toBe("in sync");
  expect(m.status({ ...m.profiles[0], text: "x: [bad" })).toBe("invalid YAML");
  await expect(m.save("outside", extract({}))).rejects.toThrow(
    "Profile is not in the selected root.",
  );
  b.live.root = "D:/changed";
  await expect(m.refresh()).rejects.toThrow(
    "Root has changed; select it again.",
  );
  expect(b.writes).toBe(0);
});
it("bootstraps canonical snapshots without live writes and retains them across restarts", async () => {
  const b = new TestBridge();
  let m = new Manager(b);
  await m.open("C:/isolated");
  expect(b.writes).toBe(0);
  expect(m.store.snapshots["C:/isolated/config.yaml"].model).toBe("first");
  b.live.profiles[0].text = "model: reset\nmemory: {enabled: true}\n";
  m = new Manager(b);
  await m.open("C:/isolated");
  expect(m.store.snapshots["C:/isolated/config.yaml"].model).toBe("first");
  expect(m.status(m.profiles[0])).toBe("drift");
  await m.sync("all");
  expect(b.live.profiles[0].text).toContain("first");
  expect(b.live.profiles[1].text).toContain("second");
  expect(b.live.profiles[0].text).toContain("enabled: true");
  const count = b.writes;
  await m.sync("all");
  expect(b.writes).toBe(count);
});
it("saves native dict edit/removal independently, then restores individual only", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  const p = m.profiles[0];
  await m.save(
    p.path,
    extract({ providers: { "openai-codex": { unknown: 4 } }, model: "new" }),
  );
  expect(b.writes).toBe(0);
  await m.sync(p.path);
  expect(b.live.profiles[0].text).toContain("openai-codex");
  expect(b.live.profiles[1].text).toContain("second");
  await m.save(p.path, extract({ providers: {}, model: "new" }));
  await m.sync(p.path);
  expect(b.live.profiles[0].text).not.toContain("openai-codex");
});
it("prevalidates final malformed target before any write", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  b.live.profiles[1].text = "secret: [bad";
  await expect(m.sync("all")).rejects.toThrow();
  expect(b.writes).toBe(0);
});
it("refuses propagation of a stale credential-query snapshot without changing source or targets", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  // Simulate an already loaded snapshot created by an older permissive version.
  m.store.snapshots[m.profiles[0].path] = extract({
    providers: {
      mine: {
        base_url: "https://proxy.example/v1?api_key=sk-private",
      },
    },
  });
  const before = structuredClone(m.store);
  const persisted = structuredClone(b.store);
  await expect(m.propagate(m.profiles[0].path)).rejects.toThrow(
    "Invalid provider/model structure; no files were written.",
  );
  expect(m.store).toEqual(before);
  expect(b.store).toEqual(persisted);
  expect(b.writes).toBe(0);
});
it("source to all is explicit and strips all credential forms, keeping pure env references", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  await m.save(
    m.profiles[0].path,
    extract({
      providers: {
        mine: {
          api_key: "private",
          key_env: "MINE",
          key_cmd: "cmd",
          extra_headers: { Authorization: "secret" },
          url: "${SECRET}",
        },
      },
      model: {
        provider: "custom",
        default: "x",
        base_url: "https://x",
        api_key: "private",
      },
    }),
  );
  await m.propagate(m.profiles[0].path);
  const other = JSON.stringify(m.store.snapshots[m.profiles[1].path]);
  for (const s of ["private", "MINE", "cmd", "Authorization"])
    expect(other).not.toContain(s);
  expect(other).toContain("${SECRET}");
  expect(b.writes).toBe(0);
});
it("source propagation strips mixed secret strings but keeps pure env references in arrays", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  await m.save(
    m.profiles[0].path,
    extract({
      providers: {
        mine: {
          options: ["Bearer ${PRIVATE}", { url: "${PRIVATE}", ok: true }],
        },
      },
    }),
  );
  await m.propagate(m.profiles[0].path);
  const other = JSON.stringify(m.store.snapshots[m.profiles[1].path]);
  expect(other).not.toContain("Bearer");
  expect(other).toContain("${PRIVATE}");
});
it("propagation strips every credential form including authorization", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  await m.save(
    m.profiles[0].path,
    extract({
      providers: {
        mine: { base_url: "https://x/v1", authorization: "Bearer sk-private" },
      },
    }),
  );
  await m.propagate(m.profiles[0].path);
  const other = JSON.stringify(m.store.snapshots[m.profiles[1].path]);
  expect(other).not.toContain("authorization");
  expect(other).not.toContain("sk-private");
  expect(b.writes).toBe(0);
});
it("propagation keeps env-referenced custom endpoints instead of dead-ending", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  await m.save(
    m.profiles[0].path,
    extract({
      custom_providers: [{ name: "proxy", base_url: "${OPENAI_BASE_URL}" }],
    }),
  );
  await m.propagate(m.profiles[0].path);
  expect(m.store.snapshots[m.profiles[1].path].custom_providers).toEqual([
    { name: "proxy", base_url: "${OPENAI_BASE_URL}" },
  ]);
});
it("canonical keys include full path not just profile name; malformed source never replaces saved data", async () => {
  const b = new TestBridge();
  const m = new Manager(b);
  await m.open("C:/isolated");
  const old = structuredClone(m.store);
  b.live = {
    root: "D:/other",
    profiles: [
      { name: "default", path: "D:/other/config.yaml", text: "model: other" },
    ],
  };
  await m.open("D:/other");
  expect(Object.keys(m.store.snapshots)).toHaveLength(3);
  b.live.profiles[0].text = "model: 42";
  await expect(m.importLive("D:/other/config.yaml")).rejects.toThrow();
  expect(m.store.snapshots["C:/isolated/config.yaml"]).toEqual(
    old.snapshots["C:/isolated/config.yaml"],
  );
});
