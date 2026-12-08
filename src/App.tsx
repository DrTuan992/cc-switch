import { useState, useEffect, useMemo } from "react";
import { desktopBridge } from "./bridge";
import { Manager, type Bridge, type Result } from "./manager";
import {
  editRoute,
  removeNative,
  extract,
  object,
  redact,
  restoreSecrets,
  routeFor,
  validate,
  type Desired,
  type Obj,
} from "./domain";
import "./style.css";
const nativeIds = [
  "nous",
  "openai-codex",
  "anthropic",
  "openrouter",
  "openai-api",
  "gemini",
  "deepseek",
  "xai",
  "opencode-zen",
  "opencode-go",
  "minimax-oauth",
  "bedrock",
  "vertex",
  "custom",
];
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
        onChange={(s) => onChange(editRoute(value,{key_env:s}))}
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
          setRoots(h);
          setRoot(s.root || h[0] || "");
        }
      })
      .catch(() => {
        if (alive) setError("Khong the mo kho CCSW. Khong ghi Hermes.");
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
          : "Thao tac that bai; kiem tra quyen tep va backup.",
      );
    } finally {
      setBusy(false);
    }
  };
  const select = (path: string) => {
    if (dirty) {
      setError("Luu ban quan ly truoc khi doi profile/root/pham vi.");
      return;
    }
    setProfile(path);
    setScope(path);
    setDraft(structuredClone(manager!.store.snapshots[path]));
    setAdvanced(null);
    setResults([]);
  };
  const change = (d: Desired) => {
    setDraft(d);
    setDirty(true);
  };
  const loadDraft = () => {
    setDraft(structuredClone(manager!.store.snapshots[profile]));
    setDirty(false);
    setAdvanced(null);
  };
  const targets =
    manager?.profiles.filter((p) => scope === "all" || p.path === scope) ?? [];
  const options = [
    ...new Set([...nativeIds, ...Object.keys(draft?.providers ?? {})]),
  ];
  void revision;
  return (
    <div className="shell">
      <header>
        <div>
          <div className="eyebrow">HERMES PROVIDER MANAGER · DOC LAP</div>
          <h1>CCSW Tuan V1</h1>
          <p>
            Ban quan ly la nguon chuan. Hermes nang cap? Khoi phuc lai trong 1
            click.
          </p>
        </div>
        <span className="badge">v1.0 · Hermes only</span>
      </header>
      {!bridge && (
        <div className="warning">
          Mo bang ung dung desktop de doc/sua config that. Ban web chi xem giao
          dien, khong gia lap dong bo.
        </div>
      )}
      <section className="rootbar">
        <label className="field grow">
          Root Hermes (hoac HERMES_HOME cua profile)
          <input
            aria-label="Root Hermes"
            list="roots"
            value={root}
            disabled={busy || !bridge}
            onChange={(e) => setRoot(e.target.value)}
          />
          <datalist id="roots">
            {roots.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        <button
          disabled={busy || !manager}
          onClick={() =>
            run(async () => {
              if (dirty) throw new Error("Luu ban quan ly truoc khi doi root.");
              await manager!.open(root);
              setRoot(manager!.root);
              const p = manager!.profiles[0];
              setProfile(p.path);
              setScope(p.path);
              setDraft(structuredClone(manager!.store.snapshots[p.path]));
              setDirty(false);
              setAdvanced(null);
              setNotice("Da mo root. Chi nhap vao kho CCSW; chua ghi Hermes.");
            })
          }
        >
          Mo root Hermes
        </button>
      </section>
      <p className="hint">
        Nhan Mo de xac nhan root. Tu dong nhan dien identity Hermes, khong tao
        root doan. Khong ghi config khi khoi dong. auth.json, .env va memory
        khong bi sao chep.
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
            <h2>Profiles & pham vi</h2>
            <label className="field">
              Profile dang quan ly
              <select
                aria-label="Profile dang quan ly"
                disabled={busy}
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
              Pham vi dong bo
              <select
                aria-label="Pham vi dong bo"
                disabled={busy}
                value={scope}
                onChange={(e) => {
                  if (dirty) {
                    setError("Luu ban quan ly truoc khi doi pham vi.");
                    return;
                  }
                  setScope(e.target.value);
                }}
              >
                <option value={profile}>Chi profile dang chon</option>
                <option value="all">Tat ca profiles da phat hien</option>
              </select>
            </label>
            <p className="hint">
              Tat ca = khoi phuc ban rieng cua TUNG profile, khong nhan ban
              profile dang chon.
            </p>
            <h3>Dich ghi ro rang</h3>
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
              disabled={busy || dirty}
              className="primary wide"
              onClick={() =>
                run(async () => {
                  const r = await manager.sync(scope);
                  setResults(r);
                  setNotice(
                    r.every((x) => ["written", "unchanged"].includes(x.status))
                      ? "Dong bo hoan tat. Da doc lai tung tep."
                      : "Dong bo chua hoan tat. Xem ket qua tung profile va backup.",
                  );
                })
              }
            >
              Khoi phuc / Dong bo 1 click
            </button>
            <p className="warning small">
              Dong bo THAY THE cac muc providers, custom_providers, model,
              fallback_providers; xoa fallback_model cu. Provider da xoa trong
              ban quan ly se bi xoa khoi config. Giu nguyen cac muc khac. Backup
              rieng truoc khi ghi.
            </p>
            <button
              disabled={busy || dirty}
              onClick={() =>
                run(async () => {
                  await manager.refresh();
                  setNotice(
                    "Da doc lai trang thai Hermes, khong doi ban quan ly.",
                  );
                })
              }
            >
              Kiem tra drift
            </button>
            <hr />
            <button
              disabled={busy || dirty}
              onClick={() => setConfirm("import")}
            >
              Nhap lai tu Hermes (ghi de ban quan ly)
            </button>
            <button
              disabled={busy || dirty || manager.profiles.length < 2}
              onClick={() => setConfirm("propagate")}
            >
              Ap dung ban nay cho tat ca...
            </button>
            <p className="hint">
              Ap dung tat ca la thao tac rieng: chi tao ban quan ly dich, loai
              bo credentials, key_env, key_cmd, headers va ${"{VAR}"}. Khong
              dong bo ngay.
            </p>
          </aside>
          <main>
            <div className="toolbar">
              <div>
                <h2>
                  Cau hinh mong muon ·{" "}
                  {manager.profiles.find((p) => p.path === profile)?.name}
                </h2>
                <span className="hint">
                  {dirty
                    ? "Chua luu vao kho CCSW"
                    : "Da luu trong kho CCSW doc lap"}
                </span>
              </div>
              <div>
                <button disabled={busy || !dirty} onClick={loadDraft}>
                  Bo thay doi
                </button>
                <button
                  className="primary"
                  disabled={busy || !dirty}
                  onClick={() =>
                    run(async () => {
                      await manager.save(profile, draft);
                      setDirty(false);
                      setNotice("Da luu ban quan ly. Hermes chua thay doi.");
                    })
                  }
                >
                  Luu ban quan ly
                </button>
              </div>
            </div>
            <section>
              <h2>Provider native (providers dict)</h2>
              <p className="hint">
                Sua/xoa truc tiep dict, giu ID goc va thuoc tinh la. OAuth van
                do Hermes quan ly. Xoa override khong vo hieu provider built-in
                trong Hermes.
              </p>
              {Object.entries(draft.providers).map(([id, p]) => (
                <article key={id}>
                  <div className="cardhead">
                    <h3>{id}</h3>
                    <button
                      className="danger"
                      aria-label={`Xoa native ${id}`}
                      onClick={() => change(removeNative(draft, id))}
                    >
                      Xoa override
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
                  aria-label="ID native moi"
                  placeholder="ID native moi, vd openai-codex"
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                />
                <button
                  onClick={() => {
                    if (
                      !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(newId) ||
                      Object.hasOwn(draft.providers, newId)
                    ) {
                      setError("ID provider khong hop le hoac da ton tai.");
                      return;
                    }
                    change({
                      ...draft,
                      providers: { ...draft.providers, [newId]: {} },
                    });
                    setNewId("");
                  }}
                >
                  Them native
                </button>
              </div>
            </section>
            <section>
              <h2>Endpoint tuy chinh (custom_providers)</h2>
              {draft.custom_providers.map((p, i) => (
                <article key={i}>
                  <div className="cardhead">
                    <Field
                      label={`Ten endpoint ${i + 1}`}
                      value={p.name}
                      onChange={(s) =>
                        change({
                          ...draft,
                          custom_providers: draft.custom_providers.map(
                            (x, j) => (j === i ? editRoute(x, { name: s }) : x),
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
                      Xoa endpoint {i + 1}
                    </button>
                  </div>
                  <RouteFields
                    prefix={`Endpoint ${i + 1}`}
                    value={p}
                    onChange={(v) =>
                      change({
                        ...draft,
                        custom_providers: draft.custom_providers.map((x, j) =>
                          i === j ? v : x,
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
                        name: "Endpoint moi",
                        base_url: "http://localhost:1234/v1",
                        api_mode: "chat_completions",
                      },
                    ],
                  })
                }
              >
                Them endpoint
              </button>
              <p className="hint">
                Doi endpoint/identity se xoa credentials cu (ca
                headers/key_cmd). Nhap key_env moi sau khi doi. Khong nhap API
                key truc tiep; khai bao bien trong .env bang Hermes.
              </p>
            </section>
            <section>
              <h2>Model chinh & fallback co thu tu</h2>
              <div className="inline">
                <label className="field grow">
                  Chon route
                  <select
                    aria-label="Chon route"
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
                <Field
                  label="Model ID thu cong"
                  value={model}
                  onChange={setModel}
                />
                <button
                  onClick={() => {
                    if (!model.trim()) {
                      setError("Nhap model ID.");
                      return;
                    }
                    const r = routeFor(draft, route, model);
                    const primary: Obj = { ...r, default: r.model };
                    delete primary.model;
                    change({ ...draft, model: primary });
                  }}
                >
                  Dat model chinh
                </button>
                <button
                  onClick={() => {
                    if (!model.trim()) {
                      setError("Nhap model ID.");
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
                  Them fallback
                </button>
              </div>
              <article>
                <h3>Chinh</h3>
                {typeof draft.model === "string" ? (
                  <>
                    <Field
                      label="Model chinh (chuoi / sentinel rong)"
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
                      Sua route chi tiet
                    </button>
                  </>
                ) : (
                  <RouteFields
                    prefix="Chinh"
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
                        aria-label={`Len fallback ${i + 1}`}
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
                        aria-label={`Xuong fallback ${i + 1}`}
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
                            fallback_providers: draft.fallback_providers.filter(
                              (_, j) => i !== j,
                            ),
                          })
                        }
                      >
                        Xoa fallback {i + 1}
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
              <h2>JSON nang cao · bao toan truong la</h2>
              <p className="hint">
                Credentials bi an, khong hien/log. Giu placeholder de bao toan
                khi khong doi route. Doi route phai xoa placeholder cu va khai
                bao key_env moi. JSON chi bao gom cac muc quan ly.
              </p>
              <button
                onClick={() =>
                  setAdvanced(JSON.stringify(redact(draft), null, 2))
                }
              >
                Mo JSON an bi mat
              </button>
              {advanced !== null && (
                <>
                  <textarea
                    aria-label="JSON nang cao"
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
                          throw new Error("JSON khong hop le.");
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
                          throw new Error("JSON co muc ngoai pham vi.");
                        validate(restored);
                        change(restored);
                        setAdvanced(null);
                      } catch (e) {
                        setError(
                          e instanceof Error ? e.message : "JSON khong hop le.",
                        );
                      }
                    }}
                  >
                    Ap dung JSON vao ban nhap
                  </button>
                </>
              )}
            </section>
          </main>
        </div>
      )}
      {results.length > 0 && (
        <section>
          <h2>Ket qua tung tep</h2>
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
      {confirm && (
        <div className="overlay">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Xac nhan thao tac"
          >
            <h2>
              {confirm === "import"
                ? "Thay the ban quan ly?"
                : "Ap dung cho tat ca profiles?"}
            </h2>
            <p>
              {confirm === "import"
                ? "Ban mong muon hien tai cua profile nay se duoc thay bang config Hermes dang co. Chi kho CCSW thay doi; khong ghi Hermes."
                : "THAY THE provider/model/fallback trong ban quan ly cua cac profile khac. Khong sao chep bat ky credentials, headers, key_env, key_cmd hay ${VAR}. Can cau hinh tham chieu key rieng o moi dich. Khong sao chep .env/auth.json. Hermes chua thay doi cho den khi dong bo."}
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
            <button onClick={() => setConfirm(null)}>Huy</button>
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
                  setNotice("Da cap nhat kho CCSW. Chua ghi Hermes.");
                })
              }
            >
              Xac nhan thay the
            </button>
          </section>
        </div>
      )}
      <footer>
        CCSW Tuan V1 · com.tuan.ccsw-hermes-v1 · MIT · Du lieu va backup chi luu
        tren may nay. Khong co telemetry, proxy hay dang nhap OAuth.
      </footer>
    </div>
  );
}
