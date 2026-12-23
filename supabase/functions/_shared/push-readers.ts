// Who a push may reach: only people who are in the household the item belongs
// to, right now. A row can name someone who isn't, because an assignee or an
// earlier commenter stays on it after they leave, and because the database
// doesn't check who a to-do is assigned to. Asked in one place, sendToUsers,
// so no notify function can forget it.
// No Deno imports, so core's tests can run it.

interface MemberReader {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        in(column: string, values: string[]): PromiseLike<{ data: { user_id: string }[] | null; error: unknown }>;
      };
    };
  };
}

/** The ones of `userIds` who are in the household, each once. */
export async function householdReaders(admin: MemberReader, groupId: string, userIds: readonly (string | null)[]): Promise<string[]> {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return [];
  const { data, error } = await admin.from("group_members").select("user_id").eq("group_id", groupId).in("user_id", ids);
  if (error) throw error;
  const members = new Set((data ?? []).map((m) => m.user_id));
  return ids.filter((id) => members.has(id));
}
