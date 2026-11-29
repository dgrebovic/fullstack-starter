/**
 * [module:realtime] Katalog događaja. Događaji nose samo ID-jeve: klijent posle
 * događaja ponovo učitava podatke kroz tRPC, gde važe sva pravila pristupa.
 * (Postgres NOTIFY ograničava payload na ~8 KB, a podaci u događaju bi zaobišli autorizaciju.)
 */
export type RealtimeEvents = {
  "post.created": { id: number };
  "post.deleted": { id: number };
  "file.uploaded": { id: string };
  "file.deleted": { id: string };
  "org.members_changed": { organizationId: string };
};

export type RealtimeEventName = keyof RealtimeEvents;

export type Topic = `user:${string}` | `org:${string}`;

export type Envelope<E extends RealtimeEventName = RealtimeEventName> = {
  topic: Topic;
  event: E;
  data: RealtimeEvents[E];
};

export const MAX_PAYLOAD_BYTES = 7500;
