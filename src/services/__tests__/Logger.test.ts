import { Logger } from "../Logger";
import { Settings } from "../Settings";

function makeLogger(debug: boolean) {
  const settings: Pick<Settings, "debug"> = { debug };
  return {
    settings,
    logger: new Logger(settings as unknown as Settings),
  };
}

describe("Logger", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test.each([false, true])(
    "respects debug=%s and forwards arguments",
    (debug) => {
      const info = jest.spyOn(console, "debug").mockImplementation(() => {});
      const { logger } = makeLogger(debug);
      const args: unknown[] = [
        "text",
        42,
        false,
        null,
        undefined,
        { value: 1 },
      ];

      logger.log("method", ...args);

      if (debug) {
        expect(info).toHaveBeenCalledTimes(1);
        expect(info).toHaveBeenCalledWith("method", ...args);
      } else {
        expect(info).not.toHaveBeenCalled();
      }
    },
  );

  test("bound logging uses the current debug setting and preserves arguments", () => {
    const info = jest.spyOn(console, "debug").mockImplementation(() => {});
    const { logger, settings } = makeLogger(false);
    const bound = logger.bind("method");
    const value = { nested: [1, 2] };

    bound(value);
    expect(info).not.toHaveBeenCalled();

    settings.debug = true;
    bound(value, undefined);
    expect(info).toHaveBeenCalledWith("method", value, undefined);

    settings.debug = false;
    bound("ignored");
    expect(info).toHaveBeenCalledTimes(1);
  });
});
