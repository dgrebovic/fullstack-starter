export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Za grupisanje i pretragu u logovima/outbox-u, npr. "verify-email". */
  tag?: string;
};

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage & { from: string }): Promise<{ id: string }>;
}
