import { parseDocument } from "yaml";
export type Obj = Record<string, any>;
export type Desired = {
  providers: Obj;
  custom_providers: Obj[];
  model: string | Obj;
  fallback_providers: Obj[];
};
export const managedKeys = [
  "providers",
  "custom_providers",
  "model",
  "fallback_providers",
  "fallback_model",
];
export function object(v: unknown): v is Obj {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function parseConfig(text: string): Obj {
  try {
    const doc = parseDocument(text, { uniqueKeys: true });
    if (doc.errors.length) throw 0;
    const v = doc.toJS({ maxAliasCount: 50 });
    if (!object(v)) throw 0;
    return v;
  } catch {
    throw new Error("Invalid YAML configuration; no files were written.");
  }
}
export function extract(config: Obj): Desired {
  const d = {
    providers: config.providers === undefined ? {} : config.providers,
    custom_providers:
      config.custom_providers === undefined ? [] : config.custom_providers,
    model: config.model ?? "",
    // Modern fallback_providers wins. A dict fallback_model is the legacy
    // managed form and imports as one entry; a scalar fallback_model (e.g.
    // "gpt-4o-mini") is legacy-unmanaged and is left out instead of making
    // the whole root unopenable. sync() still rewrites it away later.
    fallback_providers:
      config.fallback_providers === undefined
        ? object(config.fallback_model)
          ? [config.fallback_model]
          : []
        : config.fallback_providers,
  };
  return structuredClone(d);
}
export function merge(live: Obj, desired: Desired): Obj {
  const out = structuredClone(live);
  for (const key of managedKeys) delete out[key];
  return { ...out, ...structuredClone(desired) };
}
// Counts removed route identities, including duplicates; editing a route's
// credentials does not count as deleting that route. Never expose values here.
export function deletionCounts(live: Obj, desired: Desired) {
  const identity = (p: Obj) =>
    JSON.stringify([p.name, p.provider, p.model, p.api || p.base_url || p.url]);
  const removed = (before: unknown, after: Obj[]) => {
    const remaining = after.map(identity);
    return (Array.isArray(before) ? before : []).filter((p) => {
      const index = object(p) ? remaining.indexOf(identity(p)) : -1;
      if (index < 0) return true;
      remaining.splice(index, 1);
      return false;
    }).length;
  };
  const hasPrimary = (v: unknown) =>
    typeof v === "string"
      ? !!v.trim()
      : object(v) && Object.values(v).some(Boolean);
  return {
    native: object(live.providers)
      ? Object.keys(live.providers).filter(
          (id) => !Object.hasOwn(desired.providers, id),
        ).length
      : 0,
    custom: removed(live.custom_providers, desired.custom_providers),
    fallbacks: removed(
      extract(live).fallback_providers,
      desired.fallback_providers,
    ),
    primary: Number(!!hasPrimary(live.model) && !hasPrimary(desired.model)),
    legacy: Number(Object.hasOwn(live, "fallback_model")),
    empty:
      !Object.keys(desired.providers).length &&
      !desired.custom_providers.length &&
      !desired.fallback_providers.length &&
      !hasPrimary(desired.model),
  };
}
const hidden = "[CCSW: secret preserved]";
export const sensitive = (key: string) =>
  /api.?key|key_env|key_cmd|token|secret|password|authorization|headers|credential/i.test(
    key,
  );
function hasCredentialQuery(v: unknown): boolean {
  if (typeof v !== "string") return false;
  // Inspect queries without requiring a valid URL: old snapshots and env-based
  // endpoints must not expose credentials just because URL parsing would fail.
  const beforeFragment = v.split("#", 1)[0];
  const queryStart = beforeFragment.indexOf("?");
  return (
    queryStart >= 0 &&
    Array.from(
      new URLSearchParams(beforeFragment.slice(queryStart + 1)).keys(),
    ).some(sensitive)
  );
}
export function validate(d: Desired): void {
  const bad = () => {
    throw new Error("Invalid provider/model structure; no files were written.");
  };
  if (
    !object(d) ||
    !object(d.providers) ||
    !Array.isArray(d.custom_providers) ||
    !Array.isArray(d.fallback_providers)
  )
    bad();
  if (
    Object.keys(d).some(
      (k) =>
        ![
          "providers",
          "custom_providers",
          "model",
          "fallback_providers",
        ].includes(k),
    )
  )
    bad();
  if (typeof d.model !== "string" && !object(d.model)) bad();
  for (const p of [
    ...Object.values(d.providers),
    ...d.custom_providers,
    ...d.fallback_providers,
    ...(object(d.model) ? [d.model] : []),
  ]) {
    if (!object(p)) bad();
    for (const k of [
      "name",
      "provider",
      "model",
      "default",
      "default_model",
      "api",
      "url",
      "base_url",
      "transport",
      "api_mode",
      "key_env",
      "api_key",
      "key_cmd",
    ])
      if (p[k] !== undefined && typeof p[k] !== "string") bad();
    if (p.key_env && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(p.key_env)) bad();
    const endpoint = p.api || p.base_url || p.url;
    if (endpoint && !/\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*\}/.test(endpoint)) {
      try {
        const u = new URL(endpoint);
        if (
          !["http:", "https:"].includes(u.protocol) ||
          u.username ||
          u.password
        )
          bad();
      } catch {
        bad();
      }
    }
  }
  for (const p of d.custom_providers) if (!p.name || !p.base_url) bad();
  for (const p of d.fallback_providers) if (!p.provider || !p.model) bad();
  const scan = (v: any): void => {
    if (hasCredentialQuery(v)) bad();
    if (object(v) || Array.isArray(v))
      for (const [k, x] of Object.entries(v)) {
        if (["__proto__", "constructor", "prototype"].includes(k)) bad();
        scan(x);
      }
  };
  scan(d);
}
export function editRoute(old: Obj, patch: Obj): Obj {
  const next = { ...structuredClone(old), ...patch };
  if (
    ["provider", "base_url", "api", "url", "name"].some(
      (k) => k in patch && patch[k] !== old[k],
    )
  ) {
    const clear = (v: any): any =>
      Array.isArray(v)
        ? v.map(clear)
        : object(v)
          ? Object.fromEntries(
              Object.entries(v)
                .filter(([k]) => !sensitive(k))
                .map(([k, x]) => [k, clear(x)]),
            )
          : v;
    for (const key of Object.keys(next))
      if (sensitive(key)) delete next[key];
      else next[key] = clear(next[key]);
    if ("provider" in patch && patch.provider !== old.provider) {
      for (const k of ["base_url", "api", "url", "api_mode", "transport"])
        if (!(k in patch)) delete next[k];
    }
  }
  if (Object.hasOwn(patch, "key_env") && patch.key_env !== old.key_env) {
    for (const key of Object.keys(next))
      if (key !== "key_env" && sensitive(key)) delete next[key];
  }
  return next;
}
export function removeNative(d: Desired, id: string): Desired {
  const next = structuredClone(d);
  delete next.providers[id];
  next.custom_providers = next.custom_providers.filter((p) => p.name !== id);
  return next;
}
export function routeFor(d: Desired, id: string, model: string): Obj {
  let p: Obj | undefined;
  if (id.startsWith("native:")) {
    const key = id.slice(7);
    p = d.providers[key];
    if (!p || !(p.api || p.base_url || p.url)) return { provider: key, model };
  } else p = d.custom_providers[Number(id.slice(7))];
  if (!p) throw new Error("Provider does not exist.");
  const route = structuredClone(p);
  for (const k of [
    "name",
    "models",
    "default_model",
    "default",
    "api",
    "url",
    "transport",
  ])
    delete route[k];
  if (p.api || p.url) route.base_url = p.api || p.base_url || p.url;
  if (p.transport) route.api_mode = p.transport;
  return { ...route, provider: "custom", model };
}
export function redact(v: any): any {
  if (hasCredentialQuery(v)) return hidden;
  if (Array.isArray(v)) return v.map(redact);
  if (object(v))
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, sensitive(k) ? hidden : redact(x)]),
    );
  return v;
}
export function restoreSecrets(next: any, old: any, changed = false): any {
  if (next === hidden) {
    if (changed || old === undefined)
      throw new Error(
        "Route changed: remove hidden fields and enter a new key_env.",
      );
    return structuredClone(old);
  }
  if (Array.isArray(next))
    return next.map((x, i) => restoreSecrets(x, old?.[i], changed));
  if (object(next)) {
    const moved =
      changed ||
      ["provider", "base_url", "api", "url", "name"].some(
        (k) => (next[k] ?? "") !== (old?.[k] ?? ""),
      );
    return Object.fromEntries(
      Object.entries(next).map(([k, x]) => {
        if (
          moved &&
          sensitive(k) &&
          x !== hidden &&
          old?.[k] !== undefined &&
          JSON.stringify(x) === JSON.stringify(old[k])
        )
          throw new Error(
            "Do not reuse old credentials when changing a route.",
          );
        return [k, restoreSecrets(x, old?.[k], moved)];
      }),
    );
  }
  return next;
}
function stable(v: any): string {
  return JSON.stringify(
    object(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, JSON.parse(stable(v[k]))]),
        )
      : Array.isArray(v)
        ? v.map((x) => JSON.parse(stable(x)))
        : v,
  );
}
export function drift(a: Desired, b: Desired): boolean {
  return stable(a) !== stable(b);
}
