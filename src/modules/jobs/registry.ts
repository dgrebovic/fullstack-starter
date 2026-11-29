import { lt } from "drizzle-orm";
import { z } from "zod";

import {
  renderTemplateByName,
  sendEmail,
  type TemplateName,
} from "~/modules/email";
import { cleanupRateLimits } from "~/modules/rate-limit/limiter"; // [module:rate-limit]
import { cleanupPendingUploads } from "~/modules/storage"; // [module:storage]
import { db } from "~/server/db";
import { session, verification } from "~/server/db/auth-schema";
import { logger } from "~/server/logger";
import { templates } from "~/modules/email/templates";
import { defineJob, type AnyJobDefinition } from "./types";

const templateNames = Object.keys(templates) as [
  TemplateName,
  ...TemplateName[],
];

/**
 * [module:jobs] Svi poslovi aplikacije. Novi posao = nova stavka ovde.
 * Ime posla je stabilan identifikator (čuva se u bazi): ne preimenuj postojeći,
 * već dodaj novi i ukloni stari kad se red isprazni.
 */
export const registry = {
  "email.send": defineJob({
    schema: z.object({
      to: z.string().email(),
      template: z.enum(templateNames),
      data: z.record(z.unknown()),
    }),
    handler: async ({ to, template, data }) => {
      const rendered = renderTemplateByName(template, data);
      await sendEmail({ to, ...rendered });
    },
    retryLimit: 5,
    retryDelay: 30,
  }),

  /** Svakog dana u 03:15 UTC. Svaki modul čisti svoje podatke. */
  "maintenance.cleanup": defineJob({
    schema: z.object({}).passthrough(),
    cron: "15 3 * * *",
    handler: async () => {
      const now = new Date();
      const sessions = await db
        .delete(session)
        .where(lt(session.expiresAt, now))
        .returning({ id: session.id });
      const verifications = await db
        .delete(verification)
        .where(lt(verification.expiresAt, now))
        .returning({ id: verification.id });
      const rateLimits = await cleanupRateLimits(); // [module:rate-limit]
      const uploads = await cleanupPendingUploads(); // [module:storage]
      logger.info("maintenance.cleanup", {
        sessions: sessions.length,
        verifications: verifications.length,
        rateLimits, // [module:rate-limit]
        uploads, // [module:storage]
      });
    },
    retryLimit: 2,
  }),
} satisfies Record<string, AnyJobDefinition>;

export type JobName = keyof typeof registry;
