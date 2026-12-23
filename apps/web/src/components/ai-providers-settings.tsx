"use client";

// Settings > Integrations & keys > AI providers (server operators only): the
// server's AI keys, custom providers (anything that speaks OpenAI's chat
// API), the model for each job, and which models households may pick. The
// rules live in core ai-providers.ts; this panel only edits the settings.
// Native twin: apps/mobile/src/features/settings/panels/ai-providers-settings.tsx.

import { api } from "@/lib/api-client";
import { Cpu, Loader2, Plus, Trash2 } from "@/components/ui/icons";
import {
  AI_FEATURES,
  aiModelPickerOptions,
  aiModelPriceLine,
  modelsForFeature,
  useAiProviders,
  withCustomProviderPhotos,
  withCustomProviderStream,
  withDefault,
  withOfferedAll,
  withOfferedToggled,
  withoutCustomProvider,
  withoutExtraModel,
} from "@homeup/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchablePicker } from "@/components/ui/searchable-picker";
import { Switch } from "@/components/ui/switch";
import { SettingsCheckbox, SettingsChoiceRow, SettingsInset, SettingsLabel, SettingsPanel } from "@/components/settings-panel";
import { cn } from "@/lib/utils";

function StatusWord({ isSet }: { isSet: boolean }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium", isSet ? "text-success" : "text-muted-foreground")}>
      {isSet && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {isSet ? "Key set" : "No key"}
    </span>
  );
}

