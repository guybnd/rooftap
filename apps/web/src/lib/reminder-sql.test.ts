import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The newest version of the database's own rules for reminders and assigned
// pushes, so a later rewrite doesn't drop one. What the reminders and bin
// turns do is tested on a database in reminders.contract.test.ts.
const dir = path.resolve(__dirname, "../../../../supabase/migrations");

/** The body of the newest definition of a function. */
function newestBody(name: string): string {
  const start = `create or replace function public.${name}(`;
  const sql = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(path.join(dir, f), "utf8"))
    .filter((text) => text.includes(start))
    .at(-1)!;
  const from = sql.slice(sql.indexOf(start));
  return from.slice(0, from.indexOf("\n$$;"));
}

describe.each([
  ["insurance_policies_sync_reminder", "renews_on"],
  ["care_jobs_sync_reminder", "next_due"],
])("%s", (name, date) => {
  const body = newestBody(name);
  const sameDate = body.slice(body.indexOf(`if wanted and old.${date} = new.${date} then`), body.indexOf("if keep_id is null then"));

  it("never makes a new reminder while its date is the same, so a finished or deleted one stays that way", () => {
    expect(sameDate).toContain("return null;");
    expect(sameDate).not.toContain("insert into");
  });

  it("touches only what an edit changed, so the person and day picked in Tasks stay", () => {
    expect(sameDate).toMatch(/due_date = case when old\.remind_days_before is distinct from new\.remind_days_before then due else due_date end/);
    expect(sameDate).toMatch(/assigned_to = case[\s\S]*else assigned_to end/);
  });

  it("counts from the person's own today", () => {
    expect(body).toContain("person_day(");
    expect(body).not.toMatch(/at time zone 'utc'/i);
  });
});

it("an assigned push names who made the change, so nobody hears about a to-do they gave themselves", () => {
  expect(newestBody("tg_notify_task_assigned")).toContain("'actor', auth.uid()");
});
