// Za svaki uklonjiv modul: kopija projekta → `module remove` → typecheck + lint + unit testovi.
// Hvata kod van modula kome nedostaje marker (tada bi uklanjanje ostavilo neispravan projekat).
//   npm run module:verify            svi moduli
//   npm run module:verify -- billing samo jedan
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const SKIP = new Set([
  "node_modules",
  ".next",
  ".data",
  "dist",
  "coverage",
  "test-results",
  "playwright-report",
  ".git",
]);

const modules = readdirSync("src/modules")
  .map((d) => {
    try {
      return JSON.parse(readFileSync(`src/modules/${d}/module.json`, "utf8"));
    } catch {
      return null;
    }
  })
  .filter((m) => m?.removable)
  .map((m) => m.name)
  .filter((m) => process.argv.length <= 2 || process.argv.slice(2).includes(m));

const run = (cwd, cmd, args) =>
  execFileSync(cmd, args, { cwd, stdio: "pipe", encoding: "utf8" });

let failed = 0;
for (const name of modules) {
  const dir = mkdtempSync(path.join(os.tmpdir(), `verify-${name}-`));
  try {
    cpSync(ROOT, dir, {
      recursive: true,
      filter: (src) => !SKIP.has(path.basename(src)),
    });
    symlinkSync(
      path.join(ROOT, "node_modules"),
      path.join(dir, "node_modules"),
      "dir",
    );
    run(dir, "node", ["scripts/module.mjs", "remove", name]);
    run(dir, "npx", ["tsc", "--noEmit"]);
    run(dir, "npx", ["eslint", "."]);
    run(dir, "npx", ["vitest", "run", "--project", "unit"]);
    console.log(`✓ ${name}`);
  } catch (err) {
    failed++;
    const out = `${err.stdout ?? ""}${err.stderr ?? ""}`
      .split("\n")
      .filter(Boolean)
      .slice(-15)
      .join("\n");
    console.error(`✗ ${name}\n${out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
if (failed) {
  console.error(
    `\n${failed} modul(a) ne može čisto da se ukloni. Verovatno nedostaje [module:ime] marker.`,
  );
  process.exitCode = 1;
}
