import { asc, eq } from "drizzle-orm";

import { createTRPCRouter } from "~/server/api/trpc";
import { user } from "~/server/db/auth-schema";
import { member, organization } from "./schema";
import { orgProcedure, requireOrgRole } from "./trpc";

/**
 * [module:organizations] Kreiranje, pozivi i promena aktivne organizacije idu kroz
 * Better Auth klijent (authClient.organization.*). Ovde su upiti nad podacima
 * organizacije i primer procedure ograničene na ulogu.
 */
export const organizationRouter = createTRPCRouter({
  current: orgProcedure.query(async ({ ctx }) => {
    const org = await ctx.db.query.organization.findFirst({
      where: eq(organization.id, ctx.org.id),
    });
    return { organization: org!, role: ctx.org.role };
  }),

  members: orgProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: member.id,
        role: member.role,
        userId: user.id,
        name: user.name,
        email: user.email,
        joinedAt: member.createdAt,
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.organizationId, ctx.org.id))
      .orderBy(asc(member.createdAt)),
  ),

  /** Primer: samo vlasnik i admin vide pozive na čekanju. */
  pendingInvitations: orgProcedure
    .use(requireOrgRole("owner", "admin"))
    .query(({ ctx }) =>
      ctx.db.query.invitation.findMany({
        where: (i, { and, eq }) =>
          and(eq(i.organizationId, ctx.org.id), eq(i.status, "pending")),
        orderBy: (i, { desc }) => [desc(i.createdAt)],
      }),
    ),
});
