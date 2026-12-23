import { decryptHouseholdKey } from "@/lib/ai/household-keys";
import { checkHomeAssistantHost, homeAssistantGet, homeAssistantRow } from "@/lib/assistant/home-assistant";
import { memberRoute, refuse } from "@/lib/api-route";

// Bin night: read bin days from Home Assistant's Waste Collection Schedule
// add-on, which shows each council's collections as a calendar entity. Uses
// the household's Home Assistant connection (Settings > Assistant), so it
// needs Bin night and the Assistant (`bins.home-assistant`). Answers the
// collection dates; the setup sheet works the pattern out from them with
// core's inferBinSetup and the person checks it before anything is saved.
//
// POST {} reads every calendar that looks like a bin calendar; POST
// { entityId } reads that one. Both list the calendars Home Assistant has,
// so the sheet can offer another when none matched.

const WEEKS_AHEAD = 16;
const BIN_CALENDAR = /waste|bin|rubbish|garbage|recycl|collection|refuse|trash|abfall/i;

interface HaCalendar {
  entity_id: string;
  name?: string;
}

interface HaEvent {
  summary?: string;
  start?: { date?: string; dateTime?: string };
}

export const POST = memberRoute({ modules: ["bins", "assistant"] }, async ({ admin, groupId, json }) => {
  const row = await homeAssistantRow(admin, groupId);
  if (!row) return refuse(409, "Connect Home Assistant first, in Settings > Assistant.");
  const token = decryptHouseholdKey(row.encrypted_token);
  if (!token) return refuse(409, "The saved Home Assistant token can't be read on this server. Paste it again in Settings > Assistant.");
  const refused = await checkHomeAssistantHost(row.url);
  if (refused) return refuse(422, refused);

  const body = await json<{ entityId?: unknown }>();
  const base = row.url.replace(/\/+$/, "");
  try {
    const all = await homeAssistantGet<HaCalendar[]>(base, token, "/api/calendars");
    const calendars = (Array.isArray(all) ? all : [])
      .filter((c) => typeof c?.entity_id === "string" && c.entity_id.startsWith("calendar."))
      .map((c) => ({ entityId: c.entity_id, name: c.name || c.entity_id }));
    const wanted =
      typeof body.entityId === "string"
        ? calendars.filter((c) => c.entityId === body.entityId)
        : calendars.filter((c) => BIN_CALENDAR.test(c.entityId) || BIN_CALENDAR.test(c.name));

    const start = new Date();
    start.setDate(start.getDate() - 1);
    const end = new Date(start.getTime() + WEEKS_AHEAD * 7 * 86_400_000);
    const collections: { date: string; name: string }[] = [];
    for (const cal of wanted.slice(0, 4)) {
      const events = await homeAssistantGet<HaEvent[]>(
        base,
        token,
        `/api/calendars/${encodeURIComponent(cal.entityId)}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`
      );
      for (const ev of Array.isArray(events) ? events : []) {
        const date = (ev.start?.date ?? ev.start?.dateTime ?? "").slice(0, 10);
        const name = (ev.summary ?? "").trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(date) && name) {
          // One event can name several bins: "General waste, Recycling".
          for (const part of name.split(/\s*(?:,|&|\+|\band\b)\s*/i)) if (part) collections.push({ date, name: part });
        }
      }
    }
    return { calendars, collections };
  } catch (err) {
    const message = err instanceof Error && err.name !== "TimeoutError" ? err.message : "Home Assistant didn't answer in time.";
    return refuse(502, message);
  }
});
