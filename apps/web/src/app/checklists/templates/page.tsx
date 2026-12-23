'use client';

// FLUX-156: Checklists section — group-shared checklist templates manager.
//
// Lists every group template (seeded starters + user-authored), and lets the
// group create / edit / delete them. Templates are the reusable blueprints the
// rest of the Checklists section instantiates into live runs. Data is local-first
// + group-scoped via the Legend-State stores (offline-durable writes, IndexedDB
// persistence, Supabase sync) — the same proven pattern as /groceries (FLUX-149).

import { currencySymbol, useChecklistTemplates, useTemplateEditor, type TemplateEditorProps, typeMeta, CHECKLIST_TYPES } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { createClient } from '@/lib/supabase/client';
import { Plus, Trash2, X, ListChecks, ChevronUp, ChevronDown, ChevronRight } from "@/components/ui/icons";
import { HeroLede } from '@/components/ui/hero-lede';
import { LeadingTile } from '@/components/ui/leading-tile';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  ListItem,
  ListGroup,
  ListItemContent,
  ListItemTitle, ListItemTitleText,
  ListItemMeta,
  ListItemTrailing,
} from '@/components/ui/list-item';
import { checklistTypeIcon } from '../checklist-ui';

export default function ChecklistTemplatesPage() {
  const { group, currentUserId } = useDataCache();

  const { templates, summary, create, edit, editor } = useChecklistTemplates(group?.id, currentUserId, createClient);

  // Known (not fixed here): this page renders "No group selected" on the
  // server and the list on the client for a returning visitor, a hydration
  // mismatch rooted in the shared data cache's first render.
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  return (
    <div className="space-y-5 p-4 md:p-6 max-w-3xl mx-auto pb-28">
      {/* Hearth v2 (H1): the template count is the lede; New template sits
          beside it, the screen's one primary action. */}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <HeroLede
          value={templates.length}
          label={templates.length === 1 ? 'template' : 'templates'}
          caption="Shared with your group"
        />
        <button
          type="button"
          onClick={create}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <Plus className="h-4 w-4" />
          New template
        </button>
      </div>

      {/* Empty state (§11): centered, one headline, one line; the header's
          New template stays the one CTA. */}
      {templates.length === 0 && (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <div className="rounded-2xl bg-primary/10 p-5">
            <ListChecks className="h-7 w-7 text-primary" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">No templates yet</h2>
            <p className="max-w-[280px] text-sm text-muted-foreground">Starters are on their way, or create your own.</p>
          </div>
        </div>
      )}

      {/* Template list: one list card (H4). Tap a row to edit it; Delete
          lives in the editor (E4), not as a resting row icon (§6). */}
      {templates.length > 0 && (
        <ListGroup>
          {templates.map((tpl) => (
            <ListItem key={tpl.id} asChild>
              <button type="button" onClick={() => edit(tpl.id)} aria-label={`Edit ${tpl.title}`}>
                <LeadingTile sectionId="checklists" Icon={checklistTypeIcon(tpl.default_type)} size="md" />
                <ListItemContent>
                  <ListItemTitle>
                    <ListItemTitleText>{tpl.title}</ListItemTitleText>
                  </ListItemTitle>
                  {/* One dot: the type (a repeating one says its cadence
                      instead), then the item count. */}
                  <ListItemMeta>
                    <span className="tabular-nums">
                      {summary(tpl)}
                    </span>
                  </ListItemMeta>
                </ListItemContent>
                <ListItemTrailing>
                  <ChevronRight className="h-4 w-4" />
                </ListItemTrailing>
              </button>
            </ListItem>
          ))}
        </ListGroup>
      )}

      {editor && <TemplateEditor key={editor.key} {...editor.props} />}
    </div>
  );
}

