import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Provider } from "@/types";
import { isHermesBuiltinProviderId } from "@/config/hermesBuiltinProviderIds";
import { isHermesReadOnlyProvider } from "@/config/hermesProviderMeta";
import { hermesApi, type HermesFallbackEntry } from "@/lib/api/hermes";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export default function HermesFallbackDialog({
  open,
  onOpenChange,
  providers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  providers: Record<string, Provider>;
}) {
  const { t } = useTranslation();
  const text = (key: string, fallback: string) =>
    t(`hermes.fallback.${key}`, { defaultValue: fallback });
  const [entries, setEntries] = useState<HermesFallbackEntry[]>([]);
  const [configPath, setConfigPath] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setConfigPath("");
    setEntries([]);
    hermesApi
      .getFallbackConfig()
      .then((loaded) => {
        if (!cancelled) {
          setConfigPath(loaded.configPath);
          setEntries(loaded.entries);
        }
      })
      .catch(() => {
        if (!cancelled)
          setError(
            text(
              "loadError",
              "Could not load fallback configuration. Close and reopen to retry.",
            ),
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Translation changes must not discard an unsaved chain.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const update = (index: number, patch: Partial<HermesFallbackEntry>) =>
    setEntries((current) =>
      current.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
    );
  const selectProvider = (index: number, id: string) => {
    const saved = providers[id]?.settingsConfig;
    if (!saved) return;
    setEntries((current) =>
      current.map((entry, i) => {
        if (i !== index) return entry;
        const next = { ...entry };
        for (const key of ["base_url", "api_key", "key_env", "api_mode"])
          delete next[key];
        // Dict cards carry their routing identity in provider_key, not their
        // display name. Custom-list cards remain explicit custom endpoints,
        // even when their name happens to match a built-in provider.
        const providerKey = saved.provider_key ?? saved.name ?? id;
        next.provider =
          isHermesReadOnlyProvider(saved) &&
          typeof providerKey === "string" &&
          isHermesBuiltinProviderId(providerKey)
            ? providerKey.trim().toLowerCase().replace(/ /g, "-")
            : "custom";
        next.model = saved.models?.[0]?.id || saved.model || "";
        if (saved.base_url) next.base_url = saved.base_url;
        if (saved.key_env) next.key_env = saved.key_env;
        else if (saved.api_key) next.api_key = saved.api_key;
        if (saved.api_mode) next.api_mode = saved.api_mode;
        return next;
      }),
    );
  };
  const move = (index: number, offset: number) =>
    setEntries((current) => {
      const next = [...current];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  const save = async () => {
    setPending(true);
    setError("");
    try {
      await hermesApi.setFallbackConfig(configPath, entries);
      onOpenChange(false);
    } catch {
      setError(
        text(
          "saveError",
          "Could not save fallback configuration. Check the selected config target and reopen to retry.",
        ),
      );
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) onOpenChange(value);
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{text("title", "Fallback chain")}</DialogTitle>
          <DialogDescription>
            {text(
              "description",
              "Hermes tries these providers in order after the primary model fails. An empty chain disables fallback. Applies to new Hermes sessions.",
            )}
          </DialogDescription>
          {configPath && (
            <p className="break-all text-xs text-fg-2">{configPath}</p>
          )}
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto px-6 space-y-4">
          {loading && <p role="status">{text("loading", "Loading…")}</p>}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <fieldset
            disabled={loading || pending || !configPath}
            className="space-y-4"
          >
            {entries.map((entry, index) => (
              <div
                key={index}
                className="rounded-lg border border-border p-3 space-y-2"
              >
                <p className="text-sm font-medium">
                  {index + 1}. {entry.provider}
                </p>
                <label className="block text-sm">
                  {text("savedProvider", "Saved provider")} {index + 1}
                  <select
                    className={`${fieldClass} h-9`}
                    aria-label={`${text("savedProvider", "Saved provider")} ${index + 1}`}
                    value=""
                    onChange={(event) =>
                      selectProvider(index, event.target.value)
                    }
                  >
                    <option value="">
                      {text("manual", "Manual provider / choose saved…")}
                    </option>
                    {Object.values(providers).map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  {text("provider", "Provider")} {index + 1}
                  <input
                    className={`${fieldClass} h-9`}
                    aria-label={`${text("provider", "Provider")} ${index + 1}`}
                    value={entry.provider}
                    onChange={(event) =>
                      setEntries((current) =>
                        current.map((item, i) => {
                          if (i !== index) return item;
                          const next: HermesFallbackEntry = {
                            ...item,
                            provider: event.target.value,
                          };
                          for (const key of [
                            "base_url",
                            "key_env",
                            "api_key",
                            "api_mode",
                          ])
                            delete next[key];
                          return next;
                        }),
                      )
                    }
                  />
                </label>
                <label className="block text-sm">
                  {text("model", "Model")} {index + 1}
                  <input
                    className={`${fieldClass} h-9`}
                    aria-label={`${text("model", "Model")} ${index + 1}`}
                    value={entry.model}
                    onChange={(event) =>
                      update(index, { model: event.target.value })
                    }
                  />
                </label>
                {(
                  [
                    ["base_url", "baseUrl", "Base URL"],
                    ["key_env", "keyEnv", "Key environment variable"],
                  ] as const
                ).map(([field, key, label]) => (
                  <label key={field} className="block text-sm">
                    {text(key, label)} {index + 1}
                    <input
                      className={`${fieldClass} h-9`}
                      aria-label={`${text(key, label)} ${index + 1}`}
                      value={entry[field] ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        setEntries((current) =>
                          current.map((item, i) => {
                            if (i !== index) return item;
                            const next = { ...item };
                            if (value) next[field] = value;
                            else delete next[field];
                            if (field === "base_url") {
                              delete next.api_key;
                              delete next.key_env;
                            } else if (value) delete next.api_key;
                            return next;
                          }),
                        );
                      }}
                    />
                  </label>
                ))}
                {entry.api_key && (
                  <p className="text-xs text-fg-2">
                    {text(
                      "storedKey",
                      "Stored API key preserved (hidden). Set a key environment variable to replace it.",
                    )}
                  </p>
                )}
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    disabled={index === 0}
                    aria-label={`${text("up", "Move up")} ${index + 1}`}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </Button>
                  <Button
                    variant="outline"
                    disabled={index === entries.length - 1}
                    aria-label={`${text("down", "Move down")} ${index + 1}`}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </Button>
                  <Button
                    variant="outline"
                    aria-label={`${text("remove", "Remove")} ${index + 1}`}
                    onClick={() =>
                      setEntries((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                  >
                    {text("remove", "Remove")}
                  </Button>
                </div>
              </div>
            ))}
            <Button
              variant="outline"
              onClick={() =>
                setEntries((current) => [
                  ...current,
                  { provider: "", model: "" },
                ])
              }
            >
              {text("add", "Add fallback")}
            </Button>
          </fieldset>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            {text("cancel", "Cancel")}
          </Button>
          <Button
            disabled={
              loading ||
              pending ||
              !configPath ||
              entries.some(
                (entry) =>
                  !entry.provider.trim() ||
                  !entry.model.trim() ||
                  (entry.provider === "custom" && !entry.base_url?.trim()),
              )
            }
            onClick={() => void save()}
          >
            {pending ? text("saving", "Saving…") : text("save", "Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
