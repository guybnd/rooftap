import { NextResponse } from "next/server";
import { decryptHouseholdKey } from "@/lib/ai/household-keys";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyUpEvent, upBankAllowed, upSignatureValid, type UpConnectionRow } from "@/lib/up-bank";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorText, refuse, signedRoute, type RouteRequest } from "@/lib/api-route";

// Up Bank connector: Up pushes each new, settled or dropped transaction here.
// The path names the connection by a random id, never the person, and every
// delivery must carry Up's HMAC signature made with that connection's secret.
// Up retries anything that isn't a 200, so a delivery for a connection that
// is gone still answers 200 and is ignored.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface UpWebhookEvent {
  data?: {
    attributes?: { eventType?: string };
    relationships?: { transaction?: { data?: { id?: string } } };
  };
}

interface UpDelivery {
  admin: SupabaseClient;
  row: UpConnectionRow;
  raw: string;
}

const ignored = () => NextResponse.json({ ok: true });

async function fromUp({ request, params: { hookId } }: RouteRequest<{ hookId: string }>): Promise<UpDelivery | Response> {
  const raw = await request.text();
  if (!UUID.test(hookId)) return ignored();

  const admin = createAdminClient();
  const { data } = await admin.from("up_bank_connections").select("*").eq("hook_id", hookId).maybeSingle();
  const row = data as UpConnectionRow | null;
  if (!row?.encrypted_webhook_secret) return ignored();

  const secret = decryptHouseholdKey(row.encrypted_webhook_secret);
  if (!secret || !upSignatureValid(raw, request.headers.get("x-up-authenticity-signature"), secret)) return refuse(401, "Bad signature");
  return { admin, row, raw };
}

// A 500 makes Up retry later, which is what a failed read wants.
const tryAgain = () => refuse(500, "Try again");

export const POST = signedRoute({ check: fromUp, onError: tryAgain, report: (err) => errorText(err, String(err)) }, async ({ admin, row, raw }) => {
  if (!(await upBankAllowed(admin, row.group_id))) return ignored();

  let event: UpWebhookEvent;
  try {
    event = JSON.parse(raw) as UpWebhookEvent;
  } catch {
    return ignored();
  }
  const eventType = event.data?.attributes?.eventType ?? "";
  if (eventType === "PING") return ignored();

  const token = decryptHouseholdKey(row.encrypted_token);
  if (!token) return ignored();
  await applyUpEvent(admin, row, token, { eventType, transactionId: event.data?.relationships?.transaction?.data?.id ?? null });
  return ignored();
});
