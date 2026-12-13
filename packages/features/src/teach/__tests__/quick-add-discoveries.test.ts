import { describe, expect, it } from "vitest";

import { foodPhraseFromDiscovery } from "../quick-add-discoveries-dialog";
import type { TeachDiscovery } from "../types";

function discovery(
  overrides: Partial<TeachDiscovery> &
    Pick<TeachDiscovery, "type" | "payload" | "title">
): TeachDiscovery {
  return {
    id: "d1",
    key: overrides.title,
    status: "OPEN",
    priority: 1,
    mentionCount: 1,
    distinctNoteCount: 1,
    concepts: [],
    entries: [],
    ...overrides,
  };
}

describe("foodPhraseFromDiscovery", () => {
  it("reads the payload phrase for Ingredients discoveries", () => {
    expect(
      foodPhraseFromDiscovery(
        discovery({
          type: "UNKNOWN_FOOD_PHRASE",
          title: "White Wine Vinegar",
          payload: {
            type: "UNKNOWN_FOOD_PHRASE",
            phrase: "white wine vinegar",
            headToken: "vinegar",
          },
        })
      )
    ).toBe("white wine vinegar");
  });

  it("falls back to the title and ignores non-ingredient discoveries", () => {
    expect(
      foodPhraseFromDiscovery(
        discovery({
          type: "UNKNOWN_FOOD_PHRASE",
          title: "pancetta",
          payload: { type: "UNKNOWN_FOOD_PHRASE", phrase: "", headToken: null },
        })
      )
    ).toBe("pancetta");
    expect(
      foodPhraseFromDiscovery(
        discovery({
          type: "UNKNOWN_MODIFIER",
          title: "finely",
          payload: {
            type: "UNKNOWN_MODIFIER",
            token: "finely",
            position: "PRE_HEAD",
            neighbors: [],
          },
        })
      )
    ).toBeNull();
  });
});
