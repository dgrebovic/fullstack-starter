import { type Metadata } from "next";
import { Suspense } from "react";

import { Posts } from "~/app/_components/post";
import { requireSession } from "~/server/better-auth/server";
import { features } from "~/server/features"; // [module:realtime]
import { RealtimeRefresh } from "~/modules/realtime/client"; // [module:realtime]
import { HydrateClient, api } from "~/trpc/server";

export const metadata: Metadata = { title: "Beleške" };

export default async function DashboardPage() {
  await requireSession();
  void api.post.listMine.prefetch();

  return (
    <HydrateClient>
      {/* [module:realtime] start */}
      {features.realtime && (
        <RealtimeRefresh events={["post.created", "post.deleted"]} />
      )}
      {/* [module:realtime] end */}
      <Suspense fallback={<p className="text-muted-foreground">Učitavam…</p>}>
        <Posts />
      </Suspense>
    </HydrateClient>
  );
}
