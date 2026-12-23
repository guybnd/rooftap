// @vitest-environment node
//
// Your own name and password (HOUP-1153), and signing out (HOUP-1157), against a real auth server: the
// current password is checked without touching this device's session, a change
// signs the other devices out, and a picked name outlives a Google sign-in.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { authGateway, checkPassword } from "@homeup/core";
import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const connect = () => createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

describe.skipIf(!URL_ || !KEY)("your own account", () => {
  const made: string[] = [];
  const person = async () => {
    const email = `own-${crypto.randomUUID()}@example.com`;
    const password = crypto.randomUUID();
    const { data, error } = await authGateway.admin.createUser(connect(), { email, password, email_confirm: true, user_metadata: { full_name: "Ava" } });
    if (error) throw new Error(error.message);
    made.push(data.user.id);
    return { id: data.user.id, email, password };
  };
  const signedIn = async (email: string, password: string) => {
    const c = connect();
    const { error } = await authGateway.signInWithPassword(c, { email, password });
    if (error) throw new Error(error.message);
    return c;
  };
  afterAll(async () => {
    for (const id of made) await authGateway.admin.deleteUser(connect(), id);
  });

  it("changes the password, keeps this device in and signs the others out", async () => {
    const me = await person();
    const [here, there] = [await signedIn(me.email, me.password), await signedIn(me.email, me.password)];
    const server = { url: URL_!, anonKey: KEY! };
    expect(await checkPassword(server, me.email, "not-it")).toBe("wrong");
    // Refused for another reason than the password.
    const { data: late } = await authGateway.admin.createUser(connect(), { email: `own-${crypto.randomUUID()}@example.com`, password: me.password });
    made.push(late.user!.id);
    expect(await checkPassword(server, late.user!.email!, me.password)).toBe("failed");
    expect(await checkPassword(server, me.email, me.password)).toBe("right");
    const next = crypto.randomUUID();
    expect((await authGateway.updateUser(here, { password: next })).error).toBeNull();
    expect([await checkPassword(server, me.email, me.password), await checkPassword(server, me.email, next)]).toEqual(["wrong", "right"]);
    expect((await here.auth.refreshSession()).error).toBeNull();
    expect((await there.auth.refreshSession()).error).not.toBeNull();
  });

  it("signs out this device alone, and the others only when asked", async () => {
    const me = await person();
    const [pc, phone, lost] = [await signedIn(me.email, me.password), await signedIn(me.email, me.password), await signedIn(me.email, me.password)];
    await authGateway.signOut(pc);
    expect((await phone.auth.refreshSession()).error).toBeNull();
    expect((await authGateway.signOutOthers(phone)).error).toBeNull();
    expect((await lost.auth.refreshSession()).error).not.toBeNull();
    expect((await phone.auth.refreshSession()).error).toBeNull();
  });

  it("keeps a picked name when Google's profile is written over the account", async () => {
    const me = await person();
    const here = await signedIn(me.email, me.password);
    await authGateway.updateUser(here, { data: { full_name: "Ava Stone", name: "Ava Stone", chosen_name: "Ava Stone" } });
    const admin = connect();
    // What a Google sign-in does: the profile's own fields, merged in.
    await authGateway.admin.updateUserById(admin, me.id, { user_metadata: { full_name: "Ava from Google", name: "Ava from Google", picture: "https://example.com/a.png" } });
    const { data } = await here.rpc("get_member_profiles", { member_ids: [me.id] });
    expect((data as { display_name: string; avatar_url: string }[])[0]).toMatchObject({ display_name: "Ava Stone", avatar_url: "https://example.com/a.png" });
  });

  it("leaves an account that never picked a name to Google", async () => {
    const me = await person();
    await authGateway.admin.updateUserById(connect(), me.id, { user_metadata: { full_name: "Ava from Google" } });
    const here = await signedIn(me.email, me.password);
    const { data } = await here.rpc("get_member_profiles", { member_ids: [me.id] });
    expect((data as { display_name: string }[])[0].display_name).toBe("Ava from Google");
  });
});
