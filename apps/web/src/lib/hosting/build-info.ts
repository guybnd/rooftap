import { appEnv, envRecord } from "@/lib/env";

// What the host tells us about this deployment (HOUP-860, gateway audit).
// Only this file knows the host is Vercel: moving to another host means
// teaching these two functions its names, and nothing else.

/** True on the hosted service (Vercel sets VERCEL=1); false on a self-hosted server. */
export function isHostedDeployment(env: Record<string, string | undefined> = envRecord()): boolean {
  return Boolean(env.VERCEL);
}

/** The deployed commit, short, or null when the host doesn't say. */
export function deployedCommit(): string | null {
  return appEnv.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || null;
}
