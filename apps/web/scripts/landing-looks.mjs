// The site looks and scene lists the screens script shoots. No side effects,
// so site-look.test.ts can read them. The site's own table is
// src/components/landing/site-look.ts; that test keeps the two equal.
export const LOOKS = {
  pop: { screens: "landing/screens", demoTheme: "pop-day", marksFile: "screen-marks.json" },
  graphite: { screens: "landing/screens/graphite", demoTheme: "graphite", marksFile: "screen-marks-graphite.json" },
};
export const DESKTOP_SCENES = ["home", "groceries-aisles", "costs", "tasks"];
export const EINK_SCENES = ["home"];
