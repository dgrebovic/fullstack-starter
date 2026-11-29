import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { type NextRequest } from "next/server";

import { appRouter } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { logger, serializeError } from "~/server/logger";

const handler = (req: NextRequest) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createTRPCContext({ headers: req.headers }),
    onError: ({ path, error, type }) => {
      // Klijentske greške (UNAUTHORIZED, BAD_REQUEST…) su očekivane; loguju se samo serverske.
      const isServerError = error.code === "INTERNAL_SERVER_ERROR";
      if (isServerError) {
        logger.error("trpc.error", {
          path,
          type,
          code: error.code,
          error: serializeError(error.cause ?? error),
        });
      } else {
        logger.debug("trpc.client_error", { path, code: error.code });
      }
    },
  });

export { handler as GET, handler as POST };
