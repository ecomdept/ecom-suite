import "server-only";

import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { isAppRole, normalizeRoles, type AppRole } from "@/lib/auth/roles";

function stringClaim(value: unknown) {
  return typeof value === "string" ? value : "";
}

/**
 * The signed-in user with their roles, resolved once per request.
 *
 * Permission flags follow the primary role, which is always the highest
 * privilege role and matches what the database policies enforce. `roles`
 * includes additional roles and drives which views are shown.
 */
export const getViewer = cache(async () => {
  const { supabase, claims } = await requireUser();
  const id = stringClaim(claims.sub);
  const email = stringClaim(claims.email);
  const metadata = claims.user_metadata && typeof claims.user_metadata === "object"
    ? claims.user_metadata as Record<string, unknown>
    : {};

  const [{ data: roleRecord }, { data: profile }] = await Promise.all([
    supabase.from("user_roles").select("role, additional_roles").eq("user_id", id).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", id).maybeSingle(),
  ]);

  const primaryRole: AppRole | null = roleRecord?.role && isAppRole(roleRecord.role) ? roleRecord.role : null;
  const roles = normalizeRoles([
    ...(primaryRole ? [primaryRole] : []),
    ...((roleRecord?.additional_roles as string[] | null) ?? []),
  ]);
  const name = profile?.full_name || stringClaim(metadata.full_name) || email.split("@")[0] || "there";

  const isAdmin = primaryRole === "admin";
  const isProjectManager = primaryRole === "project_manager";
  const isManager = isAdmin || isProjectManager;
  const isClient = primaryRole === "client";
  const isContributor = primaryRole === "developer" || primaryRole === "designer";

  return {
    supabase,
    id,
    email,
    name,
    firstName: name.split(" ")[0],
    primaryRole,
    roles,
    isAdmin,
    isProjectManager,
    isManager,
    isClient,
    isContributor,
    isAgency: isManager || isContributor,
  };
});

export type Viewer = Awaited<ReturnType<typeof getViewer>>;
