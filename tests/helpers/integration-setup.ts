import { rm } from "node:fs/promises";
import { afterAll, beforeEach } from "vitest";

import { env } from "~/env";
import { getJobDriver } from "~/modules/jobs";
import { closeRealtime } from "~/modules/realtime"; // [module:realtime]
import { dataPath } from "~/server/paths";
import { resetDatabase } from "./db";

/** Pre svakog testa: prazna baza, prazan outbox i storage. Svaki test kreće od nule. */
beforeEach(async () => {
  await getJobDriver().drain();
  await resetDatabase();
  await rm(dataPath(env.EMAIL_OUTBOX_DIR), { recursive: true, force: true });
  await rm(dataPath(env.STORAGE_LOCAL_DIR), { recursive: true, force: true }); // [module:storage]
});

afterAll(async () => {
  await getJobDriver().drain();
  await closeRealtime(); // [module:realtime]
});
