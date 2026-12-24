// Names a shared part still takes from a module, per file (shared-parts.test.ts).
// Only shrinks: a new part takes what it draws from its page.
export const SHARED_PARTS_BASELINE: Record<string, number> = {
  // Documents' own drawings, which its pages on both apps use. They hand them to the shared parts.
  'apps/web/src/components/ui/folder-bell.tsx': 3,
  'apps/web/src/components/ui/folder-card.tsx': 2,
  'apps/web/src/components/ui/folder-motion.tsx': 8,
  'apps/web/src/components/ui/folder-picture.tsx': 5,
  'packages/ui/src/components/folder-bell.tsx': 3,
  'packages/ui/src/components/folder-card.tsx': 4,
  'packages/ui/src/components/folder-look-sheet.tsx': 5,
  'packages/ui/src/components/folder-motion.tsx': 7,
  'packages/ui/src/components/folder-picture.tsx': 5,
  // Older than the rule: one module's own rows and pictures.
  'apps/web/src/components/ui/priority-slider.tsx': 1,
  'packages/ui/src/components/card-code.tsx': 2,
  'packages/ui/src/components/checklist-item-list.tsx': 9,
  'packages/ui/src/components/checklist-panel.tsx': 3,
  'packages/ui/src/components/cook-heads.tsx': 7,
  'packages/ui/src/components/grocery-glyph.tsx': 2,
  'packages/ui/src/primitives/use-row-exit.ts': 1,
};
