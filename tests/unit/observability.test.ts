import { afterEach, describe, expect, it, vi } from "vitest";

import { authErrorMessage } from "~/lib/auth-errors";
import { logger, serializeError, setErrorReporter } from "~/server/logger";

afterEach(() => {
  setErrorReporter(undefined);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("logger", () => {
  it("u produkciji piše jednu JSON liniju sa vremenom i podacima", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LOG_LEVEL", "info");
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    logger.info("test.event", { userId: "u1", n: 2 });
    const line = JSON.parse(spy.mock.calls[0]![0] as string) as Record<
      string,
      unknown
    >;
    expect(line).toMatchObject({
      level: "info",
      msg: "test.event",
      userId: "u1",
      n: 2,
    });
    expect(new Date(line.time as string).getTime()).not.toBeNaN();
  });

  it("filtrira po nivou", () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logger.debug("d");
    logger.info("i");
    logger.warn("w");
    expect(log).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledTimes(1);
  });

  it("greške idu u registrovani reporter (Sentry) čak i kad su ispod nivoa ispisa", () => {
    vi.stubEnv("LOG_LEVEL", "error");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reporter = vi.fn();
    setErrorReporter(reporter);
    logger.warn("samo upozorenje");
    logger.error("pad", { error: serializeError(new Error("x")) });
    expect(reporter).toHaveBeenCalledTimes(1);
    expect(reporter.mock.calls[0]![0]).toBe("pad");
  });

  it("serializeError radi i za ne-Error vrednosti", () => {
    expect(serializeError("tekst")).toEqual({ message: "tekst" });
    expect(serializeError(new TypeError("t"))).toMatchObject({
      name: "TypeError",
      message: "t",
    });
  });
});

describe("poruke auth grešaka", () => {
  it("prevodi poznate kodove, 429 i nepoznato bez curenja detalja", () => {
    expect(authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD" })).toBe(
      "Pogrešan email ili lozinka.",
    );
    expect(authErrorMessage({ status: 429 })).toMatch(/Previše pokušaja/);
    expect(
      authErrorMessage({ code: "INTERNAL_DB_ERROR_XYZ", message: "stack..." }),
    ).toBe("Nešto nije uspelo. Pokušaj ponovo.");
    expect(authErrorMessage(null)).toBeNull();
  });
});
