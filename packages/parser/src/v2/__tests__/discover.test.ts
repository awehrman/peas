import { describe, expect, it } from "vitest";

import { discover, suggestRelationships } from "../knowledge/discover.js";
import { processIngredientLine } from "../resolve/process-line.js";

import {
  conceptId,
  fixtureId,
  loadSemanticFixture,
  semanticContext,
} from "./helpers/resolver.js";

const context = semanticContext((fixture) => ({
  ...fixture,
  entries: [
    ...fixture.entries,
    {
      id: fixtureId("entry:juice"),
      text: "juice",
      role: "FOOD",
      concept: "juice",
      status: "PROPOSED",
    },
    {
      id: fixtureId("entry:pepper-black"),
      text: "pepper",
      role: "FOOD",
      concept: "black-pepper",
    },
    {
      id: fixtureId("entry:pepper-bell"),
      text: "pepper",
      role: "FOOD",
      concept: "bell-pepper",
    },
    {
      id: fixtureId("entry:paprika"),
      text: "paprika",
      role: "FOOD",
      concept: "paprika",
    },
    {
      id: fixtureId("entry:smoked-paprika"),
      text: "smoked paprika",
      role: "FOOD",
      concept: "smoked-paprika",
    },
  ],
  ontology: {
    ...fixture.ontology,
    concepts: [
      ...fixture.ontology.concepts,
      "juice",
      "black-pepper",
      "bell-pepper",
      "paprika",
      "smoked-paprika",
    ],
    applicability: [...fixture.ontology.applicability, ["color", "tomato"]],
  },
}));

function discoveriesFor(line: string) {
  return discover(processIngredientLine(line, context), context);
}

function summary(line: string) {
  return discoveriesFor(line).map(
    (discovery) => `${discovery.payload.type}|${discovery.key}`
  );
}

