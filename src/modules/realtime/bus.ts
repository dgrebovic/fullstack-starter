import postgres from "postgres";
import { sql } from "drizzle-orm";

import { env } from "~/env";
import { db } from "~/server/db";
import { logger, serializeError } from "~/server/logger";
import {
  MAX_PAYLOAD_BYTES,
  type Envelope,
  type RealtimeEventName,
  type RealtimeEvents,
  type Topic,
} from "./events";

/**
 * Pub/sub preko Postgres LISTEN/NOTIFY. Svaka instanca aplikacije drži JEDNU
 * dodatnu konekciju za LISTEN i deli događaje svojim SSE klijentima u memoriji.
 */
export const CHANNEL = "app_events";

type Listener = (e: Envelope) => void;
const listeners = new Map<Topic, Set<Listener>>();
let listenConn: postgres.Sql | undefined;
let listening: Promise<void> | undefined;

function dispatch(raw: string) {
  let envelope: Envelope;
  try {
    envelope = JSON.parse(raw) as Envelope;
  } catch {
    logger.warn("realtime.bad_payload");
    return;
  }
  for (const fn of listeners.get(envelope.topic) ?? []) {
    try {
      fn(envelope);
    } catch (err) {
      logger.warn("realtime.listener_error", { error: serializeError(err) });
    }
  }
}

async function ensureListening() {
  listening ??= (async () => {
    listenConn = postgres(env.DATABASE_URL, { max: 1, idle_timeout: 0 });
    // postgres.js automatski obnavlja LISTEN posle prekida konekcije.
    await listenConn.listen(CHANNEL, dispatch);
    logger.debug("realtime.listening", { channel: CHANNEL });
  })().catch((err) => {
    listening = undefined;
    throw err;
  });
  await listening;
}

export async function subscribe(
  topics: Topic[],
  fn: Listener,
): Promise<() => void> {
  await ensureListening();
  for (const t of topics) {
    let set = listeners.get(t);
    if (!set) listeners.set(t, (set = new Set()));
    set.add(fn);
  }
  return () => {
    for (const t of topics) {
      const set = listeners.get(t);
      set?.delete(fn);
      if (set?.size === 0) listeners.delete(t);
    }
  };
}

/**
 * Objavljuje događaj. Nikad ne baca: realtime je "best effort" i ne sme da obori
 * mutaciju koja je već upisana u bazu. Klijenti ionako osvežavaju podatke pri povratku.
 */
export async function publish<E extends RealtimeEventName>(
  topic: Topic,
  event: E,
  data: RealtimeEvents[E],
): Promise<boolean> {
  if (!env.REALTIME_ENABLED) return false;
  const payload = JSON.stringify({ topic, event, data } satisfies Envelope<E>);
  if (Buffer.byteLength(payload) > MAX_PAYLOAD_BYTES) {
    logger.error("realtime.payload_too_large", {
      event,
      bytes: Buffer.byteLength(payload),
    });
    return false;
  }
  try {
    await db.execute(sql`select pg_notify(${CHANNEL}, ${payload})`);
    return true;
  } catch (err) {
    logger.warn("realtime.publish_failed", {
      event,
      error: serializeError(err),
    });
    return false;
  }
}

export function subscriberCount() {
  let n = 0;
  for (const s of listeners.values()) n += s.size;
  return n;
}

/** Za testove i gašenje procesa. */
export async function closeRealtime() {
  listeners.clear();
  const conn = listenConn;
  listenConn = undefined;
  listening = undefined;
  await conn?.end({ timeout: 2 });
}
