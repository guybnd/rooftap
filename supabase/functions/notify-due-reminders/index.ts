// Due-task reminders. Invoked every 15 minutes by pg_cron (migration
// 20261223150000). For each person whose morning it is (_shared/morning-reminders.ts),
// once a day, it finds their open tasks due today or tomorrow on their own
// calendar and pushes a reminder to their devices. No request body is needed.
//
// Modules (.docs/modules.md): a task notifies only while the module that owns
// it is on. A bill or document reminder belongs to Costs or Documents, so with
// Tasks off it still notifies and opens the bill or document side.
import { createAdmin, requireServiceRole, sendToUsers } from "../_shared/send-push.ts";
import { createModuleLookup } from "../_shared/modules.ts";
import { readAllRows } from "../_shared/read-all-rows.ts";
import { dueTaskPushes, dueWindow, type DueTask } from "../_shared/notify-plans.ts";
import { morningReaders, sendMorning } from "../_shared/morning-reminders.ts";
import { assigneesOf } from "../_shared/assignees.ts";

Deno.serve(async (req) => {
  const denied = requireServiceRole(req);
  if (denied) return denied;
  try {
    const admin = createAdmin();
    const now = new Date();
    const waiting = await morningReaders(admin, "tasks", now);
    if (waiting.size === 0) return Response.json({ ok: true, readers: 0, tasks: 0, sent: 0, pruned: 0 });
    const window = dueWindow(now);

    const { data: tasks, error } = await readAllRows<DueTask>(() =>
      admin
        .from("household_tasks")
        .select("id, group_id, template_key, title, due_date, due_time, assigned_to, assignees")
        .eq("done", false)
        .eq("deleted", false)
        .not("assigned_to", "is", null)
        .gte("due_date", window.from)
        .lte("due_date", window.to)
    );
    if (error) throw error;

    const dueTasks = tasks ?? [];
    // HOUP-154: routed through sendToUsers (web-push + native), per task since
    // each has its own body text.
    const modulesFor = createModuleLookup(admin);
    const result = await sendMorning(
      admin,
      "tasks",
      waiting,
      dueTasks.map((task) => ({
        groupId: task.group_id,
        to: assigneesOf(task),
        plans: async (claimed) => dueTaskPushes(task, (id) => claimed.get(id)?.today, await modulesFor(task.group_id)),
      })),
      (groupId, plan) => sendToUsers(admin, groupId, plan.to, plan.payload),
    );

    return Response.json({ ok: true, tasks: dueTasks.length, ...result });
  } catch (err) {
    console.error("notify-due-reminders failed", err);
    return Response.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
});