export function AiProvidersSettings() {
  const ai = useAiProviders(api);
  const { status, ready, save, custom, extra } = ai;
  if (!status) return null;
  const { settings } = status;

  return (
    <SettingsPanel
      icon={Cpu}
      title="AI providers"
      description="The AI services this server uses, the model for each job, and the models households can choose. Keys work from the next request."
    >
      <div className="space-y-2">
        <SettingsLabel>Providers</SettingsLabel>
        <SettingsInset>
          {status.providers.map((p) => {
            const key = ai.key(p.id);
            return (
            <div key={p.id} className="space-y-2 px-3.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{p.label}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.builtIn ? (
                      <a href={p.keyUrl ?? undefined} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                        Get a key
                      </a>
                    ) : (
                      p.baseURL
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <StatusWord isSet={p.isSet} />
                  {!p.builtIn && (
                    <button
                      type="button"
                      aria-label={`Remove ${p.label}`}
                      onClick={() => save((s) => withoutCustomProvider(s, p.id))}
                      className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="password"
                  className="h-9"
                  aria-label={`${p.label} key`}
                  placeholder={p.builtIn ? "Paste a new key" : "Key, if the server needs one"}
                  value={key.draft}
                  onChange={(e) => key.type(e.target.value)}
                  disabled={key.busy}
                />
                <Button
                  size="lg"
                  variant={key.draft.trim() ? "default" : "outline"}
                  disabled={!key.canSave}
                  onClick={key.save}
                >
                  {key.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                </Button>
              </div>
              {!p.builtIn && (
                <>
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm">Stream replies</p>
                    <p className="text-xs text-muted-foreground">Show answers as they&apos;re written. Turn off if this server can&apos;t stream.</p>
                  </div>
                  <Switch
                    label={`Stream replies from ${p.label}`}
                    checked={settings.custom.find((c) => c.id === p.id)?.stream !== false}
                    disabled={ai.saving}
                    onChange={(on) => save((s) => withCustomProviderStream(s, p.id, on))}
                  />
                </div>
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm">Reads photos</p>
                    <p className="text-xs text-muted-foreground">Lets people send photos in Assistant chats. Turn on only if its models can look at images.</p>
                  </div>
                  <Switch
                    label={`${p.label} reads photos`}
                    checked={settings.custom.find((c) => c.id === p.id)?.photos === true}
                    disabled={ai.saving}
                    onChange={(on) => save((s) => withCustomProviderPhotos(s, p.id, on))}
                  />
                </div>
                </>
              )}
            </div>
            );
          })}
        </SettingsInset>

        {ai.adding ? (
          <SettingsInset className="space-y-2 p-3.5">
            <p className="text-sm font-medium">Custom provider</p>
            <p className="text-xs text-muted-foreground">Any server that speaks OpenAI&apos;s chat API, such as Ollama, LM Studio or a company gateway.</p>
            <Input placeholder="Name, e.g. Home Ollama" value={custom.label} onChange={(e) => ai.setCustom({ label: e.target.value })} />
            <Input placeholder="Address, e.g. http://ollama:11434/v1" value={custom.baseURL} onChange={(e) => ai.setCustom({ baseURL: e.target.value })} />
            <Input type="password" placeholder="Key (optional)" value={custom.key} onChange={(e) => ai.setCustom({ key: e.target.value })} />
            <Input placeholder="Models, e.g. qwen3:14b, llama3.1:8b" value={custom.models} onChange={(e) => ai.setCustom({ models: e.target.value })} />
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="lg" onClick={() => ai.setAdding(false)}>
                Cancel
              </Button>
              <Button size="lg" disabled={ai.addingCustom} onClick={() => void ai.addCustom()}>
                Add provider
              </Button>
            </div>
          </SettingsInset>
        ) : (
          <Button variant="ghost" size="lg" className="w-full justify-start" onClick={() => ai.setAdding(true)}>
            <Plus className="h-4 w-4" /> Add a custom provider
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <SettingsLabel>Model for each job</SettingsLabel>
        <SettingsInset>
          {AI_FEATURES.map((f) => (
            <div key={f.id} className="space-y-1.5 px-3.5 py-3">
              <p className="text-sm font-medium">{f.label}</p>
              <p className="text-xs text-muted-foreground">{f.hint}</p>
              <SearchablePicker
                ariaLabel={f.label}
                options={aiModelPickerOptions(modelsForFeature(ready, f.id), "Automatic: the first provider with a key")}
                value={settings.defaults[f.id] ?? ""}
                onChange={(ref) => save((s) => withDefault(s, f.id, ref))}
                searchPlaceholder="Search models"
              />
            </div>
          ))}
        </SettingsInset>
      </div>

      <div className="space-y-2">
        <SettingsLabel>What households can choose</SettingsLabel>
        <SettingsInset role="radiogroup">
          <SettingsChoiceRow
            selected={settings.offered === null}
            onSelect={() => settings.offered !== null && save((s) => withOfferedAll(s, true, ready))}
            title="Every model this server has a key for"
            description={`${ready.length} ${ready.length === 1 ? "model" : "models"} right now, and new ones as you add keys.`}
          />
          <SettingsChoiceRow
            selected={settings.offered !== null}
            onSelect={() => settings.offered === null && save((s) => withOfferedAll(s, false, ready))}
            title="Only the models I tick"
            description="Pick them from the list below."
          />
        </SettingsInset>
        {settings.offered !== null && (
          <SettingsInset>
            {ready.length === 0 && <p className="px-3.5 py-3 text-xs text-muted-foreground">Add a key above to see its models.</p>}
            {ready.map((m) => (
              <div key={m.ref} className="flex items-center">
                <SettingsCheckbox checked={settings.offered!.includes(m.ref)} onChange={() => save((s) => withOfferedToggled(s, m.ref))}>
                  <span className="font-medium text-foreground">{m.label}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {m.providerLabel} · {aiModelPriceLine(m)}
                  </span>
                </SettingsCheckbox>
                {!m.verified && (
                  <button
                    type="button"
                    aria-label={`Remove ${m.label}`}
                    onClick={() => save((s) => withoutExtraModel(s, m.ref))}
                    className="mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </SettingsInset>
        )}
        <p className="px-1 text-xs text-muted-foreground">A household with its own key for a provider can always pick that provider&apos;s verified models.</p>
        <SettingsLabel className="pt-2">Add a model by name</SettingsLabel>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[10rem] flex-1">
            <SearchablePicker
              ariaLabel="Provider for the new model"
              placeholder="Provider"
              options={status.providers.map((p) => ({ value: p.id, primary: p.label }))}
              value={extra.provider || null}
              onChange={(provider) => ai.setExtra({ provider })}
            />
          </div>
          <Input
            className="min-w-[10rem] flex-1"
            placeholder="Model id"
            value={extra.id}
            onChange={(e) => ai.setExtra({ id: e.target.value.trim() })}
          />
          <Button
            size="lg"
            variant="outline"
            disabled={!extra.provider || !extra.id}
            onClick={ai.addExtra}
          >
            Add model
          </Button>
        </div>
        <p className="px-1 text-xs text-muted-foreground">
          Models you add aren&apos;t verified by Rooftap: tool calling may not work, and their spend counts at a cautious estimate unless priced in
          ASSISTANT_MODEL_PRICES.
        </p>
      </div>
    </SettingsPanel>
  );
}
