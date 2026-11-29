import { organizationClient } from "better-auth/client/plugins"; // [module:organizations]
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  plugins: [
    organizationClient(), // [module:organizations]
  ],
});

export type Session = typeof authClient.$Infer.Session;
