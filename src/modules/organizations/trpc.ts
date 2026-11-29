import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";

import { middleware, protectedProcedure } from "~/server/api/trpc";
import { member } from "./schema";

/**
 * [module:organizations]
 * orgProcedure: zahteva aktivnu organizaciju i proverava članstvo U BAZI pri svakom
 * pozivu (uloga se može promeniti ili član ukloniti dok je sesija aktivna).
 *
 *   orgProcedure.use(requireOrgRole("owner", "admin")).mutation(...)
 */
export type OrgRole = "owner" | "admin" | "member";

export const orgProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const orgId = (
    ctx.session.session as { activeOrganizationId?: string | null }
  ).activeOrganizationId;
  if (!orgId) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Izaberi organizaciju.",
    });
  }
  const m = await ctx.db.query.member.findFirst({
    where: and(
      eq(member.organizationId, orgId),
      eq(member.userId, ctx.session.user.id),
    ),
  });
  if (!m)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Nisi član ove organizacije.",
    });

  return next({
    ctx: { org: { id: orgId, role: m.role as OrgRole, memberId: m.id } },
  });
});

export function requireOrgRole(...roles: OrgRole[]) {
  return middleware(async ({ ctx, next }) => {
    const role = (ctx as { org?: { role: OrgRole } }).org?.role;
    if (!role || !roles.includes(role)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Nemaš potrebnu ulogu.",
      });
    }
    return next();
  });
}
