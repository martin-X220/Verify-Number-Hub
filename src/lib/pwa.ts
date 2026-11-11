// The only place the offline service worker is registered. It must never run in development,
// inside the editor's iframe, or on any Lovable preview host — stale caches there would hide new changes.
const SW_PATH = "/sw.js";

const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const LOVABLE_HOSTS = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];

export function isServiceWorkerAllowed(hostname: string, opts: { prod: boolean; inIframe: boolean; search: string }): boolean {
  const host = hostname.toLowerCase();
  if (!opts.prod || opts.inIframe) return false;
  if (new URLSearchParams(opts.search).get("sw") === "off") return false;
  const label = host.split(".")[0] ?? "";
  if (LOVABLE_HOSTS.some((d) => host.endsWith(d))) {
    if (PREVIEW_LABEL.test(label)) return false;
    if (/^project--[a-z0-9-]+-dev$/.test(label)) return false;
  }
  if (host === "lovableproject.com" || host.endsWith(".lovableproject.com")) return false;
  if (host === "lovableproject-dev.com" || host.endsWith(".lovableproject-dev.com")) return false;
  if (host === "beta.lovable.dev" || host.endsWith(".beta.lovable.dev")) return false;
  if (host === "localhost" || host === "127.0.0.1") return false;
  return true;
}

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