describe("discover", () => {
  it("reports an unknown food phrase with words that name proposed concepts as hints", () => {
    const [discovery] = discoveriesFor("3 tablespoons calamansi juice");

    expect(discovery).toMatchObject({
      key: "calamansi juice",
      segmentIndex: 0,
      span: { start: 14, end: 29, text: "calamansi juice" },
      payload: {
        type: "UNKNOWN_FOOD_PHRASE",
        phrase: "calamansi juice",
        headToken: "juice",
        suggestedHeadConceptIds: [conceptId("juice")],
      },
    });
  });

  it("asks for composed foods on yield-from when part words are known FOOD_PART", () => {
    const withParts = semanticContext((fixture) => ({
      ...fixture,
      entries: [
        ...fixture.entries,
        {
          id: fixtureId("entry:orange"),
          text: "orange",
          role: "FOOD",
          concept: "orange",
        },
        {
          id: fixtureId("entry:zest-part"),
          text: "zest",
          role: "FOOD_PART",
          valueKey: "zest",
        },
        {
          id: fixtureId("entry:juice-part"),
          text: "juice",
          role: "FOOD_PART",
          valueKey: "juice",
        },
      ],
      ontology: {
        ...fixture.ontology,
        concepts: [...fixture.ontology.concepts, "orange"],
      },
    }));
    const line = processIngredientLine(
      "Zest and juice of 1 orange",
      withParts
    );
    const keys = discover(line, withParts).map(
      (discovery) =>
        `${discovery.payload.type}|${(discovery.payload as { phrase?: string }).phrase ?? discovery.key}`
    );
    expect(keys).toEqual(
      expect.arrayContaining([
        "UNKNOWN_FOOD_PHRASE|orange zest",
        "UNKNOWN_FOOD_PHRASE|orange juice",
      ])
    );
    expect(keys.some((key) => /\|zest$/.test(key))).toBe(false);
  });

  it("still discovers calamansi juice when juice is an active FOOD_PART", () => {
    const withPart = semanticContext((fixture) => ({
      ...fixture,
      entries: [
        ...fixture.entries,
        {
          id: fixtureId("entry:juice-part-active"),
          text: "juice",
          role: "FOOD_PART",
          valueKey: "juice",
        },
      ],
    }));
    const [discovery] = discover(
      processIngredientLine("3 tablespoons calamansi juice", withPart),
      withPart
    );
    expect(discovery).toMatchObject({
      payload: {
        type: "UNKNOWN_FOOD_PHRASE",
        phrase: "calamansi juice",
        headToken: "juice",
      },
    });
  });

  it("treats an orphan FOOD_PART as an unknown food so ground cloves is teachable", () => {
    const withParts = semanticContext((fixture) => ({
      ...fixture,
      entries: [
        ...fixture.entries,
        {
          id: fixtureId("entry:ground-attr"),
          text: "ground",
          role: "ATTRIBUTE",
          attribute: "form:ground",
        },
        {
          id: fixtureId("entry:cloves-part"),
          text: "cloves",
          role: "FOOD_PART",
          valueKey: "clove",
        },
        {
          id: fixtureId("entry:garlic"),
          text: "garlic",
          role: "FOOD",
          concept: "garlic",
        },
      ],
      ontology: {
        ...fixture.ontology,
        concepts: [...fixture.ontology.concepts, "garlic"],
      },
    }));

    const groundCloves = processIngredientLine(
      "1/8 teaspoon ground cloves",
      withParts
    );
    expect(groundCloves.mentions[0]).toMatchObject({
      status: "UNRESOLVED",
      resolution: {
        candidates: [],
        unresolved: [{ text: "cloves" }],
      },
    });
    expect(discover(groundCloves, withParts)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          payload: {
            type: "UNKNOWN_FOOD_PHRASE",
            phrase: "cloves",
            headToken: "cloves",
            neighbors: ["ground"],
            suggestedHeadConceptIds: [],
          },
        }),
      ])
    );

    // Count unit "cloves" + food "garlic": part lexicon does not steal the food.
    const clovesGarlic = processIngredientLine(
      "3 cloves garlic, minced",
      withParts
    );
    expect(clovesGarlic.mentions[0]?.status).toBe("AUTO_RESOLVED");
    expect(
      discover(clovesGarlic, withParts).some(
        (discovery) =>
          discovery.payload.type === "UNKNOWN_FOOD_PHRASE" &&
          (discovery.payload as { phrase?: string }).phrase === "cloves"
      )
    ).toBe(false);
  });

  it("reports unknown words next to known lexemes, with roles suggested by position and spelling", () => {
    expect(discoveriesFor("2 cups organic milk")).toEqual([
      expect.objectContaining({
        key: "organic",
        payload: {
          type: "UNKNOWN_MODIFIER",
          token: "organic",
          position: "PRE_HEAD",
          neighbors: ["milk"],
          suggestedRoles: ["ATTRIBUTE"],
        },
      }),
    ]);
    expect(
      discoveriesFor("1 cup loosely chopped parsley")[0]?.payload
    ).toMatchObject({ token: "loosely", suggestedRoles: ["DEGREE"] });
    expect(
      discoveriesFor("1 cup parsley, roughly chopped")[0]?.payload
    ).toMatchObject({
      token: "roughly",
      position: "POST_HEAD",
      suggestedRoles: ["DEGREE"],
    });
    expect(
      discoveriesFor("2 lb spatchcocked chicken")[0]?.payload
    ).toMatchObject({ suggestedRoles: ["PREPARATION", "ATTRIBUTE"] });
  });

  it("queues leftover trailing unknowns as resolution review once the food head resolved", () => {
    expect(summary("1 cup whole milk, plus extra for serving")).toEqual([
      "RESOLUTION_REVIEW|whole milk|plus extra|serving",
    ]);
  });

  it("asks how to read an attribute with several applicable meanings", () => {
    const interpretation = discoveriesFor("2 green tomatoes").find(
      (discovery) => discovery.payload.type === "ATTRIBUTE_INTERPRETATION"
    );

    expect(interpretation).toMatchObject({
      key: `green|${conceptId("tomato")}`,
      payload: { phrase: "green", headConceptId: conceptId("tomato") },
    });
    expect(
      interpretation?.payload.type === "ATTRIBUTE_INTERPRETATION" &&
        interpretation.payload.entryIds
    ).toHaveLength(2);
  });

  it("asks whether an attribute plus food names its own concept, unless the phrase is already an entry", () => {
    expect(discoveriesFor("2 green apples")).toEqual([
      expect.objectContaining({
        key: "green apples",
        payload: expect.objectContaining({
          type: "IDENTITY_DECISION",
          headConceptId: conceptId("apple"),
          cooccurrence: 0,
        }),
      }),
    ]);
    expect(summary("1 lb boneless chicken thighs")).toEqual([
      "IDENTITY_DECISION|boneless chicken thighs",
    ]);
    expect(summary("1 cup whole milk")).toEqual([]);
    expect(summary("1 tsp smoked paprika")).toEqual([]);
  });

  it("reports a head phrase that names several concepts", () => {
    expect(discoveriesFor("1 pepper")).toEqual([
      expect.objectContaining({
        key: "pepper",
        payload: {
          type: "AMBIGUOUS_MATCH",
          phrase: "pepper",
          entryIds: [
            fixtureId("entry:pepper-black"),
            fixtureId("entry:pepper-bell"),
          ],
        },
      }),
    ]);
  });

  it("queues needs-review and unresolved leftovers as resolution review", () => {
    const withBoth = semanticContext((fixture) => ({
      ...fixture,
      entries: [
        ...fixture.entries,
        {
          id: fixtureId("entry:venison-chops"),
          text: "venison chops",
          role: "FOOD",
          concept: "venison-chops",
        },
        {
          id: fixtureId("entry:antelope-chops"),
          text: "antelope chops",
          role: "FOOD",
          concept: "antelope-chops",
        },
        {
          id: fixtureId("entry:large"),
          text: "large",
          role: "ATTRIBUTE",
          attributeValue: "size:large",
        },
      ],
      ontology: {
        ...fixture.ontology,
        concepts: [
          ...fixture.ontology.concepts,
          "venison-chops",
          "antelope-chops",
        ],
      },
    }));
    const orLine =
      "frenched antelope chops or large venison chops (about 3 lb.)";
    const orDiscoveries = discover(
      processIngredientLine(orLine, withBoth),
      withBoth
    );
    expect(
      orDiscoveries.some(
        (discovery) => discovery.payload.type === "RESOLUTION_REVIEW"
      )
    ).toBe(true);

    const leftover = discoveriesFor(
      "1 cup whole milk, plus extra for serving"
    ).find((discovery) => discovery.payload.type === "RESOLUTION_REVIEW");
    expect(leftover).toMatchObject({
      payload: {
        type: "RESOLUTION_REVIEW",
        phrase: "whole milk",
        conceptId: expect.any(String),
        mentionId: null,
        unresolved: expect.arrayContaining(["plus extra", "serving"]),
      },
    });

    expect(summary("1 cup finely chopped parsley")).toEqual([]);
  });

  it("finds nothing for fully explained lines and is deterministic", () => {
    expect(summary("1 cup finely chopped parsley")).toEqual([]);
    const result = processIngredientLine("2 cups organic milk", context);
    expect(discover(result, context)).toEqual(discover(result, context));
  });

  it("attributes discoveries to each coordination part's segment", () => {
    expect(
      discoveriesFor("Salt and organic parsley").map((discovery) => [
        discovery.key,
        discovery.segmentIndex,
      ])
    ).toEqual([["organic", 0]]);
  });
});

