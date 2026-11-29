import { FlatCompat } from "@eslint/eslintrc";
import tseslint from "typescript-eslint";
// @ts-ignore -- no types for this plugin
import drizzle from "eslint-plugin-drizzle";

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
});

export default tseslint.config(
  {
    ignores: [
      ".next",
      "next-env.d.ts",
      "drizzle",
      "test-results",
      "playwright-report",
      "coverage",
      "dist",
      ".data",
    ],
  },
  ...compat.extends("next/core-web-vitals"),
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      drizzle,
    },
    extends: [
      ...tseslint.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    rules: {
      "@typescript-eslint/array-type": "off",
      "@typescript-eslint/consistent-type-definitions": "off",
      "@typescript-eslint/consistent-type-imports": [
        "warn",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "drizzle/enforce-delete-with-where": [
        "error",
        { drizzleObjectName: ["db", "ctx.db"] },
      ],
      "drizzle/enforce-update-with-where": [
        "error",
        { drizzleObjectName: ["db", "ctx.db"] },
      ],
    },
  },
  /**
   * Granice arhitekture. Čuvaju mogućnost da se moduli kasnije izdvoje u pakete
   * (monorepo) bez prepisivanja: moduli ne zavise od Next ruta, a klijentski kod
   * ne uvlači serverske zavisnosti u bundle.
   */
  {
    files: ["src/modules/**/*.{ts,tsx}", "src/server/**/*.ts", "src/worker.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["~/app/*", "~/app/**"],
              message:
                "Moduli i server ne zavise od Next ruta (src/app). Obrni zavisnost.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "src/**/components/**/*.{ts,tsx}",
      "src/**/client.{ts,tsx}",
      "src/app/**/_components/**/*.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "~/server/db",
                "~/server/db/*",
                "~/server/better-auth/config",
                "~/server/better-auth/server",
                "pg-boss",
                "postgres",
                "stripe",
                "@aws-sdk/*",
              ],
              message:
                "Klijentska komponenta ne sme da uvozi serverski kod (baza, tajne, SDK-ovi). Koristi tRPC (~/trpc/react).",
            },
            {
              // Iz bilo kog modula klijent sme samo client, components/* i events (tipovi).
              regex: "^~/modules/[^/]+(/(?!client$|components/|events$).*)?$",
              message:
                "Klijentski kod sme iz modula da uveze samo client, components/* i events. Ostalo je serverski kod.",
            },
          ],
        },
      ],
    },
  },
  {
    // Testovi rade sa mock-ovima i JSON odgovorima; "unsafe" pravila su tu šum.
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-return": "off",
    },
  },
  {
    // Playwright fixture-i koriste parametar `use`; to nije React hook.
    files: ["tests/e2e/**/*.ts"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // Granice: serverski kod i moduli ne zavise od UI sloja (src/app). Tako se moduli
    // kasnije mogu izdvojiti u pakete monorepo-a bez prepisivanja (vidi DECISIONS.md).
    files: ["src/server/**/*.ts", "src/modules/**/*.ts", "src/lib/**/*.ts"],
    ignores: ["src/modules/**/components/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["~/app/*", "~/app"],
              message: "Serverski kod i moduli ne smeju da zavise od src/app.",
            },
            {
              group: ["~/components/*"],
              message:
                "UI komponente pripadaju components/ folderu modula ili src/app.",
            },
          ],
        },
      ],
    },
  },
  {
    // Modul ne sme da importuje unutrašnje fajlove drugog modula u UI-ju; samo serverski API.
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["~/modules/*/drivers/*", "~/modules/*/providers/*"],
              message:
                "UI koristi javni API modula, ne drajvere (izuzetak: dev stranice, uz eslint-disable).",
            },
          ],
        },
      ],
    },
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: true,
    },
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
  },
);
