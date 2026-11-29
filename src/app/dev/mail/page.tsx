import { notFound } from "next/navigation";

import { env } from "~/env";
import { readOutbox } from "~/modules/email";
import { features } from "~/server/features";
import { dataPath } from "~/server/paths";

export const metadata = { title: "Poslati emailovi (razvoj)" };

/**
 * [module:dev-mail] Pregled emailova koje je poslao console provajder.
 * Postoji samo van produkcije, sa EMAIL_PROVIDER=console.
 */
export default async function DevMailPage() {
  if (!features.devMailbox) notFound();
  const emails = await readOutbox(dataPath(env.EMAIL_OUTBOX_DIR));

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <h1 className="text-xl font-semibold">Poslati emailovi</h1>
      <p className="text-muted-foreground text-sm">
        Razvojni pregled ({env.EMAIL_OUTBOX_DIR}). Najnoviji prvi.
      </p>
      {emails.length === 0 ? (
        <p>Još nema poslatih emailova.</p>
      ) : (
        <ul className="space-y-4">
          {emails.slice(0, 50).map((m) => (
            <li
              key={m.id}
              className="border-border space-y-2 rounded-md border p-4"
            >
              <p className="font-medium">{m.subject}</p>
              <p className="text-muted-foreground text-sm">
                Za: {m.to} · {new Date(m.sentAt).toLocaleString("sr-Latn")}
              </p>
              <pre className="overflow-x-auto text-sm whitespace-pre-wrap">
                {m.text}
              </pre>
              {[...m.text.matchAll(/https?:\/\/\S+/g)].map(([url]) => (
                <a
                  key={url}
                  href={url}
                  className="text-primary block truncate text-sm underline"
                >
                  {url}
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
