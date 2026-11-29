import "~/styles/globals.css";

import { GeistSans } from "geist/font/sans";
import { type Metadata } from "next";
import { headers } from "next/headers";

import { TRPCReactProvider } from "~/trpc/react";

export const metadata: Metadata = {
  title: { default: "Fullstack starter", template: "%s · Fullstack starter" },
  description: "Next.js + tRPC + Drizzle + Better Auth",
  icons: [{ rel: "icon", url: "/favicon.ico" }],
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Čitanje zaglavlja čini sve stranice dinamičkim: CSP nonce je drugačiji za svaki zahtev,
  // pa statički prerenderovan HTML ne bi imao ispravan nonce.
  await headers();

  return (
    <html lang="sr" className={GeistSans.variable}>
      <body className="min-h-screen font-sans antialiased">
        <TRPCReactProvider>{children}</TRPCReactProvider>
      </body>
    </html>
  );
}
