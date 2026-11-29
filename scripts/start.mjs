// Pokreće standalone server, uz APP_ROOT = koren projekta (vidi src/server/paths.ts).
import path from "node:path";
import { pathToFileURL } from "node:url";

process.env.APP_ROOT ??= process.cwd();
await import(pathToFileURL(path.resolve(".next/standalone/server.js")).href);