describe("suggestRelationships", () => {
  it("suggests IS_A when a concept's name ends with another concept's name, unless they are related", () => {
    const fixture = loadSemanticFixture();
    const concepts = [
      ...fixture.ontology.concepts,
      "paprika",
      "smoked-paprika",
    ].map((key) => ({
      id: conceptId(key),
      canonicalName: key.replace(/-/g, " "),
    }));
    const relationships = fixture.ontology.relationships.map(
      ([source, , target]) => ({
        sourceId: conceptId(source),
        targetId: conceptId(target),
      })
    );

    const suggestions = suggestRelationships(context, concepts, relationships);

    expect(suggestions).toEqual([
      {
        key: `name-suffix:${conceptId("smoked-paprika")}->${conceptId("paprika")}`,
        payload: {
          type: "RELATIONSHIP_SUGGESTION",
          sourceConceptId: conceptId("smoked-paprika"),
          targetConceptId: conceptId("paprika"),
          relationshipType: "IS_A",
          evidence: '"smoked paprika" ends with "paprika"',
        },
      },
    ]);
  });
});

describe("discover edge cases", () => {
  it("records known words before an unknown food as neighbors", () => {
    expect(discoveriesFor("1 cup chopped calamansi")[0]?.payload).toMatchObject(
      {
        type: "UNKNOWN_FOOD_PHRASE",
        phrase: "calamansi",
        neighbors: ["chopped"],
      }
    );
  });

  it("suggests roles for words after the head and inside parentheses", () => {
    expect(
      discoveriesFor("1 lb chicken thighs skinned")[0]?.payload
    ).toMatchObject({
      token: "skinned",
      position: "POST_HEAD",
      suggestedRoles: ["PREPARATION"],
    });
    expect(discoveriesFor("2 cups milk organic")[0]?.payload).toMatchObject({
      token: "organic",
      suggestedRoles: ["PREPARATION", "INSTRUCTION"],
    });
    expect(
      discoveriesFor("1 cup parsley (finely organic)")[0]?.payload
    ).toMatchObject({
      token: "organic",
      suggestedRoles: ["INSTRUCTION", "ATTRIBUTE"],
    });
  });

  it("handles lines without a phrase, such as a bare quantity", () => {
    expect(summary("2 cups")).toEqual([]);
    expect(summary("1 (14 oz) can")).toEqual([]);
  });

  it("finds no food phrase when the line ends in a known modifier, and queues or-alternatives for resolution review", () => {
    expect(summary("1 cup finely")).toEqual([]);
    expect(summary("1 cup milk or salt")).toEqual([
      "RESOLUTION_REVIEW|milk|alternative:or",
    ]);
  });

  it("queues the unmatched side of an or-alternative as an unknown food phrase", () => {
    const withVenison = semanticContext((fixture) => ({
      ...fixture,
      entries: [
        ...fixture.entries,
        {
          id: fixtureId("entry:venison-chops"),
          text: "venison chops",
          role: "FOOD",
          concept: "venison-chops",
        },
        {
          id: fixtureId("entry:large"),
          text: "large",
          role: "ATTRIBUTE",
          attributeValue: "size:large",
        },
      ],
      ontology: {
        ...fixture.ontology,
        concepts: [...fixture.ontology.concepts, "venison-chops"],
      },
    }));
    const line =
      "frenched antelope chops or large venison chops (about 3 lb.)";
    const discoveries = discover(
      processIngredientLine(line, withVenison),
      withVenison
    );

    expect(
      discoveries.map(
        (discovery) => `${discovery.payload.type}|${discovery.key}`
      )
    ).toContain("UNKNOWN_FOOD_PHRASE|frenched antelope chops");
    expect(discoveries).toContainEqual(
      expect.objectContaining({
        key: "frenched antelope chops",
        span: { start: 0, end: 23, text: "frenched antelope chops" },
        payload: expect.objectContaining({
          type: "UNKNOWN_FOOD_PHRASE",
          phrase: "frenched antelope chops",
          headToken: "chops",
        }),
      })
    );
  });
});
