import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { runCatalogSync } from "@/lib/fivesim-sync.server";

export const Route = createFileRoute("/api/public/jobs/sync-5sim-catalog")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        try {
          return Response.json(await runCatalogSync());
        } catch (error) {
          console.error("5sim catalog sync failed", error);
          return Response.json({ status: "failed" }, { status: 500 });
        }
      },
    },
  },
});
