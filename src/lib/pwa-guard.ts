// Where the offline service worker may register. Kept free of build-only imports so it can be tested.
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
  return true;
}
