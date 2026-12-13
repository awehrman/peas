import { describe, expect, it } from "vitest";

import { describeQuantity } from "../debug/describe.js";
import { parseLineBest } from "../parse-line.js";
import {
  UNIT_TABLE,
  createUnitMatcher,
  preferredUnitDisplay,
} from "../quantity/units.js";

function unitAt(text: string, offset = 0) {
  return createUnitMatcher(text).matchAt(offset);
}

function exactUnit(line: string) {
  const quantity = parseLineBest(line).segments[0]?.quantity;
  expect(quantity?.kind).toBe("EXACT");
  return quantity?.kind === "EXACT" ? quantity.unit : undefined;
}

describe("unit matcher", () => {
  it("prefers the longest spelling", () => {
    expect(unitAt("fluid ounces of milk")).toMatchObject({
      id: "fl_oz",
      length: 12,
    });
    expect(unitAt("fl oz milk")).toMatchObject({ id: "fl_oz" });
    expect(unitAt("tablespoons")).toMatchObject({ id: "tbsp", length: 11 });
  });

  it("consumes an abbreviation period only when it ends the word", () => {
    expect(unitAt("tbsp. sugar")).toMatchObject({ id: "tbsp", length: 5 });
    expect(unitAt("oz.")).toMatchObject({ id: "oz", length: 3 });
  });

  it("distinguishes T (tablespoon) from t (teaspoon)", () => {
    expect(unitAt("T sugar")).toMatchObject({ id: "tbsp" });
    expect(unitAt("t salt")).toMatchObject({ id: "tsp" });
  });

  it("requires word boundaries", () => {
    expect(unitAt("carrots")).toBeNull();
    expect(unitAt("t-bone")).toBeNull();
    expect(unitAt("cupcake")).toBeNull();
    expect(unitAt("xcup", 1)).toBeNull();
  });

  it("allows a unit glued to a number", () => {
    const text = "250ml stock";
    expect(createUnitMatcher(text).matchAt(3)).toMatchObject({
      id: "ml",
      length: 2,
    });
  });

  it("lets a single-letter unit end one side of a range", () => {
    expect(createUnitMatcher("800g-1kg").matchAt(3)).toMatchObject({
      id: "g",
      length: 1,
    });
    expect(createUnitMatcher("2 t-bone steaks").matchAt(2)).toBeNull();
  });

  it("reports dimensions", () => {
    expect(unitAt("cans")).toMatchObject({ id: "can", dimension: "PACKAGE" });
    expect(unitAt("cloves")).toMatchObject({ id: "clove", dimension: "COUNT" });
    expect(unitAt("kg")).toMatchObject({ id: "kg", dimension: "MASS" });
    expect(unitAt("racks")).toMatchObject({ id: "rack", dimension: "COUNT" });
    expect(unitAt("slab")).toMatchObject({ id: "slab", dimension: "COUNT" });
    expect(unitAt("pats")).toMatchObject({ id: "pat", dimension: "COUNT" });
    expect(unitAt("pat")).toMatchObject({ id: "pat", dimension: "COUNT" });
    expect(unitAt("recipe")).toMatchObject({
      id: "recipe",
      dimension: "COUNT",
    });
  });

  it("parses pats as a count unit", () => {
    expect(exactUnit("2 pats butter")).toMatchObject({
      id: "pat",
      display: "pat",
    });
    expect(exactUnit("1 pat butter")).toMatchObject({ id: "pat" });
  });

  it("keeps food parts out of the unit table", () => {
    const ids = new Set(UNIT_TABLE.map((unit) => unit.id));
    for (const foodPart of [
      "thigh",
      "breast",
      "zest",
      "juice",
      "leaf",
      "seed",
    ]) {
      expect(ids.has(foodPart)).toBe(false);
    }
  });

  it("exposes a preferred display spelling on matched units", () => {
    for (const spelling of ["tsp", "TSP", "Tsp", "t", "teaspoon", "teaspoons"]) {
      expect(exactUnit(`1 ${spelling} paprika`)).toMatchObject({
        id: "tsp",
        display: "tsp",
      });
    }
    expect(preferredUnitDisplay("fl_oz")).toBe("fl oz");
    expect(
      describeQuantity(parseLineBest("1 TSP paprika").segments[0]!.quantity!)
    ).toBe("1 tsp");
    expect(
      describeQuantity(parseLineBest("1 fl oz cream").segments[0]!.quantity!)
    ).toBe("1 fl oz");
  });

  it("uses an injected unit table for matching and display", () => {
    const custom = [
      {
        id: "knob",
        dimension: "COUNT" as const,
        display: "knob",
        aliases: ["knob", "knobs"],
      },
      {
        id: "glug",
        dimension: "VOLUME" as const,
        display: "glugful",
        aliases: ["glug", "glugs", "glugful"],
      },
    ];
    expect(
      createUnitMatcher("2 knobs butter", custom).matchAt(2)
    ).toMatchObject({ id: "knob" });
    expect(preferredUnitDisplay("glug", custom)).toBe("glugful");
    expect(
      parseLineBest("1 glug oil", { units: custom }).segments[0]?.quantity
    ).toMatchObject({
      kind: "EXACT",
      unit: { id: "glug", display: "glugful" },
    });
  });
});
