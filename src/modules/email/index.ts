import { env } from "~/env";
import { logger, serializeError } from "~/server/logger";
import { dataPath } from "~/server/paths";

import { createConsoleProvider } from "./providers/console";
import { createResendProvider } from "./providers/resend";
import { templates, type TemplateData, type TemplateName } from "./templates";
import type { EmailMessage, EmailProvider } from "./types";

/**
 * [module:email] Javni API modula. Ostatak aplikacije koristi samo sendEmail/sendTemplate.
 *
 * Auth emailove (potvrda, reset) ne šalji direktno odavde, već kroz jobs modul
 * (enqueue("email.send")): tako dobijaju retry i ne usporavaju HTTP odgovor.
 */
let provider: EmailProvider | undefined;

export function getEmailProvider(): EmailProvider {
  provider ??=
    env.EMAIL_PROVIDER === "resend"
      ? createResendProvider(env.RESEND_API_KEY ?? "")
      : createConsoleProvider(dataPath(env.EMAIL_OUTBOX_DIR));
  return provider;
}

/** Samo za testove: zameni provajdera (npr. lažnim koji pamti poruke). */
export function setEmailProviderForTests(p: EmailProvider | undefined) {
  provider = p;
}

export async function sendEmail(message: EmailMessage) {
  const p = getEmailProvider();
  try {
    const result = await p.send({ ...message, from: env.EMAIL_FROM });
    logger.debug("email.sent", {
      provider: p.name,
      tag: message.tag,
      id: result.id,
    });
    return result;
  } catch (err) {
    logger.error("email.failed", {
      provider: p.name,
      tag: message.tag,
      error: serializeError(err),
    });
    throw err;
  }
}

export function renderTemplate<T extends TemplateName>(
  name: T,
  data: TemplateData<T>,
) {
  const render = templates[name] as (
    d: TemplateData<T>,
  ) => ReturnType<(typeof templates)[T]>;
  return render(data);
}

/**
 * Render po imenu sa netipiziranim podacima: za jobs modul, koji podatke čita iz reda.
 * Tipiziranost obezbeđuje enqueueEmail na strani koja posao dodaje.
 */
export function renderTemplateByName(
  name: TemplateName,
  data: Record<string, unknown>,
) {
  const render = templates[name] as unknown as (d: Record<string, unknown>) => {
    subject: string;
    html: string;
    text: string;
    tag?: string;
  };
  return render(data);
}

export async function sendTemplate<T extends TemplateName>(
  to: string,
  name: T,
  data: TemplateData<T>,
) {
  return sendEmail({ to, ...renderTemplate(name, data) });
}

export { readOutbox, type StoredEmail } from "./providers/console";
export type { EmailMessage, EmailProvider } from "./types";
export type { TemplateName, TemplateData } from "./templates";
