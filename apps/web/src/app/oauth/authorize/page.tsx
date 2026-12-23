import { authGateway } from "@homeup/core";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkAuthorizeRequest } from "@/lib/mcp-oauth";
import { resolveGroupId } from "@/lib/pat";
import { getEnabledModules } from "@/lib/server-modules";
import { ConnectChoices } from "./connect-choices";

// MCP sign-in consent (lib/mcp-oauth.ts). An app such as Claude sends the
// person here; Allow posts to /api/oauth/authorize, which hands the app a
// one-time code on its registered return address.
export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.set(key, value);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await authGateway.getUser(supabase);
  if (!user) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${params.toString()}`)}`);

  const admin = createAdminClient();
  const check = await checkAuthorizeRequest(admin, params);
  if (!check.ok) {
    return (
      <Shell title="Can't connect this app">
        <p className="text-sm text-muted-foreground">{check.message}</p>
      </Shell>
    );
  }

  // Any app can register itself under any name (dynamic client
  // registration), so the name is the app's own claim. The return address
  // is what Rooftap can vouch for: the code only ever goes there.
  const claimedName = check.client.client_name?.trim() || null;
  const returnHost = new URL(check.request.redirectUri).host;
  const enabled = await getEnabledModules(admin, await resolveGroupId(admin, user.id));
  const mcpOn = enabled.has("mcp");

  return (
    <Shell title="Connect an app to Rooftap?">
      <div className="rounded-xl bg-muted/50 px-3.5 py-3">
        <p className="text-xs text-muted-foreground">The app will get access at</p>
        <p className="break-all font-mono text-base text-foreground">{returnHost}</p>
        {claimedName && (
          <p className="pt-1 text-xs text-muted-foreground">
            It calls itself <span className="text-foreground">{claimedName}</span>. Rooftap can&apos;t check that name, so
            go by the address above.
          </p>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        It connects as <span className="text-foreground">{user.email ?? "you"}</span>. You can change what it does, or
        disconnect it, in Settings under MCP server.
      </p>
      {!mcpOn && (
        <p className="rounded-xl bg-warning/10 px-3.5 py-3 text-sm text-foreground">
          MCP is switched off for your household. Turn it on in Settings, under Modules, or the app won&apos;t be able
          to reach anything.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Only connect apps you trust. If you didn&apos;t just start this from an app you use, press Cancel.
      </p>
      <form method="post" action="/api/oauth/authorize" className="space-y-4 pt-2">
        <input type="hidden" name="client_id" value={check.request.clientId} />
        <input type="hidden" name="redirect_uri" value={check.request.redirectUri} />
        <input type="hidden" name="response_type" value="code" />
        {check.request.codeChallenge != null && (
          <>
            <input type="hidden" name="code_challenge" value={check.request.codeChallenge} />
            <input type="hidden" name="code_challenge_method" value="S256" />
          </>
        )}
        {check.request.state != null && <input type="hidden" name="state" value={check.request.state} />}
        <ConnectChoices>
          <label className="flex items-start gap-3 rounded-xl bg-muted/50 px-3.5 py-3">
            <input type="checkbox" name="shared_device" className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span className="space-y-0.5">
              <span className="block text-sm text-foreground">This is a shared device</span>
              <span className="block text-xs text-muted-foreground">
                For a speaker or screen that anyone at home can hear. It leaves out gift plans, surprises and anything kept
                from someone, and it can&apos;t add occasions, gift ideas or wishlist items. It never
                opens or adds files, at any level.
              </span>
            </span>
          </label>
        </ConnectChoices>
      </form>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {children}
      </div>
    </main>
  );
}
