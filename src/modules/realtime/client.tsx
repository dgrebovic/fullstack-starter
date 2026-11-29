"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type { RealtimeEventName, RealtimeEvents } from "./events";

type Handlers = {
  [E in RealtimeEventName]?: (data: RealtimeEvents[E]) => void;
};

/**
 * [module:realtime] Jedna SSE konekcija po pozivu hook-a. EventSource se sam
 * ponovo povezuje posle prekida; "connected" služi za prikaz statusa.
 *
 *   useRealtime({ "post.created": () => utils.post.listMine.invalidate() });
 */
export function useRealtime(handlers: Handlers, enabled = true) {
  const ref = useRef(handlers);
  ref.current = handlers;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return;
    const es = new EventSource("/api/realtime");
    const names = new Set<string>(Object.keys(ref.current));

    const onMessage = (ev: MessageEvent<string>) => {
      const fn = ref.current[ev.type as RealtimeEventName] as
        ((d: unknown) => void) | undefined;
      fn?.(JSON.parse(ev.data));
    };
    for (const n of names) es.addEventListener(n, onMessage);
    es.addEventListener("ready", () => setConnected(true));
    es.onerror = () => setConnected(false);

    return () => {
      for (const n of names) es.removeEventListener(n, onMessage);
      es.close();
    };
  }, [enabled]);

  return { connected };
}

/**
 * Samostalna komponenta: na zadate događaje osvežava aktivne tRPC upite i prikazuje status.
 * Stranica je renderuje samo kad je modul uključen, pa ostale komponente ne znaju za realtime:
 *
 *   {features.realtime && <RealtimeRefresh events={["post.created", "post.deleted"]} />}
 */
export function RealtimeRefresh({ events }: { events: RealtimeEventName[] }) {
  const queryClient = useQueryClient();
  const handlers = Object.fromEntries(
    events.map((e) => [e, () => void queryClient.invalidateQueries()]),
  ) as Handlers;
  const { connected } = useRealtime(handlers);

  return (
    <p
      className="text-muted-foreground text-right text-xs"
      data-testid="realtime-status"
      aria-live="polite"
    >
      {connected ? "Uživo" : "Povezujem…"}
    </p>
  );
}
