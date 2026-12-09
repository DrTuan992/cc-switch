import { stringify } from "yaml";
import {
  extract,
  merge,
  parseConfig,
  validate,
  drift,
  sensitive,
  deletionCounts,
  type Desired,
  object,
} from "./domain";
export type Profile = { name: string; path: string; text: string | null };
export type Discovery = { root: string; profiles: Profile[] };
export type Store = {
  version: 1;
  root: string;
  snapshots: Record<string, Desired>;
};
export type Edit = { path: string; before: string | null; after: string };
export type Result = { path: string; status: string; backup?: string };
export type SyncPreview = {
  root: string;
  scope: string;
  targets: ({ path: string } & ReturnType<typeof deletionCounts>)[];
  edits: Edit[];
  unchanged: Result[];
};
export type Catalog = {
  providers: { id: string; name: string }[];
  source: string;
};
export interface Bridge {
  catalog?(root: string): Promise<Catalog>;
  hints(): Promise<string[]>;
  loadStore(): Promise<Store>;
  saveStore(store: Store): Promise<void>;
  discover(root: string): Promise<Discovery>;
  commit(root: string, edits: Edit[]): Promise<Result[]>;
}
// Copying a source never copies credential values: every key matching the
// shared sensitive rule (domain.sensitive) is dropped, and strings that merely
// embed "${...}" inside other text are dropped too. A pure "${VAR}" or
// "${env:VAR}" reference is kept unexpanded so an env-backed endpoint survives
// propagation as a non-empty value without leaking any secret.
// auth.json/.env are outside this API.
const reference = (v: string) =>
  /^\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*\}$/.test(v);
function withoutCredentials(v: any): any {
  if (typeof v === "string")
    return reference(v) ? v : v.includes("${") ? "" : v;
  if (Array.isArray(v)) return v.map(withoutCredentials);
  if (object(v))
    return Object.fromEntries(
      Object.entries(v)
        .filter(
          ([k, x]) =>
            !sensitive(k) &&
            !(typeof x === "string" && x.includes("${") && !reference(x)),
        )
        .map(([k, x]) => [k, withoutCredentials(x)]),
    );
  return v;
}
export class Manager {
  store: Store = { version: 1, root: "", snapshots: {} };
  profiles: Profile[] = [];
  root = "";
  constructor(public bridge: Bridge) {}
  async open(root: string) {
    const store = await this.bridge.loadStore();
    if (
      store.version !== 1 ||
      !object(store.snapshots) ||
      typeof store.root !== "string"
    )
      throw new Error("Invalid CCSW store; files have not been modified.");
    for (const d of Object.values(store.snapshots)) validate(d);
    const found = await this.bridge.discover(root);
    const next = structuredClone(store);
    next.root = found.root;
    for (const p of found.profiles)
      if (!Object.hasOwn(next.snapshots, p.path)) {
        const d = extract(p.text === null ? {} : parseConfig(p.text));
        validate(d);
        next.snapshots[p.path] = d;
      }
    await this.bridge.saveStore(next);
    this.store = next;
    this.root = found.root;
    this.profiles = found.profiles;
  }
  async refresh() {
    const found = await this.bridge.discover(this.root);
    if (found.root !== this.root)
      throw new Error("Root has changed; select it again.");
    this.profiles = found.profiles;
  }
  status(p: Profile): string {
    try {
      const d = extract(p.text === null ? {} : parseConfig(p.text));
      validate(d);
      return !this.store.snapshots[p.path]
        ? "not imported"
        : drift(d, this.store.snapshots[p.path])
          ? "drift"
          : "in sync";
    } catch {
      return "invalid YAML";
    }
  }
  private target(path: string) {
    if (!this.profiles.some((p) => p.path === path))
      throw new Error("Profile is not in the selected root.");
  }
  async save(path: string, d: Desired) {
    this.target(path);
    validate(d);
    const next = structuredClone(this.store);
    next.snapshots[path] = structuredClone(d);
    await this.bridge.saveStore(next);
    this.store = next;
  }
  async importLive(path: string) {
    await this.refresh();
    this.target(path);
    const p = this.profiles.find((p) => p.path === path)!;
    await this.save(path, extract(p.text === null ? {} : parseConfig(p.text)));
  }
  async propagate(source: string) {
    this.target(source);
    const d = withoutCredentials(this.store.snapshots[source]);
    validate(d);
    const next = structuredClone(this.store);
    for (const p of this.profiles)
      if (p.path !== source) next.snapshots[p.path] = structuredClone(d);
    await this.bridge.saveStore(next);
    this.store = next;
  }
  async preview(scope: string): Promise<SyncPreview> {
    await this.refresh();
    if (scope !== "all") this.target(scope);
    const targets =
      scope === "all"
        ? this.profiles
        : this.profiles.filter((p) => p.path === scope);
    const edits: Edit[] = [];
    const unchanged: Result[] = [];
    const summaries: SyncPreview["targets"] = [];
    // Finish every parse/validation before entering the native write transaction.
    for (const p of targets) {
      const d = this.store.snapshots[p.path];
      if (!d)
        throw new Error(
          "New profile has no saved configuration; reopen the root to import it.",
        );
      validate(d);
      const live = p.text === null ? {} : parseConfig(p.text);
      summaries.push({ path: p.path, ...deletionCounts(live, d) });
      // Parse live YAML strictly, but allow valid saved settings to repair
      // malformed managed values. Unmanaged settings are preserved by merge.
      if (
        p.text !== null &&
        !drift(extract(live), d) &&
        !Object.hasOwn(live, "fallback_model")
      )
        unchanged.push({ path: p.path, status: "unchanged" });
      else
        edits.push({
          path: p.path,
          before: p.text,
          after: stringify(merge(live, d)),
        });
    }
    return { root: this.root, scope, targets: summaries, edits, unchanged };
  }
  async sync(scope: string, confirmed?: SyncPreview): Promise<Result[]> {
    const current = await this.preview(scope);
    if (confirmed && JSON.stringify(current) !== JSON.stringify(confirmed))
      throw new Error(
        "Sync targets or settings changed. Review a new preview before confirming.",
      );
    const result = current.edits.length
      ? await this.bridge.commit(this.root, current.edits)
      : [];
    await this.refresh();
    return [...result, ...current.unchanged];
  }
}
