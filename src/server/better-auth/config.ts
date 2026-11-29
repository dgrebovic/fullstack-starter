import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins"; // [module:organizations]

import { env } from "~/env";
import { enqueueEmail } from "~/modules/jobs";
import { appUrl, features } from "~/server/features";
import { db } from "~/server/db";
import * as schema from "~/server/db/schema";

export const auth = betterAuth({
  baseURL: appUrl,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    // Eksplicitno mapiranje modela na tabele: jasno je šta Better Auth sme da dira.
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      organization: schema.organization, // [module:organizations]
      member: schema.member, // [module:organizations]
      invitation: schema.invitation, // [module:organizations]
      rateLimit: schema.authRateLimit, // [module:rate-limit]
    },
  }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    requireEmailVerification: features.emailVerificationRequired,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    // [module:jobs] [module:email] Kroz red poslova: retry, i odgovor ne zavisi od toga
    // da li korisnik postoji (vreme odgovora ne otkriva registrovane adrese).
    sendResetPassword: async ({ user, url }) => {
      await enqueueEmail(user.email, "reset-password", {
        name: user.name,
        url,
      });
    },
    // Registracija sa postojećom adresom vraća isti odgovor kao uspešna (ne otkriva ko ima
    // nalog), a pravom vlasniku javljamo emailom da nalog već postoji.
    onExistingUserSignUp: async ({ user }) => {
      await enqueueEmail(user.email, "account-exists", {
        name: user.name,
        signInUrl: `${appUrl}/`,
        resetUrl: `${appUrl}/forgot-password`,
      });
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: features.emailVerificationRequired,
    autoSignInAfterVerification: true,
    expiresIn: 24 * 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      await enqueueEmail(user.email, "verify-email", { name: user.name, url });
    },
    // Dobrodošlica tek kad je adresa potvrđena, da ne stižu dva emaila odjednom.
    afterEmailVerification: async (user) => {
      await enqueueEmail(user.email, "welcome", {
        name: user.name,
        url: `${appUrl}/dashboard`,
      });
    },
  },

  socialProviders: features.github
    ? {
        github: {
          clientId: env.BETTER_AUTH_GITHUB_CLIENT_ID!,
          clientSecret: env.BETTER_AUTH_GITHUB_CLIENT_SECRET!,
        },
      }
    : {},

  // [module:rate-limit] start
  // Limiti na auth endpointima (brute-force zaštita prijave).
  rateLimit: {
    enabled: env.RATE_LIMIT_ENABLED,
    storage: env.RATE_LIMIT_DRIVER === "database" ? "database" : "memory",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
    },
  },
  // [module:rate-limit] end

  advanced: {
    ipAddress: { ipAddressHeaders: [env.TRUSTED_IP_HEADER] },
    // Better Auth podrazumevano ISKLJUČUJE proveru origin-a (CSRF) kad je NODE_ENV=test.
    // Eksplicitno uključeno: testovi proveravaju istu zaštitu koja radi u produkciji.
    disableOriginCheck: false,
  },

  plugins: [
    // [module:organizations] start
    organization({
      allowUserToCreateOrganization: true,
      organizationLimit: 10,
      invitationExpiresIn: 7 * 24 * 60 * 60,
      sendInvitationEmail: async ({
        id,
        email,
        role,
        organization,
        inviter,
      }) => {
        await enqueueEmail(email, "org-invitation", {
          inviterName: inviter.user.name,
          organizationName: organization.name,
          role,
          url: `${appUrl}/accept-invitation/${id}`,
        });
      },
    }),
    // [module:organizations] end
    // Mora biti poslednji: postavlja kolačiće iz server akcija.
    nextCookies(),
  ],
});

export const isGithubEnabled = features.github;

export type Session = typeof auth.$Infer.Session;
