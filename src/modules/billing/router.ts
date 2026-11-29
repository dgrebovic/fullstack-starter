import { TRPCError } from "@trpc/server";

import { rateLimit } from "~/modules/rate-limit"; // [module:rate-limit]
import {
  createTRPCRouter,
  middleware,
  protectedProcedure,
} from "~/server/api/trpc";
import { features } from "~/server/features";
import {
  BillingError,
  createCheckoutSession,
  createPortalSession,
  getEntitlements,
  type Plan,
} from "./service";

const billingEnabled = middleware(({ next }) => {
  if (!features.billing) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Plaćanja nisu uključena.",
    });
  }
  return next();
});

async function mapErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof BillingError) {
      throw new TRPCError({
        code: err.code === "ALREADY_SUBSCRIBED" ? "CONFLICT" : "NOT_FOUND",
        message: err.message,
        cause: err,
      });
    }
    throw err;
  }
}

/**
 * Zaštita plaćenih funkcija:
 *   protectedProcedure.use(requirePlan("pro")).mutation(...)
 * Bez uključenog billing-a svi su "pro" (aplikacija bez naplate radi normalno).
 */
export function requirePlan(plan: Exclude<Plan, "free">) {
  return middleware(async ({ ctx, next }) => {
    if (!features.billing) return next();
    const userId = (ctx as { session?: { user: { id: string } } }).session?.user
      .id;
    if (!userId) throw new TRPCError({ code: "UNAUTHORIZED" });
    const ent = await getEntitlements(userId);
    if (ent.plan !== plan) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Potreban je plaćeni plan.",
      });
    }
    return next();
  });
}

/** [module:billing] */
export const billingRouter = createTRPCRouter({
  status: protectedProcedure.query(async ({ ctx }) => {
    if (!features.billing) return { enabled: false as const };
    const ent = await getEntitlements(ctx.session.user.id);
    return {
      enabled: true as const,
      plan: ent.plan,
      paymentIssue: ent.paymentIssue,
      currentPeriodEnd: ent.subscription?.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: ent.subscription?.cancelAtPeriodEnd ?? false,
    };
  }),

  createCheckout: protectedProcedure
    .use(billingEnabled)
    .use(rateLimit({ name: "billing.checkout", limit: 5, windowSec: 60 })) // [module:rate-limit]
    .mutation(({ ctx }) =>
      mapErrors(async () => ({
        url: await createCheckoutSession(ctx.session.user),
      })),
    ),

  createPortal: protectedProcedure.use(billingEnabled).mutation(({ ctx }) =>
    mapErrors(async () => ({
      url: await createPortalSession(ctx.session.user.id),
    })),
  ),
});
