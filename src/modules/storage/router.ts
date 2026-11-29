import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { env } from "~/env";
import { rateLimit } from "~/modules/rate-limit"; // [module:rate-limit]
import { publish } from "~/modules/realtime"; // [module:realtime]
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  StorageError,
  confirmUpload,
  createUpload,
  deleteFile,
  getDownloadUrl,
  listFiles,
} from "./index";

const codeFor: Record<StorageError["code"], TRPCError["code"]> = {
  INVALID_TYPE: "BAD_REQUEST",
  TOO_LARGE: "PAYLOAD_TOO_LARGE",
  NOT_FOUND: "NOT_FOUND",
  NOT_UPLOADED: "PRECONDITION_FAILED",
  SIZE_MISMATCH: "BAD_REQUEST",
};

async function mapErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof StorageError) {
      throw new TRPCError({
        code: codeFor[err.code],
        message: err.message,
        cause: err,
      });
    }
    throw err;
  }
}

/** [module:storage] */
export const fileRouter = createTRPCRouter({
  limits: protectedProcedure.query(() => ({
    maxBytes: env.UPLOAD_MAX_BYTES,
    allowedTypes: env.UPLOAD_ALLOWED_TYPES,
  })),

  createUpload: protectedProcedure
    .use(rateLimit({ name: "file.createUpload", limit: 20, windowSec: 60 })) // [module:rate-limit]
    .input(
      z.object({
        name: z.string().trim().min(1).max(255),
        contentType: z.string().min(1).max(100),
        size: z.number().int().positive(),
      }),
    )
    .mutation(({ ctx, input }) =>
      mapErrors(() => createUpload(ctx.session.user.id, input)),
    ),

  confirmUpload: protectedProcedure
    .input(z.object({ fileId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      mapErrors(async () => {
        const file = await confirmUpload(ctx.session.user.id, input.fileId);
        // [module:realtime] start
        await publish(`user:${ctx.session.user.id}`, "file.uploaded", {
          id: file.id,
        });
        // [module:realtime] end
        return file;
      }),
    ),

  list: protectedProcedure.query(({ ctx }) => listFiles(ctx.session.user.id)),

  downloadUrl: protectedProcedure
    .input(z.object({ fileId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      mapErrors(async () => ({
        url: await getDownloadUrl(ctx.session.user.id, input.fileId),
      })),
    ),

  delete: protectedProcedure
    .input(z.object({ fileId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      mapErrors(async () => {
        await deleteFile(ctx.session.user.id, input.fileId);
        // [module:realtime] start
        await publish(`user:${ctx.session.user.id}`, "file.deleted", {
          id: input.fileId,
        });
        // [module:realtime] end
        return { fileId: input.fileId };
      }),
    ),
});
