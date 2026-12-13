import { describe, expect, it } from "vitest";

import { inferYieldSource } from "../discovery-food-annotator";

describe("inferYieldSource", () => {
  it("reads the source after of {qty} on yield-from lines", () => {
    expect(inferYieldSource("Zest and juice of 1 orange")).toBe("orange");
    expect(inferYieldSource("Juice of 1 lemon (optional)")).toBe("lemon");
    expect(inferYieldSource("Finely grated zest of 2 navel oranges")).toBe(
      "navel oranges"
    );
  });

  it("returns null when there is no of-source", () => {
    expect(inferYieldSource("1 cup orange zest")).toBeNull();
    expect(inferYieldSource("")).toBeNull();
  });
});
