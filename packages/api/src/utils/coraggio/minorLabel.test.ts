import { describe, expect, it } from "vitest";

import { adultBornOnOrBefore, isMinor } from "./minorLabel";

describe("adultBornOnOrBefore", () => {
  it("is the same day 18 years earlier", () => {
    expect(adultBornOnOrBefore("2026-12-07")).toBe("2008-12-07");
  });

  it("maps Feb 29 to Feb 28 when 18 years earlier isn't a leap year", () => {
    expect(adultBornOnOrBefore("2028-02-29")).toBe("2010-02-28");
    expect(adultBornOnOrBefore("2026-02-28")).toBe("2008-02-28");
  });
});

describe("isMinor", () => {
  const today = "2026-12-07";

  it("is a minor the day before the 18th birthday", () => {
    expect(isMinor("2008-12-08", today)).toBe(true);
  });

  it("is an adult on and after the 18th birthday", () => {
    expect(isMinor("2008-12-07", today)).toBe(false);
    expect(isMinor("1990-01-01", today)).toBe(false);
  });

  it("someone born on Feb 29 turns 18 on Mar 1 in a non-leap year", () => {
    expect(isMinor("2008-02-29", "2026-02-28")).toBe(true);
    expect(isMinor("2008-02-29", "2026-03-01")).toBe(false);
  });

  it("is unknown without a valid date", () => {
    expect(isMinor(undefined, today)).toBeNull();
    expect(isMinor("", today)).toBeNull();
    expect(isMinor("12/08/2010", today)).toBeNull();
  });
});
