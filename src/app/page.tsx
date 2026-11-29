import { redirect } from "next/navigation";

import { AuthForm } from "~/app/_components/auth-form";
import { safeRedirect } from "~/lib/safe-redirect";
import { getSession } from "~/server/better-auth/server";
import { features } from "~/server/features";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; verified?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirect(params.next);
  const session = await getSession();
  if (session) redirect(next);

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6 py-16">
      <AuthForm
        githubEnabled={features.github}
        next={next}
        verificationRequired={features.emailVerificationRequired}
      />
    </main>
  );
}
