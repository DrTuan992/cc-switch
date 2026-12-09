import { useState, useEffect, useMemo } from "react";
import { desktopBridge } from "./bridge";
import { version } from "../package.json";
import bundledCatalog from "../src-tauri/provider-catalog.json";
import { Manager, type Bridge, type Result, type SyncPreview } from "./manager";
import {
  editRoute,
  removeNative,
  extract,
  parseConfig,
  object,
  redact,
  restoreSecrets,
  routeFor,
  validate,
  type Desired,
  type Obj,
} from "./domain";
import "./style.css";

function Field({
  label,
  value,
  onChange,
  readOnly = false,
}: {
  label: string;
  value: any;
  onChange: (s: string) => void;
  readOnly?: boolean;
}) {
  return (
    <label className="field">
      {label}
      <input
        value={typeof value === "string" ? value : ""}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
    </label>
  );
}
function ConfigurationSummary({
  label,
  value,
}: {
  label: string;
  value: Desired | null;
}) {
  return (
    <div aria-label={label}>
      <h3>{label}</h3>
      {value ? (
        <>
          <p>
            {Object.keys(value.providers).length} native overrides ·{" "}
            {value.custom_providers.length} custom endpoints ·{" "}
            {value.fallback_providers.length} fallbacks
          </p>
          <p>
            Provider IDs: {Object.keys(value.providers).join(", ") || "none"}
          </p>
          <p>
            Custom endpoints:{" "}
            {value.custom_providers.map((p) => p.name).join(", ") || "none"}
          </p>
          <p>
            Primary:{" "}
            {typeof value.model === "string"
              ? value.model || "empty (Hermes default)"
              : `${value.model.provider || "auto"} / ${value.model.default ?? value.model.model ?? ""}`}
          </p>
        </>
      ) : (
        <p>
          Unable to read managed settings. Check the live configuration before
          syncing.
        </p>
      )}
    </div>
  );
}
function RouteFields({
  value,
  onChange,
  prefix,
  model = false,
}: {
  value: Obj;
  onChange: (v: Obj) => void;
  prefix: string;
  model?: boolean;
}) {
  const change = (key: string, s: string) =>
    onChange(editRoute(value, { [key]: s }));
  return (
    <div className="fields">
      {model && (
        <>
          <Field
            label={`${prefix} provider ID`}
            value={value.provider}
            onChange={(s) => change("provider", s)}
          />
          <Field
            label={`${prefix} model`}
            value={value.model ?? value.default}
            onChange={(s) => {
              const v = editRoute(value, {
                [Object.hasOwn(value, "default") ? "default" : "model"]: s,
              });
              onChange(v);
            }}
          />
        </>
      )}
      <Field
        label={`${prefix} base_url`}
        value={value.api ?? value.base_url ?? value.url}
        onChange={(s) => {
          const k = Object.hasOwn(value, "api")
            ? "api"
            : Object.hasOwn(value, "url")
              ? "url"
              : "base_url";
          const next = editRoute(value, { [k]: s });
          for (const alias of ["api", "base_url", "url"])
            if (alias !== k) delete next[alias];
          onChange(next);
        }}
      />
      <Field
        label={`${prefix} api_mode`}
        value={value.transport ?? value.api_mode}
        onChange={(s) => {
          const k = Object.hasOwn(value, "transport")
            ? "transport"
            : "api_mode";
          const next = { ...value, [k]: s };
          delete next[k === "transport" ? "api_mode" : "transport"];
          onChange(next);
        }}
      />
      <Field
        label={`${prefix} key_env`}
        value={value.key_env}
        onChange={(s) => onChange(editRoute(value, { key_env: s }))}
      />
    </div>
  );
}
export default function App({ bridge: injected }: { bridge?: Bridge } = {}) {
  const bridge = useMemo(() => injected ?? desktopBridge(), [injected]);
  const manager = useMemo(
    () => (bridge ? new Manager(bridge) : null),
    [bridge],
  );
  const [roots, setRoots] = useState<string[]>([]),
    [root, setRoot] = useState(""),
    [profile, setProfile] = useState(""),
    [scope, setScope] = useState(""),
    [draft, setDraft] = useState<Desired | null>(null);
  const [catalog, setCatalog] = useState(bundledCatalog);
  const [search, setSearch] = useState("");
  const [rootSummaries, setRootSummaries] = useState<Record<string, string>>(
    {},
  );
  const [syncPreview, setSyncPreview] = useState<SyncPreview | null>(null);
  const [allowEmpty, setAllowEmpty] = useState(false);
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [results, setResults] = useState<Result[]>([]),
    [revision, tick] = useState(0);
  const [newId, setNewId] = useState(""),
    [route, setRoute] = useState("native:nous"),
    [model, setModel] = useState(""),
    [advanced, setAdvanced] = useState<string | null>(null),
    [confirm, setConfirm] = useState<null | "import" | "propagate">(null);
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    Promise.all([bridge.hints(), bridge.loadStore()])
      .then(([h, s]) => {
        if (alive) {
          const candidates = [...new Set([...h, ...(s.root ? [s.root] : [])])];
          setRoots(candidates);
          setRoot(h[0] || s.root || "");
          void Promise.all(
            candidates.map(async (path) => {
              try {
                const found = await bridge.discover(path);
                const count = found.profiles.reduce((n, p) => {
                  try {
                    const d = extract(
                      p.text === null ? {} : parseConfig(p.text),
                    );
                    validate(d);
                    return (
                      n +
                      Object.keys(d.providers).length +
                      d.custom_providers.length
                    );
                  } catch {
                    return n;
                  }
                }, 0);
                return [
                  path,
                  `${found.profiles.length} profiles · ${count} live overrides/endpoints (read-only)`,
                ] as const;
              } catch {
                return [path, "Unavailable; open to see the error"] as const;
              }
            }),
          ).then((entries) => {
            if (alive) setRootSummaries(Object.fromEntries(entries));
          });
        }
      })
      .catch(() => {
        if (alive)
          setError(
            "Unable to open the CCSW store. Hermes has not been modified.",
          );
      });
    return () => {
      alive = false;
    };
  }, [bridge]);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      tick((x) => x + 1);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : typeof e === "string"
            ? e
            : "Operation failed. Check file permissions and backups.",
      );
    } finally {
      setBusy(false);
    }
  };
  const select = (path: string) => {
    if (dirty) {
      setError(
        "Save your configuration before changing the profile, root or scope.",
      );
      return;
    }
    setProfile(path);
    setScope(path);
    setRoute("native:nous");
    setModel("");
    setNewId("");
    setNotice("");
    setError("");
    setDraft(structuredClone(manager!.store.snapshots[path]));
    setAdvanced(null);
    setResults([]);
  };
  const change = (d: Desired) => {
    if (d.custom_providers.length !== draft?.custom_providers.length)
      setRoute("native:nous");
    setDraft(d);
    setDirty(true);
    setError("");
    setNotice("");
    setResults([]);
  };
  const loadDraft = () => {
    setDraft(structuredClone(manager!.store.snapshots[profile]));
    setDirty(false);
    setAdvanced(null);
  };
  const targets =
    manager?.profiles.filter((p) => scope === "all" || p.path === scope) ?? [];
  const options = [
    ...new Set([
      ...catalog.providers.map((p) => p.id),
      ...Object.keys(draft?.providers ?? {}),
    ]),
  ];
  let liveSummary: Desired | null = null;
  try {
    const p = manager?.profiles.find((p) => p.path === profile);
    if (p) {
      liveSummary = extract(p.text === null ? {} : parseConfig(p.text));
      validate(liveSummary);
    }
  } catch {
    liveSummary = null;
  }
  void revision;
  return (
    <div className="shell">
      <header>
        <div>
          <div className="eyebrow">HERMES PROVIDER MANAGER · INDEPENDENT</div>
          <h1>CCSW Tuan V1</h1>
          <p>
            Your saved configuration is the source of truth. Restore it in one
            click after a Hermes update.
          </p>
        </div>
        <span className="badge">v{version} · Hermes only</span>
      </header>
      {!bridge && (
        <div className="warning">
          Open the desktop app to read or edit real configuration files. This
          web preview only shows the interface and does not simulate syncing.
        </div>
      )}
      <section className="rootbar">
        <label className="field grow">
          Hermes root (or the profile's HERMES_HOME)
          <input
            aria-label="Hermes root"
            list="roots"
            value={root}
            disabled={busy || !!syncPreview || !bridge}
            onChange={(e) => setRoot(e.target.value)}
          />
          <datalist id="roots">
            {roots.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        <button
          disabled={busy || !!syncPreview || !manager}
          onClick={() =>
            run(async () => {
              if (dirty)
                throw new Error(
                  "Save your configuration before changing the root.",
                );
              await manager!.open(root);
              const foundCatalog = await bridge!
                .catalog?.(manager!.root)
                .catch(() => bundledCatalog);
              setCatalog(
                foundCatalog?.providers.length ? foundCatalog : bundledCatalog,
              );
              setRoot(manager!.root);
              const p = manager!.profiles[0];
              setProfile(p.path);
              setScope(p.path);
              setRoute("native:nous");
              setModel("");
              setNewId("");
              setSearch("");
              setResults([]);
              setDraft(structuredClone(manager!.store.snapshots[p.path]));
              setDirty(false);
              setAdvanced(null);
              setNotice(
                "Root opened. Imported into the CCSW store only; Hermes has not been modified.",
              );
            })
          }
        >
          Open Hermes root
        </button>
      </section>
      <div aria-label="Detected Hermes roots">
        {roots.map((path) => (
          <div key={path}>
            <button
              disabled={busy || dirty || !!syncPreview}
              aria-label={`Use root ${path}`}
              onClick={() => setRoot(path)}
            >
              {path}
            </button>
            <span>{rootSummaries[path] || "Checking read-only..."}</span>
          </div>
        ))}
      </div>
      <p className="hint">
        Click Open to confirm the root. Only recognized Hermes directories are
        accepted; guessed paths are never created. No configuration is written
        at startup. auth.json, .env and memories are never copied.
      </p>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="success">
          {notice}
        </div>
      )}
      {draft && manager && (
        <div className="workspace">
          <aside>
            <h2>Profiles & sync scope</h2>
            <label className="field">
              Managed profile
              <select
                aria-label="Managed profile"
                disabled={busy || !!syncPreview}
                value={profile}
                onChange={(e) => select(e.target.value)}
              >
                {manager.profiles.map((p) => (
                  <option key={p.path} value={p.path}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Sync scope
              <select
                aria-label="Sync scope"
                disabled={busy || !!syncPreview}
                value={scope}
                onChange={(e) => {
                  if (dirty) {
                    setError(
                      "Save your configuration before changing the scope.",
                    );
                    return;
                  }
                  setScope(e.target.value);
                }}
              >
                <option value={profile}>Selected profile only</option>
                <option value="all">All discovered profiles</option>
              </select>
            </label>
            <p className="hint">
              All profiles restores EACH profile's own saved configuration; it
              does not copy the selected profile to the others.
            </p>
            <h3>Write targets</h3>
            <ul className="targets">
              {targets.map((p) => (
                <li key={p.path}>
                  <strong>{p.name}</strong>
                  <span
                    className={
                      "drift " +
                      (manager.status(p) === "drift" ? "changed" : "")
                    }
                  >
                    {manager.status(p)}
                  </span>
                  <code>{p.path}</code>
                </li>
              ))}
            </ul>
            <button
              disabled={busy || dirty || !!syncPreview || root !== manager.root}
              className="primary wide"
              onClick={() =>
                run(async () => {
                  setAllowEmpty(false);
                  setResults([]);
                  setSyncPreview(await manager.preview(scope));
                })
              }
            >
              Restore / Sync in one click
            </button>
            <p className="warning small">
              Sync REPLACES providers, custom_providers, model and
              fallback_providers, and removes legacy fallback_model. Providers
              removed from the saved configuration are removed from Hermes.
              Other settings are preserved. Each file is backed up before
              writing.
            </p>
            <button
              disabled={busy || dirty || !!syncPreview}
              onClick={() =>
                run(async () => {
                  await manager.refresh();
                  setNotice(
                    "Hermes state refreshed. Your saved configuration is unchanged.",
                  );
                })
              }
            >
              Check for drift
            </button>
            <hr />
            <button
              disabled={busy || dirty || !!syncPreview}
              onClick={() => setConfirm("import")}
            >
              Reimport from Hermes (replace saved configuration)
            </button>
            <button
              disabled={
                busy || dirty || !!syncPreview || manager.profiles.length < 2
              }
              onClick={() => setConfirm("propagate")}
            >
              Apply this configuration to all profiles...
            </button>
            <p className="hint">
              Applying to all profiles is separate from syncing. It replaces
              target snapshots without credentials, key_env, key_cmd, headers or
              embedded ${"{VAR}"} strings. Pure environment-variable endpoint
              references are preserved. Hermes is not modified until you sync.
            </p>
          </aside>
          <main>
            <fieldset
              disabled={busy || !!syncPreview}
              style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
            >
              <div className="toolbar">
                <div>
                  <h2>
                    Desired configuration ·{" "}
                    {manager.profiles.find((p) => p.path === profile)?.name}
                  </h2>
                  <span className="hint">
                    {dirty
                      ? "Unsaved changes"
                      : "Saved in the independent CCSW store"}
                  </span>
                </div>
                <div>
                  <button disabled={busy || !dirty} onClick={loadDraft}>
                    Discard changes
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !dirty}
                    onClick={() =>
                      run(async () => {
                        await manager.save(profile, draft);
                        setDirty(false);
                        setNotice(
                          "Configuration saved. Hermes has not been modified.",
                        );
                      })
                    }
                  >
                    Save configuration
                  </button>
                </div>
              </div>
              <section aria-label="Live and saved configuration">
                <p>
                  Opened root: <code>{manager.root}</code>
                </p>
                {manager.profiles.some(
                  (p) => p.path === profile && manager.status(p) === "drift",
                ) && (
                  <p className="warning">
                    Saved configuration differs from live Hermes. Sync will
                    replace live managed settings with the saved configuration.
                    Check both summaries, or explicitly reimport live settings.
                  </p>
                )}
                <ConfigurationSummary
                  label="Saved configuration summary"
                  value={manager.store.snapshots[profile]}
                />
                <ConfigurationSummary
                  label="Live Hermes summary"
                  value={liveSummary}
                />
                <p className="hint">
                  Live view is read-only, refreshed on open or Check for drift.
                  It does not verify authentication, environment variables or
                  runtime model resolution.
                </p>
              </section>
              <section>
                <h2>Available Hermes providers</h2>
                <p>
                  {catalog.providers.length} available providers ·{" "}
                  {Object.keys(draft.providers).length}{" "}
                  {dirty ? "draft" : "saved"} native overrides ·{" "}
                  {draft.custom_providers.length} {dirty ? "draft" : "saved"}{" "}
                  custom endpoints
                </p>
                <p className="hint">
                  {catalog.source}. Available does not mean authenticated or
                  configured. Selecting a route never creates an override.
                </p>
                <Field
                  label="Search available providers"
                  value={search}
                  onChange={setSearch}
                />
                <ul
                  className="targets"
                  aria-label="Available provider catalog"
                  style={{ maxHeight: 360, overflowY: "auto" }}
                >
                  {catalog.providers
                    .filter((p) =>
                      `${p.id} ${p.name}`
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                    )
                    .map((p) => (
                      <li key={p.id}>
                        <strong>{p.name}</strong> <code>{p.id}</code>
                        <span>
                          {Object.hasOwn(draft.providers, p.id)
                            ? `${dirty ? "Draft" : "Saved"} override configured`
                            : "Built-in available; no override in draft"}
                        </span>
                        <button
                          aria-label={`Select ${p.id}`}
                          onClick={() => setRoute(`native:${p.id}`)}
                        >
                          Select route
                        </button>
                        <button
                          aria-label={`Configure override ${p.id}`}
                          disabled={Object.hasOwn(draft.providers, p.id)}
                          onClick={() =>
                            change({
                              ...draft,
                              providers: { ...draft.providers, [p.id]: {} },
                            })
                          }
                        >
                          Configure optional override
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
              <section>
                <h2>Native providers (providers dictionary)</h2>
                <p className="hint">
                  Edit or remove dictionary entries while preserving original
                  IDs and unknown fields. Hermes still manages OAuth. Removing
                  an override does not disable the built-in Hermes provider.
                </p>
                {Object.entries(draft.providers).map(([id, p]) => (
                  <article key={id}>
                    <div className="cardhead">
                      <h3>{id}</h3>
                      <button
                        className="danger"
                        aria-label={`Remove native override ${id}`}
                        onClick={() => change(removeNative(draft, id))}
                      >
                        Remove override
                      </button>
                    </div>
                    <RouteFields
                      prefix={id}
                      value={p}
                      onChange={(v) =>
                        change({
                          ...draft,
                          providers: { ...draft.providers, [id]: v },
                        })
                      }
                    />
                  </article>
                ))}
                <div className="inline">
                  <input
                    aria-label="New native provider ID"
                    placeholder="New native provider ID, e.g. openai-codex"
                    value={newId}
                    onChange={(e) => setNewId(e.target.value)}
                  />
                  <button
                    onClick={() => {
                      if (
                        !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(newId) ||
                        Object.hasOwn(draft.providers, newId)
                      ) {
                        setError("Provider ID is invalid or already exists.");
                        return;
                      }
                      change({
                        ...draft,
                        providers: { ...draft.providers, [newId]: {} },
                      });
                      setNewId("");
                    }}
                  >
                    Add native provider
                  </button>
                </div>
              </section>
              <section>
                <h2>Custom endpoints (custom_providers)</h2>
                {draft.custom_providers.map((p, i) => (
                  <article key={i}>
                    <div className="cardhead">
                      <Field
                        label={`Endpoint ${i + 1} name`}
                        value={p.name}
                        onChange={(s) =>
                          change({
                            ...draft,
                            custom_providers: draft.custom_providers.map(
                              (x, j) =>
                                j === i ? editRoute(x, { name: s }) : x,
                            ),
                          })
                        }
                      />
                      <button
                        className="danger"
                        onClick={() =>
                          change({
                            ...draft,
                            custom_providers: draft.custom_providers.filter(
                              (_, j) => j !== i,
                            ),
                          })
                        }
                      >
                        Remove endpoint {i + 1}
                      </button>
                    </div>
                    <RouteFields
                      prefix={`Endpoint ${i + 1}`}
                      value={p}
                      onChange={(v) =>
                        change({
                          ...draft,
                          custom_providers: draft.custom_providers.map(
                            (x, j) => (i === j ? v : x),
                          ),
                        })
                      }
                    />
                  </article>
                ))}
                <button
                  onClick={() =>
                    change({
                      ...draft,
                      custom_providers: [
                        ...draft.custom_providers,
                        {
                          name: "New endpoint",
                          base_url: "http://localhost:1234/v1",
                          api_mode: "chat_completions",
                        },
                      ],
                    })
                  }
                >
                  Add endpoint
                </button>
                <p className="hint">
                  Changing an endpoint or identity clears old credentials,
                  including headers and key_cmd. Enter a new key_env afterward.
                  Do not enter API keys here; use Hermes to set variables in
                  .env.
                </p>
              </section>
              <section>
                <h2>Primary model & ordered fallbacks</h2>
                <div className="inline">
                  <label className="field grow">
                    Select route
                    <select
                      aria-label="Select route"
                      value={route}
                      onChange={(e) => setRoute(e.target.value)}
                    >
                      {options.map((id) => (
                        <option key={id} value={`native:${id}`}>
                          {id} · native
                        </option>
                      ))}
                      {draft.custom_providers.map((p, i) => (
                        <option key={i} value={`custom:${i}`}>
                          {p.name} · custom
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field label="Model ID" value={model} onChange={setModel} />
                  <button
                    onClick={() => {
                      if (!model.trim()) {
                        setError("Enter a model ID.");
                        return;
                      }
                      const r = routeFor(draft, route, model);
                      const primary: Obj = { ...r, default: r.model };
                      delete primary.model;
                      change({ ...draft, model: primary });
                    }}
                  >
                    Set primary model
                  </button>
                  <button
                    onClick={() => {
                      if (!model.trim()) {
                        setError("Enter a model ID.");
                        return;
                      }
                      change({
                        ...draft,
                        fallback_providers: [
                          ...draft.fallback_providers,
                          routeFor(draft, route, model),
                        ],
                      });
                    }}
                  >
                    Add fallback
                  </button>
                </div>
                <article>
                  <h3>Primary</h3>
                  {typeof draft.model === "string" ? (
                    <>
                      <Field
                        label="Primary model (string / empty sentinel)"
                        value={draft.model}
                        onChange={(s) => change({ ...draft, model: s })}
                      />
                      <button
                        onClick={() =>
                          change({
                            ...draft,
                            model: { provider: "nous", default: draft.model },
                          })
                        }
                      >
                        Edit route details
                      </button>
                    </>
                  ) : (
                    <RouteFields
                      prefix="Primary"
                      value={draft.model}
                      model
                      onChange={(v) => change({ ...draft, model: v })}
                    />
                  )}
                </article>
                {draft.fallback_providers.map((p, i) => (
                  <article key={i}>
                    <div className="cardhead">
                      <h3>Fallback #{i + 1}</h3>
                      <div>
                        <button
                          disabled={!i}
                          aria-label={`Move fallback ${i + 1} up`}
                          onClick={() => {
                            const a = [...draft.fallback_providers];
                            [a[i - 1], a[i]] = [a[i], a[i - 1]];
                            change({ ...draft, fallback_providers: a });
                          }}
                        >
                          ↑
                        </button>
                        <button
                          disabled={i === draft.fallback_providers.length - 1}
                          aria-label={`Move fallback ${i + 1} down`}
                          onClick={() => {
                            const a = [...draft.fallback_providers];
                            [a[i + 1], a[i]] = [a[i], a[i + 1]];
                            change({ ...draft, fallback_providers: a });
                          }}
                        >
                          ↓
                        </button>
                        <button
                          className="danger"
                          onClick={() =>
                            change({
                              ...draft,
                              fallback_providers:
                                draft.fallback_providers.filter(
                                  (_, j) => i !== j,
                                ),
                            })
                          }
                        >
                          Remove fallback {i + 1}
                        </button>
                      </div>
                    </div>
                    <RouteFields
                      prefix={`Fallback ${i + 1}`}
                      value={p}
                      model
                      onChange={(v) =>
                        change({
                          ...draft,
                          fallback_providers: draft.fallback_providers.map(
                            (x, j) => (i === j ? v : x),
                          ),
                        })
                      }
                    />
                  </article>
                ))}
              </section>
              <section>
                <h2>Advanced JSON · preserves unknown fields</h2>
                <p className="hint">
                  Credentials are hidden and are never displayed or logged. Keep
                  placeholders to preserve them on unchanged routes. When
                  changing a route, remove old placeholders and set a new
                  key_env. JSON contains only managed settings.
                </p>
                <button
                  onClick={() =>
                    setAdvanced(JSON.stringify(redact(draft), null, 2))
                  }
                >
                  Open redacted JSON
                </button>
                {advanced !== null && (
                  <>
                    <textarea
                      aria-label="Advanced JSON"
                      value={advanced}
                      spellCheck={false}
                      onChange={(e) => setAdvanced(e.target.value)}
                    />
                    <button
                      onClick={() => {
                        try {
                          let v;
                          try {
                            v = JSON.parse(advanced);
                          } catch {
                            throw new Error("Invalid JSON.");
                          }
                          const restored = restoreSecrets(v, draft);
                          const keys = Object.keys(restored);
                          if (
                            keys.some(
                              (k) =>
                                ![
                                  "providers",
                                  "custom_providers",
                                  "model",
                                  "fallback_providers",
                                ].includes(k),
                            )
                          )
                            throw new Error(
                              "JSON contains settings outside the managed scope.",
                            );
                          validate(restored);
                          change(restored);
                          setAdvanced(null);
                        } catch (e) {
                          setError(
                            e instanceof Error ? e.message : "Invalid JSON.",
                          );
                        }
                      }}
                    >
                      Apply JSON to draft
                    </button>
                  </>
                )}
              </section>
            </fieldset>
          </main>
        </div>
      )}
      {results.length > 0 && (
        <section>
          <h2>Results by file</h2>
          <ul className="results">
            {results.map((r) => (
              <li key={r.path}>
                <code>{r.path}</code>
                <strong>{r.status}</strong>
                {r.backup && <small>Backup: {r.backup}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {syncPreview && (
        <div className="overlay">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Hermes sync"
          >
            <h2>Review changes before writing Hermes</h2>
            <p>
              Root: <code>{syncPreview.root}</code>
            </p>
            <p>
              Each target receives its own saved snapshot. Managed settings are
              replaced, not merged. Other settings are preserved; changed files
              are backed up. No credentials or auth files are copied between
              profiles.
            </p>
            <ul>
              {syncPreview.targets.map((p) => (
                <li key={p.path}>
                  <code>{p.path}</code>
                  <p>
                    Deletions: {p.native} native overrides · {p.custom} custom
                    endpoints · {p.fallbacks} fallback routes · {p.primary}{" "}
                    primary model · {p.legacy} legacy fallback_model keys
                  </p>
                  {p.empty && (
                    <strong>Empty saved managed configuration</strong>
                  )}
                </li>
              ))}
            </ul>
            {syncPreview.targets.some(
              (p) =>
                p.empty &&
                p.native + p.custom + p.fallbacks + p.primary + p.legacy > 0,
            ) && (
              <label>
                <input
                  type="checkbox"
                  checked={allowEmpty}
                  disabled={busy}
                  onChange={(e) => setAllowEmpty(e.target.checked)}
                />
                I understand the empty saved configuration will remove live
                managed settings
              </label>
            )}
            <button disabled={busy} onClick={() => setSyncPreview(null)}>
              Cancel sync
            </button>
            <button
              className="danger"
              disabled={
                busy ||
                (!allowEmpty &&
                  syncPreview.targets.some(
                    (p) =>
                      p.empty &&
                      p.native + p.custom + p.fallbacks + p.primary + p.legacy >
                        0,
                  ))
              }
              onClick={() =>
                run(async () => {
                  try {
                    const r = await manager!.sync(
                      syncPreview.scope,
                      syncPreview,
                    );
                    setResults(r);
                    setNotice(
                      r.every((x) =>
                        ["written", "unchanged"].includes(x.status),
                      )
                        ? "Sync complete. Each file has been read back."
                        : "Sync incomplete. Review each profile's results and backups.",
                    );
                  } finally {
                    setSyncPreview(null);
                  }
                })
              }
            >
              Confirm write to Hermes
            </button>
          </section>
        </div>
      )}
      {confirm && (
        <div className="overlay">
          <section role="dialog" aria-modal="true" aria-label="Confirm action">
            <h2>
              {confirm === "import"
                ? "Replace saved configuration?"
                : "Apply to all profiles?"}
            </h2>
            <p>
              {confirm === "import"
                ? "Replace this profile's saved configuration with its current Hermes configuration. Only the CCSW store changes; Hermes is not modified."
                : "REPLACE provider, model and fallback settings in other profiles' saved configurations. Credentials, headers, key_env, key_cmd and embedded ${VAR} strings are not copied. Pure environment-variable endpoint references are preserved. Configure credential references separately for each target. .env and auth.json are never copied. Hermes is not modified until you sync."}
            </p>
            <ul>
              {(confirm === "import"
                ? manager?.profiles.filter((p) => p.path === profile)
                : manager?.profiles.filter((p) => p.path !== profile)
              )?.map((p) => (
                <li key={p.path}>
                  <code>{p.path}</code>
                </li>
              ))}
            </ul>
            <button onClick={() => setConfirm(null)}>Cancel</button>
            <button
              className="danger"
              onClick={() =>
                run(async () => {
                  if (confirm === "import") {
                    await manager!.importLive(profile);
                  } else {
                    await manager!.propagate(profile);
                  }
                  loadDraft();
                  setConfirm(null);
                  setNotice(
                    "CCSW store updated. Hermes has not been modified.",
                  );
                })
              }
            >
              Confirm replacement
            </button>
          </section>
        </div>
      )}
      <footer>
        CCSW Tuan V1 · com.tuan.ccsw-hermes-v1 · MIT · Data and backups stay on
        this machine. No telemetry, proxy or OAuth sign-in.
      </footer>
    </div>
  );
}
