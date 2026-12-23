"use client";

import { api } from "@/lib/api-client";
import { appEnv } from "@/lib/env";
// Web Push for this browser, shared by Settings > Notifications and the
// one-time ask after sign-in (components/notification-ask.tsx). FLUX-128: the
// browser permission prompt + PushManager subscription, saved through
// /api/push/subscribe. iOS only delivers web push to a PWA added to the Home
// Screen (iOS 16.4+), so an iPhone browser tab reports it can't.
import { pushIsOn, webDevice, type PushEnableResult, type PushState } from "@homeup/core";

const VAPID_PUBLIC_KEY = appEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

// A real VAPID public key is a base64url-encoded uncompressed P-256 point —
// 87 characters, unpadded. The .env.example placeholder ("your-vapid-public-key")
// is truthy, so a bare "is it set" check passes it straight through to atob(),
// which throws a raw InvalidCharacterError at the user. Shape-check first so
// an unconfigured instance gets the friendly message instead.
function isPlausibleVapidKey(key: string): boolean {
  return /^[A-Za-z0-9_-]{80,}$/.test(key);
}

// VAPID public keys are base64url; PushManager.subscribe needs a BufferSource.
// Allocate an explicit ArrayBuffer so the type is Uint8Array<ArrayBuffer>.
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export type WebPushSupport =
  | { state: "checking" }
  | { state: "unsupported" }
  | { state: "ios-needs-install" }
  | { state: "ios-too-old" }
  | { state: "no-active-worker" }
  | { state: "ready" };

// navigator.serviceWorker.ready never rejects — it just pends forever when no SW
// is active (always true in dev, src/app/layout.tsx unregisters them there).
// Race it against a bounded timeout so callers can't hang in "checking" forever.
const SW_READY_TIMEOUT_MS = 3000;

/** Whether this browser can take push, and whether it already does. */
export async function readWebPush(): Promise<{ support: WebPushSupport; enabled: boolean }> {
  const hasSW = "serviceWorker" in navigator;
  const hasPush = "PushManager" in window;
  const hasNotif = "Notification" in window;

  const device = webDevice({
    userAgent: navigator.userAgent || "",
    maxTouchPoints: navigator.maxTouchPoints || 0,
    standalone:
      window.matchMedia?.("(display-mode: standalone)").matches === true ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  });

  if (device === "ios-browser") return { support: { state: "ios-needs-install" }, enabled: false };
  // Opened from the Home Screen on an iPhone older than iOS 16.4: no PushManager.
  if (device === "ios-installed" && (!hasPush || !hasNotif)) return { support: { state: "ios-too-old" }, enabled: false };
  if (!hasSW || !hasPush || !hasNotif) return { support: { state: "unsupported" }, enabled: false };

  try {
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), SW_READY_TIMEOUT_MS));
    const reg = await Promise.race([navigator.serviceWorker.ready, timeout]);
    if (!reg) return { support: { state: "no-active-worker" }, enabled: false };
    const sub = await reg.pushManager.getSubscription();
    return { support: { state: "ready" }, enabled: !!sub && Notification.permission === "granted" };
  } catch {
    return { support: { state: "ready" }, enabled: false };
  }
}

/** This browser's push state, for the ask after sign-in. */
export async function readWebPushState(): Promise<PushState> {
  if (!VAPID_PUBLIC_KEY || !isPlausibleVapidKey(VAPID_PUBLIC_KEY)) return "unsupported";
  const { support, enabled } = await readWebPush();
  if (support.state !== "ready") return "unsupported";
  if (enabled) return "on";
  return Notification.permission === "denied" ? "blocked" : "off";
}

/**
 * Ends this browser's subscription, whoever made it. It needs no session: the
 * push service refuses the old address from then on, and the server drops it
 * at its next try. Answers whether there was one.
 */
export async function endWebPush(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return false;
  if (!(await sub.unsubscribe())) throw new Error("The browser kept its push subscription");
  return true;
}

/** Ask the browser and subscribe this browser to pushes. */
export async function enableWebPush(): Promise<PushEnableResult> {
  if (!VAPID_PUBLIC_KEY || !isPlausibleVapidKey(VAPID_PUBLIC_KEY)) {
    return { ok: false, blocked: false, message: "Push is not configured (missing or invalid VAPID public key)." };
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return {
        ok: false,
        blocked: true,
        message:
          permission === "denied"
            ? "Notifications are blocked. Enable them in your browser settings."
            : "Notification permission was not granted.",
      };
    }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    const res = await api.fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    if (!res.ok) throw new Error(`Server responded ${res.status}`);
    pushIsOn();
    return { ok: true };
  } catch (err) {
    return { ok: false, blocked: false, message: err instanceof Error ? err.message : "Could not enable notifications." };
  }
}
