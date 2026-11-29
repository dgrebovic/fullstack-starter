type Level = "debug" | "info" | "warn" | "error";
const order: Record<Level, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

type Data = Record<string, unknown>;
type ErrorReporter = (msg: string, data?: Data) => void;

let reporter: ErrorReporter | undefined;

/**
 * Modul za praćenje grešaka (npr. Sentry) se ovde registruje pri startu.
 * Logger ne zna za Sentry, pa se monitoring uklanja bez diranja ostatka koda.
 */
export function setErrorReporter(fn: ErrorReporter | undefined) {
  reporter = fn;
}

function minLevel(): Level {
  return (
    (process.env.LOG_LEVEL as Level | undefined) ??
    (process.env.NODE_ENV === "production"
      ? "info"
      : process.env.NODE_ENV === "test"
        ? "warn"
        : "debug")
  );
}

/**
 * Strukturisan logger bez zavisnosti. U produkciji jedna JSON linija po događaju
 * (Datadog, Loki, CloudWatch…), inače čitljiv tekst.
 */
function write(level: Level, msg: string, data?: Data) {
  if (level === "error") reporter?.(msg, data);
  if (order[level] < order[minLevel()]) return;

  const out =
    level === "error" || level === "warn" ? console.error : console.log;
  if (process.env.NODE_ENV === "production") {
    out(
      JSON.stringify({ level, time: new Date().toISOString(), msg, ...data }),
    );
  } else {
    out(`[${level}] ${msg}`, data ?? "");
  }
}

export const logger = {
  debug: (msg: string, data?: Data) => write("debug", msg, data),
  info: (msg: string, data?: Data) => write("info", msg, data),
  warn: (msg: string, data?: Data) => write("warn", msg, data),
  error: (msg: string, data?: Data) => write("error", msg, data),
};

export function serializeError(err: unknown) {
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack };
  }
  return { message: String(err) };
}
