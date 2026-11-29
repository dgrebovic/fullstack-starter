import type { EmailProvider } from "../types";

/**
 * Resend preko HTTP API-ja, bez SDK zavisnosti. Za drugog provajdera (Postmark, SES)
 * napravi novi fajl sa istim interfejsom i dodaj ga u ../index.ts.
 */
export function createResendProvider(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): EmailProvider {
  return {
    name: "resend",
    async send(message) {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: message.from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          tags: message.tag
            ? [{ name: "category", value: message.tag }]
            : undefined,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        // Status ostaje u poruci: job retry odlučuje da li ima smisla ponoviti.
        throw new Error(`Resend ${res.status}: ${body.slice(0, 300)}`);
      }
      const data = (await res.json()) as { id: string };
      return { id: data.id };
    },
  };
}
