import Link from "next/link";

import { Button } from "~/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">Ova stranica ne postoji</h1>
      <p className="text-muted-foreground">
        Link je možda zastareo ili pogrešno ukucan.
      </p>
      <div>
        <Button asChild>
          <Link href="/">Idi na početnu</Link>
        </Button>
      </div>
    </main>
  );
}
