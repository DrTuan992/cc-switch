import { describe, it, expect } from "vitest";
import {
  extract,
  merge,
  parseConfig,
  validate,
  editRoute,
  routeFor,
  redact,
  restoreSecrets,
  drift,
  removeNative,
} from "../src/domain";
describe("validation and safe editing", () => {
  it("rejects credential-bearing URL queries without revealing their values", () => {
    for (const key of ["api_key", "API-KEY", "access_token", "secret", "password", "Authorization", "credential", "key_env", "key_cmd", "headers", "%61pi_key"]) {
      for (const field of ["api", "url", "base_url"]) {
        const d = extract({ providers: { mine: {
          api: "https://safe.example/v1",
          [field]: `https://proxy.example/v1?${key}=sk-private`,
        } } });
        expect(() => validate(d)).toThrow("Invalid provider/model structure; no files were written.");
      }
    }
    expect(() => validate(extract({ providers: { mine: {
      base_url: "https://proxy.example/${MODEL}?token=sk-private",
    } } }))).toThrow();
    for (const endpoint of ["${BASE_URL}", "${env:BASE_URL}", "https://proxy.example/v1?version=2026&region=us"]) {
      expect(() => validate(extract({ providers: { mine: { base_url: endpoint } } }))).not.toThrow();
    }
  });
  it("masks credential query URLs in existing invalid snapshots without mutating them", () => {
    const endpoint = "https://proxy.example/v1?%61pi_key=sk-private&version=1";
    const old = extract({ providers: { mine: {
      api: endpoint, url: endpoint, base_url: endpoint,
      options: [{ endpoint }],
      reference: "${env:BASE_URL}",
      safe: "https://proxy.example/v1?version=1",
    } } });
    const before = structuredClone(old);
    const view = redact(old);
    expect(JSON.stringify(view)).not.toContain("sk-private");
    expect(view.providers.mine.api).toBe("[CCSW: secret preserved]");
    expect(view.providers.mine.url).toBe("[CCSW: secret preserved]");
    expect(view.providers.mine.base_url).toBe("[CCSW: secret preserved]");
    expect(view.providers.mine.options[0].endpoint).toBe("[CCSW: secret preserved]");
    expect(view.providers.mine.reference).toBe("${env:BASE_URL}");
    expect(view.providers.mine.safe).toBe(before.providers.mine.safe);
    expect(old).toEqual(before);
  });
  it("masks credential queries even when an old endpoint URL is malformed", () => {
    for (const endpoint of ["https://?token=sk-private", "not-a-url?password=sk-private", "${BASE_URL}?api_key=sk-private"]) {
      expect(redact({ base_url: endpoint }).base_url).toBe("[CCSW: secret preserved]");
      expect(() => validate(extract({ providers: { mine: { base_url: endpoint } } }))).toThrow();
    }
  });
  it("requires Rust-compatible string types for all routing aliases", () => {
    for (const field of ["api", "url", "transport", "default_model"]) {
      for (const value of [null, false, 42, [], {}]) {
        const route = { name: "proxy", provider: "custom", model: "m", base_url: "https://safe.example/v1", [field]: value };
        for (const config of [
          { providers: { mine: route } },
          { custom_providers: [route] },
          { fallback_providers: [route] },
          { model: route },
        ]) expect(() => validate(extract(config))).toThrow("Invalid provider/model structure; no files were written.");
      }
      const value = ["api", "url"].includes(field) ? "https://safe.example/v1" : "value";
      expect(() => validate(extract({ providers: { mine: { [field]: value } } }))).not.toThrow();
    }
  });
  it("reports safe English errors for invalid configuration and changed routes", () => {
    expect(() => parseConfig("x: [secret-value")).toThrow("Invalid YAML configuration; no files were written.");
    expect(() => validate(extract({ providers: [] }))).toThrow("Invalid provider/model structure; no files were written.");
    expect(() => routeFor(extract({}), "custom:9", "m")).toThrow("Provider does not exist.");
    const old = { base_url: "https://old", api_key: "private" };
    expect(() => restoreSecrets({ ...redact(old), base_url: "https://new" }, old))
      .toThrow("Route changed: remove hidden fields and enter a new key_env.");
    expect(() => restoreSecrets({ ...old, base_url: "https://new" }, old))
      .toThrow("Do not reuse old credentials when changing a route.");
  });
  it("rejects unsafe shapes without echoing YAML or secrets", () => {
    expect(() => validate(extract({ model: "" }))).not.toThrow();
    for (const text of [
      "providers: []",
      "custom_providers: {}",
      "fallback_providers: [secret-value]",
      "model: 42",
      "providers:\n  a: nope",
      "a: [secret-value",
      "x: 1\nx: 2",
    ]) {
      expect(() => validate(extract(parseConfig(text)))).toThrow();
      try {
        validate(extract(parseConfig(text)));
      } catch (e) {
        expect(String(e)).not.toContain("secret-value");
      }
    }
  });
  it("preserves unknown fields but removes credentials on endpoint or identity change", () => {
    const old = {
      provider: "custom",
      model: "m",
      base_url: "https://old/v1",
      api_key: "hidden",
      key_env: "OLD_KEY",
      headers: { Authorization: "hidden" },
      extra: 3,
    };
    expect(editRoute(old, { model: "new" })).toEqual({ ...old, model: "new" });
    const changed = editRoute(old, { base_url: "" });
    expect(changed.api_key).toBeUndefined();
    expect(changed.key_env).toBeUndefined();
    expect(changed.headers).toBeUndefined();
    expect(changed.extra).toBe(3);
    expect(editRoute(old, { provider: "nous" }).api_key).toBeUndefined();
  });
  it("routes custom endpoints explicitly and OAuth natively", () => {
    const d = extract({
      providers: { "openai-codex": { unknown: true } },
      custom_providers: [
        {
          name: "Local",
          base_url: "http://localhost:1234/v1",
          key_env: "LOCAL",
          api_mode: "chat_completions",
        },
      ],
    });
    expect(routeFor(d, "native:openai-codex", "gpt")).toEqual({
      provider: "openai-codex",
      model: "gpt",
    });
    expect(routeFor(d, "custom:0", "qwen")).toEqual({
      provider: "custom",
      model: "qwen",
      base_url: "http://localhost:1234/v1",
      key_env: "LOCAL",
      api_mode: "chat_completions",
    });
  });
  it("redacts nested secrets and restores only unchanged route placeholders", () => {
    const old = {
      base_url: "https://old",
      api_key: "top-secret",
      headers: { Authorization: "bearer-secret" },
      unknown: { token: "nested-secret" },
    };
    const view = redact(old);
    expect(JSON.stringify(view)).not.toContain("top-secret");
    expect(JSON.stringify(view)).not.toContain("bearer-secret");
    expect(restoreSecrets(view, old)).toEqual(old);
    expect(() =>
      restoreSecrets({ ...view, base_url: "https://new" }, old),
    ).toThrow();
  });
  it("compares drift semantically not by YAML key order", () => {
    expect(
      drift(
        extract({ model: "m", providers: { x: { a: 1, b: 2 } } }),
        extract({ providers: { x: { b: 2, a: 1 } }, model: "m" }),
      ),
    ).toBe(false);
    expect(drift(extract({ model: "m" }), extract({ model: "" }))).toBe(true);
  });
});
it("null provider shapes are rejected while null model is an unconfigured sentinel", () => {
  expect(extract({ model: null }).model).toBe("");
  for (const key of ["providers", "custom_providers", "fallback_providers"])
    expect(() => validate(extract({ [key]: null }))).toThrow();
});
it("changing provider identity clears previous endpoint and key_cmd/header credentials", () => {
  const changed = editRoute(
    {
      provider: "custom",
      base_url: "https://old",
      api_mode: "responses",
      key_cmd: "private",
      extra_headers: { X: "private" },
      api_key: "private",
    },
    { provider: "nous" },
  );
  expect(changed).toEqual({ provider: "nous" });
});
it("advanced JSON refuses reusing prior raw credential on a new host", () => {
  expect(() =>
    restoreSecrets(
      { base_url: "https://new", key_env: "OLD" },
      { base_url: "https://old", key_env: "OLD" },
    ),
  ).toThrow();
});
it("new key_env takes precedence by removing old inline/command credentials", () => {
 const next=editRoute({base_url:'https://same',api_key:'old',key_cmd:'old-command',extra_headers:{Authorization:'old'},unknown:true},{key_env:'NEW_KEY'});
 expect(next).toEqual({base_url:'https://same',key_env:'NEW_KEY',unknown:true});
});
it("guards managed slice and clears nested credentials when changing endpoint", () => {
  expect(() =>
    validate({ ...extract({}), tools: { enabled: true } } as any),
  ).toThrow();
  expect(
    editRoute(
      { base_url: "https://old", options: { api_key: "old", ok: true } },
      { base_url: "https://new" },
    ),
  ).toEqual({ base_url: "https://new", options: { ok: true } });
});
it("dict endpoints use explicit custom routes and native canonical api aliases clear old credentials", () => {
  const d = extract({
    providers: {
      "openai-codex": {
        api: "https://proxy/v1",
        transport: "codex_responses",
        key_env: "PROXY",
        default_model: "gpt",
        extra_body: { x: 1 },
      },
    },
  });
  expect(routeFor(d, "native:openai-codex", "next")).toEqual({
    provider: "custom",
    model: "next",
    base_url: "https://proxy/v1",
    api_mode: "codex_responses",
    key_env: "PROXY",
    extra_body: { x: 1 },
  });
  const changed = editRoute(
    {
      api: "https://old",
      api_key: "secret",
      key_cmd: "cmd",
      extra_headers: { X: "secret" },
    },
    { api: "https://new" },
  );
  expect(changed).toEqual({ api: "https://new" });
  expect(() =>
    restoreSecrets(
      { api: "https://new", api_key: "secret" },
      { api: "https://old", api_key: "secret" },
    ),
  ).toThrow();
});
it("native removal also removes colliding legacy list entries without deleting unrelated routes", () => {
  const d = extract({
    providers: { mine: { unknown: 3 } },
    custom_providers: [
      { name: "mine", base_url: "https://old" },
      { name: "other", base_url: "https://other" },
    ],
  });
  const next = removeNative(d, "mine");
  expect(next.providers).toEqual({});
  expect(next.custom_providers.map((x) => x.name)).toEqual(["other"]);
  expect(d.providers.mine.unknown).toBe(3);
});
it("multi-document YAML is refused rather than reading the first document only", () => {
  expect(() => parseConfig("model: x\n---\nmodel: y")).toThrow();
});
it("legacy scalar fallback_model is unmanaged instead of making the root unopenable", () => {
  for (const text of ["fallback_model: gpt-4o-mini\n", "fallback_model: 42\n"])
    expect(() => validate(extract(parseConfig(text)))).not.toThrow();
  expect(
    extract(parseConfig("fallback_model: gpt-4o-mini\n")).fallback_providers,
  ).toEqual([]);
  expect(
    extract(
      parseConfig(
        "fallback_model: gpt-4o-mini\nfallback_providers:\n  - {provider: nous, model: old}\n",
      ),
    ).fallback_providers,
  ).toEqual([{ provider: "nous", model: "old" }]);
  expect(
    extract({ fallback_model: { provider: "nous", model: "old" } })
      .fallback_providers,
  ).toEqual([{ provider: "nous", model: "old" }]);
});
describe("provider slice import", () => {
  it("accepts fresh model sentinel and preserves non-provider data", () => {
    const live = parseConfig(
      'model: ""\nmemory:\n  enabled: false\nproviders:\n  openai-codex:\n    extra: true\nfallback_model:\n  provider: nous\n  model: old\n',
    );
    const desired = extract(live);
    expect(desired.model).toBe("");
    expect(desired.fallback_providers).toEqual([
      { provider: "nous", model: "old" },
    ]);
    const result = merge(live, desired);
    expect(result.memory).toEqual({ enabled: false });
    expect(result.fallback_model).toBeUndefined();
    expect(result.providers).toEqual({ "openai-codex": { extra: true } });
  });
});
