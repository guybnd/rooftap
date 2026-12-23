import { authGateway } from "@homeup/core";
import { publicRoute } from "@/lib/api-route";

// Public, unauthenticated: reveals only whether any account exists at all
// (never which accounts), so the welcome screen and login page know whether
// to show first-run onboarding. Only createAdminClient() can read auth.users.
export const GET = publicRoute({}, async ({ admin }) => {
  const { data, error } = await authGateway.admin.listUsers(admin, { page: 1, perPage: 1 });
  if (error) throw error;
  return { needsFirstUser: data.users.length === 0 };
});
