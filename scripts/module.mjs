// Upravljanje modulima.
//   npm run module -- list
//   npm run module -- remove <ime> [--dry-run]
//
// Uklanjanje je mehaničko i zasniva se na dva oblika markera u kodu van modula:
//   ... // [module:ime]                  → briše se ta linija
//   // [module:ime] start ... // [module:ime] end   → briše se ceo blok (i JSX: {/* ... */})
// plus fajlovi navedeni u src/modules/<ime>/module.json → "paths".
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MODULES_DIR = path.join(ROOT, "src/modules");
const SCAN = [
  "src",
  "tests",
  "next.config.js",
  "eslint.config.js",
  "vitest.config.ts",
  "playwright.config.ts",
  ".env.example",
];
const EXT = /\.(ts|tsx|js|mjs|cjs)$/;

function readModules() {
  return readdirSync(MODULES_DIR)
    .filter((d) => existsSync(path.join(MODULES_DIR, d, "module.json")))
    .map((d) =>
      JSON.parse(
        readFileSync(path.join(MODULES_DIR, d, "module.json"), "utf8"),
      ),
    );
}

function walk(p, out = []) {
  if (!existsSync(p)) return out;
  if (statSync(p).isDirectory()) {
    for (const e of readdirSync(p))
      if (e !== "node_modules") walk(path.join(p, e), out);
  } else if (EXT.test(p) || path.basename(p) === ".env.example") out.push(p);
  return out;
}

/** Uklanja markirane linije i blokove iz jednog fajla. Vraća listu izmena. */
export function stripMarkers(source, name) {
  const marker = `[module:${name}]`;
  const lines = source.split("\n");
  const out = [];
  const changes = [];
  let blockStart = -1;

  lines.forEach((line, i) => {
    if (!line.includes(marker)) {
      if (blockStart < 0) out.push(line);
      return;
    }
    const rest = line.slice(line.indexOf(marker) + marker.length).trim();
    if (/^start\b/.test(rest)) {
      if (blockStart >= 0)
        throw new Error(`Ugnježden start bez end (linija ${i + 1})`);
      blockStart = i;
    } else if (/^end\b/.test(rest)) {
      if (blockStart < 0) throw new Error(`end bez start (linija ${i + 1})`);
      changes.push(`linije ${blockStart + 1}-${i + 1} (blok)`);
      blockStart = -1;
    } else if (blockStart < 0) {
      changes.push(`linija ${i + 1}`);
    }
  });
  if (blockStart >= 0)
    throw new Error(`start bez end (linija ${blockStart + 1})`);
  return { result: out.join("\n"), changes };
}

function list() {
  for (const m of readModules()) {
    const flag = m.removable ? "uklonjiv " : "infrastr.";
    const deps = m.dependsOn.length
      ? ` (zavisi od: ${m.dependsOn.join(", ")})`
      : "";
    console.log(`${m.name.padEnd(14)} ${flag}  ${m.description}${deps}`);
  }
}

function remove(name, dryRun) {
  const modules = readModules();
  const mod = modules.find((m) => m.name === name);
  if (!mod)
    throw new Error(
      `Modul "${name}" ne postoji. Dostupni: ${modules.map((m) => m.name).join(", ")}`,
    );
  if (!mod.removable)
    throw new Error(`Modul "${name}" nije uklonjiv: ${mod.reason}`);
  const dependents = modules
    .filter((m) => m.dependsOn.includes(name))
    .map((m) => m.name);
  if (dependents.length) {
    throw new Error(
      `Prvo ukloni module koji zavise od "${name}": ${dependents.join(", ")}`,
    );
  }

  const prefix = dryRun ? "[dry-run] " : "";
  const toDelete = [`src/modules/${name}`, ...mod.paths].filter((p) =>
    existsSync(path.join(ROOT, p)),
  );
  for (const p of toDelete) {
    console.log(`${prefix}brišem ${p}`);
    if (!dryRun) rmSync(path.join(ROOT, p), { recursive: true, force: true });
  }

  const deleted = toDelete.map((p) => path.join(ROOT, p));
  for (const file of SCAN.flatMap((s) => walk(path.join(ROOT, s)))) {
    if (deleted.some((d) => file === d || file.startsWith(d + path.sep)))
      continue;
    const src = readFileSync(file, "utf8");
    if (!src.includes(`[module:${name}]`)) continue;
    const { result, changes } = stripMarkers(src, name);
    console.log(`${prefix}${path.relative(ROOT, file)}: ${changes.join(", ")}`);
    if (!dryRun) writeFileSync(file, result);
  }

  console.log(`\nSledeći koraci:
  1. npm run db:generate      (migracija koja briše tabele modula; pregledaj SQL pre primene)
  2. npm run check            (lint, tipovi, testovi)
  3. Ukloni iz svog .env (ako postoje): ${mod.env.length ? mod.env.join(", ") : "(nema varijabli)"}
  4. Opciono: ukloni npm pakete koje je koristio samo ovaj modul (vidi docs/MODULES.md)`);
}

const [cmd, name, ...flags] = process.argv.slice(2);
try {
  if (cmd === "list") list();
  else if (cmd === "remove" && name) remove(name, flags.includes("--dry-run"));
  else {
    console.log("Upotreba: npm run module -- list | remove <ime> [--dry-run]");
    process.exitCode = 1;
  }
} catch (err) {
  console.error(`Greška: ${err.message}`);
  process.exitCode = 1;
}
