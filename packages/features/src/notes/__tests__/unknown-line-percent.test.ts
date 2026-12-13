import { describe, expect, it } from "vitest";

import {
  formatUnknownLinePercent,
  unknownLinePercent,
} from "../unknown-line-percent";

describe("unknownLinePercent", () => {
  it("treats each ingredient line with unknowns as one, as a percent of all rows", () => {
    expect(unknownLinePercent(3, 14, 6)).toBe(15);
    expect(unknownLinePercent(1, 4, 0)).toBe(25);
    expect(unknownLinePercent(0, 10, 5)).toBe(0);
  });

  it("returns null when there are no ingredient or instruction rows", () => {
    expect(unknownLinePercent(0, 0, 0)).toBeNull();
    expect(formatUnknownLinePercent(null)).toBe("—");
  });

  it("formats rounded percents for the notes list", () => {
    expect(formatUnknownLinePercent(15)).toBe("15%");
    expect(formatUnknownLinePercent(0)).toBe("0%");
  });
});
