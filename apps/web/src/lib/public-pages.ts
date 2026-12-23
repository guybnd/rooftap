// The pages that work with no account and bring their own header: sign-in and
// account screens, invites, the legal pages and the site's own pages. One list
// for the middleware, which lets them through without a session, and for the
// app shell, which leaves its navigation off them. A page in only one of the
// two either asked visitors to sign in or drew the app's frame around itself.
export const PUBLIC_PAGES = [
  "/login",
  "/welcome",
  "/callback",
  "/signup",
  "/forgot-password",
  "/reset-password",
  // Household invite links, which work before an account exists.
  "/join",
  // The Play Store's account deletion page.
  "/delete-account",
  "/privacy",
  "/terms",
  // The Play closed test sign-up page that the tester QR code opens.
  "/testers",
  "/self-host",
  "/tiles",
] as const;

export function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}
