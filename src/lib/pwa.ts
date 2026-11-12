// The only place the offline service worker is registered. It must never run in development,
// inside the editor's iframe, or on any Lovable preview host — stale caches there would hide new changes.
import { isServiceWorkerAllowed } from "@/lib/pwa-guard";

const SW_PATH = "/sw.js";

async function unregisterAppWorkers() {
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    regs.filter((r) => [r.active, r.waiting, r.installing].some((w) => w?.scriptURL.endsWith(SW_PATH))).map((r) => r.unregister()),
  );
}

export async function setupServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  let inIframe = true;
  try { inIframe = window.self !== window.top; } catch { inIframe = true; }
  const allowed = isServiceWorkerAllowed(window.location.hostname, {
    prod: import.meta.env.PROD,
    inIframe,
    search: window.location.search,
  });
  if (!allowed) {
    await unregisterAppWorkers().catch(() => {});
    return;
  }
  const { registerSW } = await import("virtual:pwa-register");
  registerSW({ immediate: true });
}
