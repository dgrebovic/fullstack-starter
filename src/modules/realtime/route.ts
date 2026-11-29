import { env } from "~/env";
import { auth } from "~/server/better-auth";
import { logger } from "~/server/logger";
import { subscribe } from "./bus";
import type { Topic } from "./events";

/**
 * [module:realtime] SSE endpoint (/api/realtime). Korisnik dobija događaje sa svoje teme
 * i teme aktivne organizacije (Better Auth postavlja activeOrganizationId samo članovima).
 */
const HEARTBEAT_MS = 25_000;

export async function GET(req: Request) {
  if (!env.REALTIME_ENABLED)
    return new Response("Realtime je isključen", { status: 404 });

  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const topics: Topic[] = [`user:${session.user.id}`];
  // [module:organizations] start
  const orgId = (session.session as { activeOrganizationId?: string | null })
    .activeOrganizationId;
  if (orgId) topics.push(`org:${orgId}`);
  // [module:organizations] end

  const encoder = new TextEncoder();
  let cleanup: () => void = () => undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const unsubscribe = await subscribe(topics, (e) => {
        send(`event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`);
      });
      const heartbeat = setInterval(() => send(`: ping\n\n`), HEARTBEAT_MS);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* već zatvoren */
        }
      };
      req.signal.addEventListener("abort", cleanup, { once: true });

      // retry: koliko browser čeka pre ponovnog povezivanja posle prekida.
      send(`retry: 3000\nevent: ready\ndata: {}\n\n`);
      logger.debug("realtime.connected", { topics });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // nginx: ne baferuj stream
    },
  });
}
