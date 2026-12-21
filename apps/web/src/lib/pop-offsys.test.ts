// Pop off-system guard (audit pick offsys A, Dec 5): grey leftovers from the
// old look broke the Pop and Vapor themes. A screen must not paint a raw grey
// Tailwind fill (bg-gray-*, bg-slate-*, ...), which no theme recolours, and a
// web form must not use the browser's own date or time field (mm/dd/yyyy);
// use DatePicker or TimePicker. The baselines list older files that
// still do. They only shrink: fixing one means deleting its line. A stale
// line only warns (scripts/guard-baseline.mjs), so merge order cannot break main.
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const repo = path.join(__dirname, "../../../..");
const ROOTS = ["apps/web/src", "apps/mobile/src", "packages/ui/src"];
const GREY = /\bbg-(gray|grey|neutral|zinc|slate|stone)-\d/;
const NATIVE_DATE = /type=["'](date|time|datetime-local)["']/;

const GREY_BASELINE = new Set([
  "apps/mobile/src/features/calendar/day-grid.tsx",
  "apps/mobile/src/features/costs/cost-card.tsx",
]);
const NATIVE_DATE_BASELINE = new Set([
  "apps/web/src/app/apartment/[id]/page.tsx",
  "apps/web/src/app/bins/setup-sheet.tsx",
  "apps/web/src/app/costs/cost-modal.tsx",
  "apps/web/src/app/groceries/snooze-menu.tsx",
  "apps/web/src/app/insurance/policy-form-sheet.tsx",
  "apps/web/src/app/occasions/occasion-form-sheet.tsx",
  "apps/web/src/app/rewards/card-form-sheet.tsx",
  "apps/web/src/app/rewards/scheme-sheet.tsx",
  "apps/web/src/app/setup/care/care-job-sheet.tsx",
  "apps/web/src/app/shopper/want-form-sheet.tsx",
  "apps/web/src/app/tasks/task-meta.tsx",
  "apps/web/src/app/tasks/task-row.tsx",
  "apps/web/src/components/capture/capture-sheet.tsx",
  "apps/web/src/components/documents/document-edit-modal.tsx",
  "apps/web/src/components/home-profile-settings.tsx",
  "apps/web/src/components/itinerary-map.tsx",
]);

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(path.join(repo, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...files(rel));
    else if (/\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name)) out.push(rel);
  }
  return out;
}

const all = ROOTS.flatMap(files);
const read = (f: string) => fs.readFileSync(path.join(repo, f), "utf8");

describe("Pop off-system guard", () => {
  it("no new raw grey fills", () => {
    const found = all.filter((f) => GREY.test(read(f)));
    checkBaseline({ name: "pop-offsys GREY_BASELINE", counts: found, baseline: GREY_BASELINE, fix: "use a theme token (bg-muted, bg-card) instead of a raw grey" });
  });

  it("no new native date or time fields on web", () => {
    const found = all
      .filter((f) => f.startsWith("apps/web/") && !f.endsWith("date-scroll-field.tsx"))
      .filter((f) => NATIVE_DATE.test(read(f)));
    checkBaseline({ name: "pop-offsys NATIVE_DATE_BASELINE", counts: found, baseline: NATIVE_DATE_BASELINE, fix: "use DatePicker or TimePicker" });
  });
});
