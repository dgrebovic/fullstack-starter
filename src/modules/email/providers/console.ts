import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { logger } from "~/server/logger";
import type { EmailMessage, EmailProvider } from "../types";

export type StoredEmail = EmailMessage & {
  id: string;
  from: string;
  sentAt: string;
};

/**
 * Razvojni provajder: ne šalje ništa, već upisuje poruku kao JSON u outbox direktorijum.
 * Koriste ga /dev/mail stranica i testovi (čitaju linkove iz poslatih poruka).
 */
export function createConsoleProvider(dir: string): EmailProvider {
  return {
    name: "console",
    async send(message) {
      const id = `${Date.now()}-${randomUUID()}`;
      const stored: StoredEmail = {
        ...message,
        id,
        sentAt: new Date().toISOString(),
      };
      await mkdir(dir, { recursive: true });
      await writeFile(
        path.join(dir, `${id}.json`),
        JSON.stringify(stored, null, 2),
      );
      logger.info("email.console", {
        to: message.to,
        subject: message.subject,
        tag: message.tag,
      });
      return { id };
    },
  };
}

/** Najnovije poruke prve. */
export async function readOutbox(dir: string): Promise<StoredEmail[]> {
  let files: string[];
  try {
    files = await readdir(dir);
  } catch {
    return [];
  }
  const emails = await Promise.all(
    files
      .filter((f) => f.endsWith(".json"))
      .map(
        async (f) =>
          JSON.parse(await readFile(path.join(dir, f), "utf8")) as StoredEmail,
      ),
  );
  return emails.sort((a, b) => b.id.localeCompare(a.id));
}

export async function clearOutbox(dir: string) {
  await rm(dir, { recursive: true, force: true });
}
