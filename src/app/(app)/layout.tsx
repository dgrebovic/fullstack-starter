import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "~/components/ui/button";
import { auth } from "~/server/better-auth";
import { requireSession } from "~/server/better-auth/server";
import { features } from "~/server/features"; // [module:billing]

/**
 * Zaštićena zona. Slojevi zaštite:
 *   1. requireSession() u ovom layout-u I u svakoj stranici (renderuju se paralelno)
 *   2. protectedProcedure u tRPC-u: jedina provera na koju se podaci zaista oslanjaju
 */
const nav = [
  { href: "/dashboard", label: "Beleške", show: true },
  { href: "/files", label: "Fajlovi", show: true }, // [module:storage]
  { href: "/organizations", label: "Organizacije", show: true }, // [module:organizations]
  { href: "/billing", label: "Pretplata", show: features.billing }, // [module:billing]
];

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await requireSession();

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <header className="border-border mb-10 flex flex-wrap items-center justify-between gap-4 border-b pb-6">
        <nav aria-label="Glavna navigacija" className="flex flex-wrap gap-1">
          {nav
            .filter((n) => n.show)
            .map((n) => (
              <Button key={n.href} variant="ghost" size="sm" asChild>
                <Link href={n.href}>{n.label}</Link>
              </Button>
            ))}
        </nav>
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground text-sm">
            Prijavljen si kao{" "}
            <span className="text-foreground font-medium">
              {session.user.name}
            </span>
          </span>
          <form
            action={async () => {
              "use server";
              await auth.api.signOut({ headers: await headers() });
              redirect("/");
            }}
          >
            <Button variant="outline" size="sm" type="submit">
              Odjavi se
            </Button>
          </form>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
