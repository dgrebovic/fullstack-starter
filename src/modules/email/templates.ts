import type { EmailMessage } from "./types";

/**
 * Šabloni su obične funkcije: tipizirani ulaz, HTML + tekst verzija.
 * Za bogatiji dizajn zameni telo sa react-email, potpis funkcija ostaje isti.
 */

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

function layout(
  title: string,
  body: string,
  action?: { label: string; url: string },
) {
  const button = action
    ? `<p style="margin:24px 0"><a href="${escape(action.url)}" style="background:#1f5c4a;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">${escape(action.label)}</a></p>
       <p style="color:#5d6461;font-size:13px">Ako dugme ne radi, otvori ovaj link:<br>${escape(action.url)}</p>`
    : "";
  return `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#1c1f1e;max-width:520px;margin:0 auto;padding:24px">
<h1 style="font-size:20px">${escape(title)}</h1>${body}${button}</body></html>`;
}

export type TemplateName = keyof typeof templates;
type Rendered = Pick<EmailMessage, "subject" | "html" | "text" | "tag">;

export const templates = {
  "verify-email": (d: { name: string; url: string }): Rendered => ({
    tag: "verify-email",
    subject: "Potvrdi email adresu",
    html: layout(
      "Potvrdi email adresu",
      `<p>Zdravo ${escape(d.name)}, potvrdi adresu da bi završio registraciju.</p>`,
      { label: "Potvrdi email", url: d.url },
    ),
    text: `Zdravo ${d.name}, potvrdi email adresu: ${d.url}`,
  }),

  "reset-password": (d: { name: string; url: string }): Rendered => ({
    tag: "reset-password",
    subject: "Promena lozinke",
    html: layout(
      "Promena lozinke",
      `<p>Zdravo ${escape(d.name)}, primili smo zahtev za promenu lozinke. Ako ga nisi ti poslao, ignoriši ovu poruku.</p>`,
      { label: "Postavi novu lozinku", url: d.url },
    ),
    text: `Zdravo ${d.name}, novu lozinku postavi ovde: ${d.url}\nAko nisi tražio promenu, ignoriši ovu poruku.`,
  }),

  "account-exists": (d: {
    name: string;
    signInUrl: string;
    resetUrl: string;
  }): Rendered => ({
    tag: "account-exists",
    subject: "Već imaš nalog",
    html: layout(
      "Već imaš nalog",
      `<p>Zdravo ${escape(d.name)}, neko (verovatno ti) je pokušao da napravi nalog sa ovom adresom, ali nalog već postoji. Ako se ne sećaš lozinke, <a href="${escape(d.resetUrl)}">postavi novu</a>.</p>`,
      { label: "Prijavi se", url: d.signInUrl },
    ),
    text: `Zdravo ${d.name}, nalog sa ovom adresom već postoji. Prijava: ${d.signInUrl}\nZaboravljena lozinka: ${d.resetUrl}`,
  }),

  welcome: (d: { name: string; url: string }): Rendered => ({
    tag: "welcome",
    subject: "Dobro došao",
    html: layout(`Dobro došao, ${d.name}`, "<p>Nalog je spreman.</p>", {
      label: "Otvori aplikaciju",
      url: d.url,
    }),
    text: `Dobro došao, ${d.name}. Nalog je spreman: ${d.url}`,
  }),

  // [module:organizations] start
  "org-invitation": (d: {
    inviterName: string;
    organizationName: string;
    role: string;
    url: string;
  }): Rendered => ({
    tag: "org-invitation",
    subject: `Poziv u ${d.organizationName}`,
    html: layout(
      `Poziv u ${d.organizationName}`,
      `<p>${escape(d.inviterName)} te poziva u <strong>${escape(d.organizationName)}</strong> sa ulogom „${escape(d.role)}“.</p>`,
      { label: "Prihvati poziv", url: d.url },
    ),
    text: `${d.inviterName} te poziva u ${d.organizationName} (uloga: ${d.role}). Prihvati: ${d.url}`,
  }),
  // [module:organizations] end
} as const;

export type TemplateData<T extends TemplateName> = Parameters<
  (typeof templates)[T]
>[0];
