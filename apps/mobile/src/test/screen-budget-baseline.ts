// Budgets for screen-budget.screen.test.tsx (HOUP-1028): what each phone tab
// page cost in Pop when the rule arrived (2026-12-21), with 30 rows in its main
// list. Only shrink: lower an entry after a trim; never raise one for a feature.
export const SCREEN_BUDGETS: { views: Record<string, number>; redraws: Record<string, number>; touchLayers: Record<string, number> } = {
  views: {
    bins: 446,
    calendar: 314,
    checklists: 470,
    costs: 291,
    documents: 613,
    groceries: 1524,
    home: 570,
    occasions: 395,
    recipes: 347,
    rewards: 552,
    setup: 1267,
    shopper: 360,
    tasks: 1129,
  },
  redraws: {
    bins: 1,
    calendar: 2,
    checklists: 1,
    costs: 3,
    documents: 3,
    groceries: 3,
    home: 8,
    occasions: 3,
    recipes: 2,
    rewards: 1,
    setup: 3,
    shopper: 3,
    tasks: 3,
  },
  // Touch layers mounted at rest (HOUP-1031): the rule is none, so a page with none has no entry.
  touchLayers: {},
};
