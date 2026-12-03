import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";
import { setupServiceWorker } from "@/lib/pwa";

function NotFoundComponent() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "google-site-verification", content: "i0uguwHAE3MG_tljskU-WH1gaZB7od2jPltLA3jeF-E" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#0F172A" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "VerifyHub" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { title: "Verify Number Hub - Buy Virtual Numbers for WhatsApp, Telegram, OTP in Nigeria" },
      { name: "application-name", content: "Verify Number Hub" },
      { name: "description", content: "Buy instant virtual numbers for WhatsApp, Telegram, Gmail, TikTok OTP verification. Cheap, fast, reliable. Pay with Paystack in Nigeria. Get your OTP code in seconds." },
      { name: "keywords", content: "virtual number Nigeria, buy WhatsApp number, OTP number, temporary number, verify number hub, VNH" },
      { property: "og:title", content: "Verify Number Hub - Buy Virtual Numbers in Seconds" },
      { property: "og:description", content: "Get OTP for WhatsApp, Telegram, Gmail instantly. Cheap numbers, instant delivery." },
      { property: "og:image", content: "/logo.png" },
      { property: "og:url", content: "https://verifynumberhub.lovable.app/" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Verify Number Hub" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Sora:wght@600;700;800&family=JetBrains+Mono:wght@500&display=swap" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/icons/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    // iPhone can leave the page scrolled sideways after the keyboard closes; snap it back.
    const reset = () => setTimeout(() => { if (window.scrollX !== 0) window.scrollTo(0, window.scrollY); }, 50);
    window.addEventListener("focusout", reset);
    return () => window.removeEventListener("focusout", reset);
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      // A reset link that lands anywhere other than the reset page must still show the new-password form.
      if (event === "PASSWORD_RECOVERY" && window.location.pathname !== "/reset-password") {
        void router.navigate({ to: "/reset-password", hash: "type=recovery", replace: true });
        return;
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  useEffect(() => {
    void setupServiceWorker().catch((e) => console.warn("Offline support unavailable", e));
  }, []);

  useEffect(() => {
    const tawk = import.meta.env["VITE_TAWK_PROPERTY_ID"] as string | undefined;
    if (!tawk) return;
    const widget = (import.meta.env["VITE_TAWK_WIDGET_ID"] as string | undefined) ?? "default";
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://embed.tawk.to/${tawk}/${widget}`;
    s.charset = "UTF-8";
    s.setAttribute("crossorigin", "*");
    document.body.appendChild(s);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Toaster richColors position="top-center" theme="dark" />
    </QueryClientProvider>
  );
}
