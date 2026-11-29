import { type Metadata } from "next";
import { Suspense } from "react";

import { requireSession } from "~/server/better-auth/server";
import { features } from "~/server/features"; // [module:realtime]
import { RealtimeRefresh } from "~/modules/realtime/client"; // [module:realtime]
import { HydrateClient, api } from "~/trpc/server";
import { FileManager } from "~/modules/storage/components/file-manager";

export const metadata: Metadata = { title: "Fajlovi" };

/** [module:storage] */
export default async function FilesPage() {
  await requireSession();
  void api.file.list.prefetch();
  void api.file.limits.prefetch();

  return (
    <HydrateClient>
      {/* [module:realtime] start */}
      {features.realtime && (
        <RealtimeRefresh events={["file.uploaded", "file.deleted"]} />
      )}
      {/* [module:realtime] end */}
      <Suspense fallback={<p className="text-muted-foreground">Učitavam…</p>}>
        <FileManager />
      </Suspense>
    </HydrateClient>
  );
}