// ── Editor modal ──────────────────────────────────────────────────────────────
function TemplateEditor(props: TemplateEditorProps) {
  const { template, onClose, onDelete } = props;
  const form = useTemplateEditor(props);

  const field =
    'w-full rounded bg-muted border border-border px-3 py-2 text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:border-ring';
  const labelCls = 'block text-sm font-medium text-foreground';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-card ring-1 ring-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-card/95 backdrop-blur px-5 py-3.5">
          <h2 className="text-lg font-semibold text-card-foreground">
            {template ? 'Edit template' : 'New template'}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/[0.06]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Title */}
          <div>
            <label className={labelCls} htmlFor="tpl-title">
              Title
            </label>
            <input
              id="tpl-title"
              type="text"
              value={form.title}
              onChange={(e) => form.setTitle(e.target.value)}
              placeholder="e.g. Weekly reset, Trip packing…"
              autoFocus
              maxLength={80}
              className={`mt-1 ${field}`}
            />
          </div>

          {/* Default type */}
          <div>
            <span className={labelCls}>Default type</span>
            <SegmentedControl
              className="mt-1.5"
              options={CHECKLIST_TYPES.map((t) => {
                const Icon = checklistTypeIcon(t);
                return { value: t, label: typeMeta(t).label, icon: <Icon className="h-3.5 w-3.5" /> };
              })}
              value={form.type}
              onChange={form.setType}
              ariaLabel="Default type"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">{form.typeNote}</p>
          </div>

          {/* Cadence (repeating only) */}
          {form.type === 'repeating' && (
            <div>
              <label className={labelCls} htmlFor="tpl-cadence">
                Renews every (days)
              </label>
              <input
                id="tpl-cadence"
                type="number"
                min={1}
                value={form.cadence}
                onChange={(e) => form.setCadence(e.target.value)}
                placeholder="7"
                className={`mt-1 w-32 ${field}`}
              />
            </div>
          )}

          {/* Items */}
          <div>
            <div className="flex items-center justify-between">
              <span className={labelCls}>Items</span>
              <span className="text-xs text-muted-foreground">{form.lines.length}</span>
            </div>
            <div className="mt-2 space-y-2">
              {form.lines.map((d, idx) => (
                <div
                  key={d.key}
                  className="flex items-center gap-2 rounded-xl bg-muted/50 px-2 py-1.5"
                >
                  {/* Reorder shows on every width (the phone used to get a
                      grip glyph with no drag behind it); the pair splits the
                      row's height between two targets, matching native. */}
                  <div className="flex shrink-0 flex-col text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => form.moveLine(d.key, -1)}
                      disabled={idx === 0}
                      className="inline-flex h-5 w-8 items-center justify-center rounded hover:bg-accent hover:text-foreground disabled:opacity-30"
                      title="Move up"
                      aria-label="Move item up"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => form.moveLine(d.key, 1)}
                      disabled={idx === form.lines.length - 1}
                      className="inline-flex h-5 w-8 items-center justify-center rounded hover:bg-accent hover:text-foreground disabled:opacity-30"
                      title="Move down"
                      aria-label="Move item down"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={d.label}
                    onChange={(e) => form.setLine(d.key, { label: e.target.value })}
                    placeholder="Item label…"
                    className="flex-1 min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  {form.type === 'shopping' && (
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <span className="text-muted-foreground text-sm">{currencySymbol()}</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={d.costDollars}
                        onChange={(e) => form.setLine(d.key, { costDollars: e.target.value })}
                        placeholder="0.00"
                        className="h-9 w-20 rounded-lg bg-background px-2 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => form.removeLine(d.key)}
                    className="-mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-destructive"
                    title="Remove item"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={form.addLine}
              className="mt-1 flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <Plus className="h-4 w-4" />
              Add item
            </button>
          </div>

          {onDelete && (
            <div className="border-t border-border/60 pt-3">
              <button
                type="button"
                onClick={onDelete}
                className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-destructive hover:text-destructive/80"
              >
                <Trash2 className="h-4 w-4" />
                Delete template
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 flex gap-2 border-t border-white/[0.06] bg-card/95 backdrop-blur px-5 py-3.5">
          <button
            onClick={form.submit}
            disabled={!form.canSave}
            className="h-11 flex-1 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {template ? 'Save changes' : 'Create template'}
          </button>
          <button
            onClick={onClose}
            className="h-11 px-4 rounded-lg border border-border text-muted-foreground hover:bg-muted text-sm transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
