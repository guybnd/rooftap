import { isUuid, safePathParts } from "./paths";

// A file's path starts with the household it was uploaded in. When someone
// changes household their files stay where they are, and the database notes
// whose they are now in household_files_moved: a whole folder ("<old
// household>") or one file. So ask here which household a path belongs to,
// never the path alone. The storage rules do the same (storage_file_household).

interface MovedRow {
  path: string;
  /** null: that household is deleted, so the file is nobody's. */
  group_id: string | null;
}

// Callers hold a typed client, an untyped one or a test's fake, so the
// builder is used through a loose shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

// Every request makes its own admin client, so an answer lives for one request.
const asked = new WeakMap<object, Map<string, Promise<MovedRow[]>>>();

const PAGE = 1000;

async function movedRows(narrow: (query: Admin) => Admin, admin: Admin): Promise<MovedRow[]> {
  const out: MovedRow[] = [];
  for (;;) {
    const { data, error } = await narrow(admin.from("household_files_moved").select("path, group_id")).order("path").range(out.length, out.length + PAGE - 1);
    // A database from before the table has moved nothing.
    if (error?.code === "PGRST205" || error?.code === "42P01") return [];
    if (error) throw new Error(`household_files_moved: ${error.message}`);
    out.push(...((data ?? []) as MovedRow[]));
    if ((data ?? []).length < PAGE) return out;
  }
}

/** The moves noted for a folder: the folder itself, and single files in it. */
function movesOf(admin: Admin, folder: string): Promise<MovedRow[]> {
  let known = asked.get(admin);
  if (!known) asked.set(admin, (known = new Map()));
  let rows = known.get(folder);
  if (!rows) {
    rows = movedRows((q) => q.like("path", `${folder}%`), admin);
    rows.catch(() => known.delete(folder));
    known.set(folder, rows);
  }
  return rows;
}

/** The household a file belongs to now, or null when it is nobody's: a path that names none, or one whose new household is gone. */
export async function householdOfPath(admin: Admin, path: unknown): Promise<string | null> {
  const parts = safePathParts(path);
  // A listing PDF's pictures sit in "pdf-extracts/<household>/<file>".
  const folder = parts?.[0] === "pdf-extracts" && parts.length === 3 ? parts[1] : parts?.[0];
  if (!isUuid(folder)) return null;
  const moves = await movesOf(admin, folder);
  const moved = moves.find((m) => m.path === path) ?? moves.find((m) => m.path === folder);
  // Never back to the household in the path: its members lost the file when it moved.
  return moved ? moved.group_id : folder;
}

/** True when a path is well formed and the file is this household's. */
export async function isHouseholdFile(admin: Admin, path: unknown, groupId: string): Promise<boolean> {
  return (await householdOfPath(admin, path)) === groupId;
}

/** What other households' members brought along: old folders, and single files ("<folder>/..."). */
export async function movedInto(admin: Admin, groupIds: readonly string[]): Promise<{ folders: string[]; files: string[] }> {
  if (!groupIds.length) return { folders: [], files: [] };
  const rows = await movedRows((q) => q.in("group_id", [...groupIds]), admin);
  const paths = rows.map((r) => r.path);
  return { folders: paths.filter((p) => !p.includes("/")), files: paths.filter((p) => p.includes("/")) };
}
