import { redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

// Blocks admin pages before they render; the database policies still enforce access on every query.
export async function requireAdminPage() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw redirect({ to: "/auth" });
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: data.user.id, _role: "admin" });
  if (!isAdmin) throw redirect({ to: "/dashboard" });
}
