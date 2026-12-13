import { describe, expect, it } from "vitest";

import { describeSyntax } from "../debug/describe.js";
import { parseLineBest } from "../parse-line.js";
import { processIngredientLine } from "../resolve/process-line.js";
import { structuralIssue } from "../knowledge/structure-signature.js";

import { toGolden } from "./helpers/golden.js";
import {
  describeCandidate,
  fixtureId,
  semanticContext,
} from "./helpers/resolver.js";

describe("yield-from structure ({products} of {qty} {source})", () => {
  it('parses "Juice of 1 lemon (optional)" with quantity and yieldFrom', () => {
    const syntax = parseLineBest("Juice of 1 lemon (optional)");
    expect(toGolden(syntax)).toEqual({
      status: "PARSED",
      segments: [
        {
          quantity: "1",
          phrase: "Juice",
          yieldFrom: "lemon",
          parentheticals: ["optional"],
        },
      ],
    });
    expect(describeSyntax(syntax)).toBe("[1 ← lemon] Juice (optional)");
  });

  it('parses "Zest and juice of 1 orange" with coordinated products', () => {
    const syntax = parseLineBest("Zest and juice of 1 orange");
    expect(toGolden(syntax)).toEqual({
      status: "PARSED",
      segments: [
        {
          quantity: "1",
          phrase: "Zest and juice",
          yieldFrom: "orange",
        },
      ],
    });
    expect(syntax.segments[0]?.coordination?.conjunction.text).toBe("and");
    expect(describeSyntax(syntax)).toBe("[1 ← orange] Zest and juice");
  });

  it('parses "Finely grated zest of 1 orange" keeping prep words on the product', () => {
    const syntax = parseLineBest("Finely grated zest of 1 orange");
    expect(toGolden(syntax)).toEqual({
      status: "PARSED",
      segments: [
        {
          quantity: "1",
          phrase: "Finely grated zest",
          yieldFrom: "orange",
        },
      ],
    });
  });

  it('does not treat "splash of 1% milk" as yield-from (unit + of wins)', () => {
    const syntax = parseLineBest("splash of 1% milk");
    expect(syntax.segments[0]?.yieldFrom).toBeUndefined();
    // "splash" is a volume unit, so this stays LeadingQuantity (Of)? Phrase.
    expect(toGolden(syntax)).toEqual({
      status: "PARSED",
      segments: [{ quantity: "(1) splash", phrase: "1% milk" }],
    });
  });

  it("no longer flags juice-of as QUANTITY_IN_PHRASE", () => {
    expect(structuralIssue(parseLineBest("Juice of 1 lemon"))).toBeNull();
    expect(
      structuralIssue(parseLineBest("Zest and juice of 1 orange"))
    ).toBeNull();
  });
});

describe("yield-from resolution", () => {
  const context = semanticContext((fixture) => ({
    ...fixture,
    entries: [
      ...fixture.entries,
      {
        id: fixtureId("entry:lemon"),
        text: "lemon",
        role: "FOOD",
        kind: "CANONICAL",
        concept: "lemon",
      },
      {
        id: fixtureId("entry:lemon-zest"),
        text: "lemon zest",
        role: "FOOD",
        kind: "CANONICAL",
        concept: "lemon-zest",
      },
      {
        id: fixtureId("entry:lemon-juice"),
        text: "lemon juice",
        role: "FOOD",
        kind: "CANONICAL",
        concept: "lemon-juice",
      },
      {
        id: fixtureId("entry:orange"),
        text: "orange",
        role: "FOOD",
        kind: "CANONICAL",
        concept: "orange",
      },
      {
        id: fixtureId("entry:orange-zest"),
        text: "orange zest",
        role: "FOOD",
        kind: "CANONICAL",
        concept: "orange-zest",
      },
      {
        id: fixtureId("entry:orange-juice"),
        text: "orange juice",
        role: "FOOD",
        kind: "CANONICAL",
        concept: "orange-juice",
      },
    ],
    ontology: {
      ...fixture.ontology,
      concepts: [
        ...fixture.ontology.concepts,
        "lemon",
        "lemon-zest",
        "lemon-juice",
        "orange",
        "orange-zest",
        "orange-juice",
      ],
      relationships: [
        ...fixture.ontology.relationships,
        ["lemon-zest", "PART_OF", "lemon"],
        ["lemon-juice", "DERIVED_FROM", "lemon"],
        ["orange-zest", "PART_OF", "orange"],
        ["orange-juice", "DERIVED_FROM", "orange"],
      ],
    },
  }));

  it('resolves "Juice of 1 lemon" to lemon juice with quantity 1', () => {
    const { line, mentions } = processIngredientLine(
      "Juice of 1 lemon",
      context
    );
    expect(line.segments[0]?.quantity?.kind).toBe("EXACT");
    expect(mentions).toHaveLength(1);
    expect(
      describeCandidate(mentions[0]?.resolution.candidates[0], context)?.concept
    ).toBe("lemon-juice");
    expect(mentions[0]?.status).toBe("AUTO_RESOLVED");
    expect(mentions[0]?.resolution.candidates[0]?.reasons).toContain(
      "yield_from:lemon"
    );
  });

  it('splits "Zest and juice of 1 orange" into orange zest and orange juice', () => {
    const { mentions } = processIngredientLine(
      "Zest and juice of 1 orange",
      context
    );
    expect(
      mentions.map((mention) => [
        mention.partIndex,
        describeCandidate(mention.resolution.candidates[0], context)?.concept,
      ])
    ).toEqual([
      [0, "orange-zest"],
      [1, "orange-juice"],
    ]);
    expect(mentions.every((mention) => mention.status === "AUTO_RESOLVED")).toBe(
      true
    );
    for (const mention of mentions) {
      expect(mention.resolution.candidates[0]?.reasons).toContain(
        "split_coordination"
      );
      expect(mention.resolution.candidates[0]?.reasons).toContain(
        "yield_from:orange"
      );
    }
  });
});
