// Pakuje src/worker.ts u jedan fajl (dist/worker.mjs) sa svim zavisnostima.
// Produkcijskoj worker slici zato ne treba node_modules.
import { build } from "esbuild";

await build({
  entryPoints: ["src/worker.ts"],
  outfile: "dist/worker.mjs",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  sourcemap: true,
  minify: false,
  // Opcioni native dodatak pg drajvera; bez njega pg radi u čistom JS-u.
  external: ["pg-native"],
  // CJS zavisnosti unutar ESM bundle-a očekuju require/__dirname.
  banner: {
    js: [
      "import { createRequire as __cr } from 'node:module';",
      "import { fileURLToPath as __fu } from 'node:url';",
      "import { dirname as __dn } from 'node:path';",
      "const require = __cr(import.meta.url);",
      "const __filename = __fu(import.meta.url);",
      "const __dirname = __dn(__filename);",
    ].join("\n"),
  },
  logLevel: "warning",
});
console.log("dist/worker.mjs");
