import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { rateLimit } from "~/modules/rate-limit"; // [module:rate-limit]
import { publish } from "~/modules/realtime"; // [module:realtime]
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { posts } from "~/server/db/schema";

/**
 * Primer domenskog routera. Obrazac za svaki novi domen:
 *   1. tabela u schema.ts  →  npm run db:generate && npm run db:migrate
 *   2. router u routers/   →  registracija u root.ts
 *   3. ulaz uvek validiran Zod-om, pristup uvek ograničen na ctx.session.user
 */
export const postRouter = createTRPCRouter({
  hello: publicProcedure
    .input(z.object({ text: z.string().max(100) }))
    .query(({ input }) => ({ greeting: `Zdravo, ${input.text}` })),

  create: protectedProcedure
    .use(rateLimit({ name: "post.create", limit: 30, windowSec: 60 })) // [module:rate-limit]
    .input(z.object({ name: z.string().trim().min(1).max(256) }))
    .mutation(async ({ ctx, input }) => {
      const [created] = await ctx.db
        .insert(posts)
        .values({ name: input.name, createdById: ctx.session.user.id })
        .returning();
      // [module:realtime] start
      await publish(`user:${ctx.session.user.id}`, "post.created", {
        id: created!.id,
      });
      // [module:realtime] end
      return created!;
    }),

  listMine: protectedProcedure
    .input(
      z
        .object({ limit: z.number().int().min(1).max(100).default(20) })
        .optional(),
    )
    .query(({ ctx, input }) =>
      ctx.db.query.posts.findMany({
        where: eq(posts.createdById, ctx.session.user.id),
        orderBy: [desc(posts.createdAt), desc(posts.id)],
        limit: input?.limit ?? 20,
      }),
    ),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const deleted = await ctx.db
        .delete(posts)
        .where(
          and(
            eq(posts.id, input.id),
            eq(posts.createdById, ctx.session.user.id),
          ),
        )
        .returning({ id: posts.id });
      // Tuđa i nepostojeća beleška daju istu grešku: ne otkrivamo da ID postoji.
      if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
      // [module:realtime] start
      await publish(`user:${ctx.session.user.id}`, "post.deleted", {
        id: input.id,
      });
      // [module:realtime] end
      return { id: input.id };
    }),
});
