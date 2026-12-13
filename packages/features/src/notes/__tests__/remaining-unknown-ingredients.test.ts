import { describe, expect, it } from "vitest";

import type { NoteMention } from "../../teach/mention-panel";
import type { NoteDetail, NoteIngredientLine } from "../types";
import {
  collectRemainingUnknownIngredients,
  splitIngredientNames,
} from "../components/remaining-unknown-ingredients";

describe("splitIngredientNames", () => {
  it("puts an already-plural phrase into name + plural", () => {
    expect(splitIngredientNames("eggs")).toEqual({
      name: "egg",
      plural: "eggs",
    });
    expect(splitIngredientNames("Hazelnuts")).toEqual({
      name: "hazelnut",
      plural: "hazelnuts",
    });
    expect(splitIngredientNames("bay leaves")).toEqual({
      name: "bay leaf",
      plural: "bay leaves",
    });
    expect(splitIngredientNames("venison chops")).toEqual({
      name: "venison chop",
      plural: "venison chops",
    });
  });

  it("does not invent a plural for singular phrases", () => {
    expect(splitIngredientNames("thyme")).toEqual({
      name: "thyme",
      plural: null,
    });
    expect(splitIngredientNames("goat cheese")).toEqual({
      name: "goat cheese",
      plural: null,
    });
    expect(splitIngredientNames("venison chop")).toEqual({
      name: "venison chop",
      plural: null,
    });
  });
});

function mention(overrides: Partial<NoteMention> = {}): NoteMention {
  return {
    id: "m1",
    segmentIndex: 0,
    rawText: "6 eggs",
    status: "UNRESOLVED",
    concept: null,
    quantity: null,
    verified: false,
    summary: {
      status: "UNRESOLVED",
      conceptId: null,
      conceptName: null,
      attributes: [],
      preparations: [],
      candidateCount: 0,
      score: null,
      text: "eggs",
      highlights: [],
    },
    tokens: [
      {
        span: { start: 2, end: 6, text: "eggs" },
        kind: "UNKNOWN",
        roles: [],
        zone: "MAIN",
      },
    ],
    candidates: [],
    unresolved: [{ start: 2, end: 6, text: "eggs" }],
    ...overrides,
  };
}

function line(overrides: Partial<NoteIngredientLine> = {}): NoteIngredientLine {
  return {
    id: "line-1",
    blockIndex: 0,
    lineIndex: 0,
    reference: "6 eggs",
    parseStatus: "COMPLETED_SUCCESSFULLY",
    reviewStatus: "UNREVIEWED",
    isActive: true,
    parserVersion: "v2",
    mentions: [mention()],
    ...overrides,
  };
}

function note(lines: NoteIngredientLine[]): Pick<NoteDetail, "ingredientBlocks"> {
  return { ingredientBlocks: [{ blockIndex: 0, lines }] };
}

describe("collectRemainingUnknownIngredients", () => {
  it("dedupes phrases and splits plurals", () => {
    const rows = collectRemainingUnknownIngredients(
      note([
        line(),
        line({
          id: "line-2",
          reference: "fresh thyme",
          mentions: [
            mention({
              id: "m2",
              rawText: "fresh thyme",
              unresolved: [{ start: 6, end: 11, text: "thyme" }],
              tokens: [
                {
                  span: { start: 6, end: 11, text: "thyme" },
                  kind: "UNKNOWN",
                  roles: [],
                  zone: "MAIN",
                },
              ],
            }),
          ],
        }),
        line({
          id: "line-3",
          reference: "2 eggs",
          mentions: [mention({ id: "m3", rawText: "2 eggs" })],
        }),
      ])
    );

    expect(rows).toEqual([
      {
        key: expect.any(String),
        sourcePhrase: "eggs",
        name: "egg",
        plural: "eggs",
        mentionId: "m1",
        openDiscoveryId: null,
      },
      {
        key: expect.any(String),
        sourcePhrase: "thyme",
        name: "thyme",
        plural: null,
        mentionId: "m2",
        openDiscoveryId: null,
      },
    ]);
  });

  it("keeps an open Teach discovery id when present", () => {
    const rows = collectRemainingUnknownIngredients(
      note([
        line({
          mentions: [
            mention({
              openDiscoveryId: "disc-1",
              unresolved: [{ start: 2, end: 6, text: "eggs" }],
            }),
          ],
        }),
      ])
    );
    expect(rows[0]).toMatchObject({
      name: "egg",
      openDiscoveryId: "disc-1",
    });
  });

  it("skips inactive lines and section headings", () => {
    expect(
      collectRemainingUnknownIngredients(
        note([
          line({ isActive: false }),
          line({
            id: "heading",
            lineKind: "SECTION_HEADING",
            reference: "For the filling",
            mentions: [],
          }),
        ])
      )
    ).toEqual([]);
  });
});
