import { billingRouter } from "~/modules/billing/router"; // [module:billing]
import { organizationRouter } from "~/modules/organizations/router"; // [module:organizations]
import { fileRouter } from "~/modules/storage/router"; // [module:storage]
import { postRouter } from "~/server/api/routers/post";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

/** Svi routeri aplikacije. */
export const appRouter = createTRPCRouter({
  post: postRouter,
  file: fileRouter, // [module:storage]
  billing: billingRouter, // [module:billing]
  organization: organizationRouter, // [module:organizations]
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
