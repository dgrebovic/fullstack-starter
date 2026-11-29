import { TRPCError } from "@trpc/server";

import { env } from "~/env";
import { middleware } from "~/server/api/trpc";
import { getClientIp, getLimiter } from "./limiter";

/**
 * [module:rate-limit] tRPC middleware.
 *   create: protectedProcedure.use(rateLimit({ name: "post.create", limit: 30, windowSec: 60 }))
 * by: "user" (podrazumevano kad postoji sesija) ili "ip".
 */
export function rateLimit(opts: {
  name: string;
  limit: number;
  windowSec: number;
  by?: "user" | "ip";
}) {
  return middleware(async ({ ctx, next }) => {
    if (!env.RATE_LIMIT_ENABLED) return next();

    const userId = ctx.session?.user.id;
    const subject =
      opts.by === "ip" || !userId
        ? `ip:${getClientIp(ctx.headers)}`
        : `user:${userId}`;
    const result = await getLimiter().hit(
      `${opts.name}:${subject}`,
      opts.limit,
      opts.windowSec,
    );

    if (!result.allowed) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: `Previše zahteva. Pokušaj ponovo za ${result.retryAfter} s.`,
      });
    }
    return next();
  });
}
