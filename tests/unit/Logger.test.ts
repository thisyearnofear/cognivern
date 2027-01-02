import { describe, expect, it } from "vitest";

import { Logger } from "@backend/shared/logging/Logger.js";

describe("Logger process error handlers", () => {
  it("does not add process-wide listeners for every service logger", () => {
    const beforeExceptions = process.listenerCount("uncaughtException");
    const beforeRejections = process.listenerCount("unhandledRejection");

    const loggers = Array.from({ length: 12 }, (_, i) => new Logger(`test-${i}`));
    loggers[0].child({ test: true });

    expect(process.listenerCount("uncaughtException")).toBe(beforeExceptions);
    expect(process.listenerCount("unhandledRejection")).toBe(beforeRejections);
  });
});
