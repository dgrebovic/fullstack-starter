// `output: "standalone"` ne kopira statičke fajlove u server bundle.
// Kopiramo ih ovde da `npm run start` lokalno i u CI-ju pokreće isto što i Docker slika.
import { cpSync, existsSync } from "node:fs";

const target = ".next/standalone";
if (existsSync(target)) {
  cpSync(".next/static", `${target}/.next/static`, { recursive: true });
  if (existsSync("public")) {
    cpSync("public", `${target}/public`, { recursive: true });
  }
}
