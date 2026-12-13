import type { ReactNode } from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../app-navigation";
import type { NoteMention } from "../../teach/mention-panel";
import {
  NoteIngredientLineDisplay,
  linkedLinePieces,
  serializeIngredientBlocks,
  serializeInstructionLines,
} from "../components/note-line-display";
import type { NoteIngredientLine } from "../types";

function mention(overrides: Partial<NoteMention> = {}): NoteMention {
  return {
    id: "m1",
    segmentIndex: 0,
    rawText: "1 tsp salt",
    status: "AUTO_RESOLVED",
    concept: { id: "c1", canonicalName: "salt", status: "VERIFIED" },
    quantity: null,
    verified: false,
    summary: {
      status: "AUTO_RESOLVED",
      conceptId: "c1",
      conceptName: "salt",
      attributes: [],
      preparations: [],
      candidateCount: 1,
      score: 0.9,
      text: "salt",
      highlights: [],
    },
    tokens: [
      {
        span: { start: 6, end: 10, text: "salt" },
        kind: "LEXEME",
        roles: ["FOOD"],
        zone: "MAIN",
      },
    ],
    candidates: [],
    unresolved: [],
    ...overrides,
  };
}

function line(overrides: Partial<NoteIngredientLine> = {}): NoteIngredientLine {
  return {
    id: "line-1",
    blockIndex: 0,
    lineIndex: 0,
    reference: "1 tsp salt",
    parseStatus: "COMPLETED_SUCCESSFULLY",
    reviewStatus: "UNREVIEWED",
    isActive: true,
    parserVersion: "v2",
    mentions: [mention()],
    ...overrides,
  };
}

function renderWithNav(node: ReactNode) {
  const push = vi.fn();
  return {
    push,
    ...render(
      <AppNavigationProvider push={push}>{node}</AppNavigationProvider>
    ),
  };
}

describe("linkedLinePieces", () => {
  it("links only the FOOD span inside the line", () => {
    expect(linkedLinePieces("1 tsp salt", [mention()])).toEqual([
      { text: "1 tsp " },
      {
        text: "salt",
        concept: { id: "c1", canonicalName: "salt", status: "VERIFIED" },
      },
    ]);
  });

  it("links multiple non-overlapping food phrases", () => {
    const salt = mention({
      id: "m-salt",
      tokens: [
        {
          span: { start: 0, end: 4, text: "salt" },
          kind: "LEXEME",
          roles: ["FOOD"],
          zone: "MAIN",
        },
      ],
    });
    const pepper = mention({
      id: "m-pepper",
      concept: { id: "c2", canonicalName: "black pepper", status: "VERIFIED" },
      tokens: [
        {
          span: { start: 9, end: 15, text: "pepper" },
          kind: "LEXEME",
          roles: ["FOOD"],
          zone: "MAIN",
        },
      ],
    });
    expect(linkedLinePieces("salt and pepper", [salt, pepper])).toEqual([
      {
        text: "salt",
        concept: { id: "c1", canonicalName: "salt", status: "VERIFIED" },
      },
      { text: " and " },
      {
        text: "pepper",
        concept: {
          id: "c2",
          canonicalName: "black pepper",
          status: "VERIFIED",
        },
      },
    ]);
  });

  it("links each side of an or-alternative as its own food, not one span across or", () => {
    const line =
      "frenched antelope chops or large venison chops (about 3 lb.)";
    const antelope = {
      id: "c-antelope",
      canonicalName: "antelope chop",
      status: "PROPOSED" as const,
    };
    const venison = {
      id: "c-venison",
      canonicalName: "venison chop",
      status: "VERIFIED" as const,
    };
    expect(
      linkedLinePieces(line, [
        mention({
          id: "m-or",
          rawText: line,
          status: "NEEDS_REVIEW",
          concept: antelope,
          summary: {
            status: "NEEDS_REVIEW",
            conceptId: antelope.id,
            conceptName: antelope.canonicalName,
            attributes: [],
            preparations: ["frenched"],
            candidateCount: 2,
            score: 0.833,
            text: "antelope chop / venison chop",
            highlights: [],
          },
          tokens: [
            {
              span: { start: 9, end: 17, text: "antelope" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
            {
              span: { start: 18, end: 23, text: "chops" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
            {
              span: { start: 24, end: 26, text: "or" },
              kind: "WORD",
              roles: [],
              zone: "MAIN",
            },
            {
              span: { start: 27, end: 32, text: "large" },
              kind: "LEXEME",
              roles: ["ATTRIBUTE"],
              zone: "MAIN",
            },
            {
              span: { start: 33, end: 40, text: "venison" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
            {
              span: { start: 41, end: 46, text: "chops" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
          ],
          candidates: [
            {
              conceptId: antelope.id,
              conceptName: antelope.canonicalName,
              score: 0.833,
              reasons: [
                "head:antelope chop(2 tokens)",
                "entry:PLURAL",
                "alternative:or",
              ],
              attributes: [],
              preparations: ["frenched"],
              modifiers: [],
            },
            {
              conceptId: venison.id,
              conceptName: venison.canonicalName,
              score: 0.833,
              reasons: [
                "head:venison chop(2 tokens)",
                "entry:PLURAL",
                "alternative:or",
              ],
              attributes: ["size:large"],
              preparations: [],
              modifiers: [],
            },
          ],
        }),
      ])
    ).toEqual([
      { text: "frenched " },
      { text: "antelope chops", concept: antelope },
      { text: " or large " },
      {
        text: "venison chops",
        concept: {
          id: venison.id,
          canonicalName: venison.canonicalName,
          status: "VERIFIED",
        },
      },
      { text: " (about 3 lb.)" },
    ]);
  });

  it("links unresolved spans that have an open Teach discovery", () => {
    expect(
      linkedLinePieces("¼ teaspoon dry mustard", [
        mention({
          id: "m-dry",
          rawText: "¼ teaspoon dry mustard",
          status: "UNRESOLVED",
          concept: null,
          summary: {
            status: "UNRESOLVED",
            conceptId: null,
            conceptName: null,
            attributes: [],
            preparations: [],
            candidateCount: 0,
            score: null,
            text: "dry mustard",
            highlights: [{ start: 11, end: 22, text: "dry mustard" }],
          },
          tokens: [],
          unresolved: [{ start: 11, end: 22, text: "dry mustard" }],
          openDiscoveryId: "disc-dry-mustard",
        }),
      ])
    ).toEqual([
      { text: "¼ teaspoon " },
      { text: "dry mustard", discoveryId: "disc-dry-mustard" },
    ]);
  });

  it("links each leftover unresolved span on a resolved food, and the whole or-mention when unresolved is empty", () => {
    expect(
      linkedLinePieces("1 cup whole milk, plus extra for serving", [
        mention({
          id: "m-milk",
          rawText: "1 cup whole milk, plus extra for serving",
          status: "AUTO_RESOLVED",
          concept: {
            id: "c-milk",
            canonicalName: "whole milk",
            status: "VERIFIED",
          },
          tokens: [
            {
              span: { start: 6, end: 16, text: "whole milk" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
          ],
          unresolved: [
            { start: 18, end: 28, text: "plus extra" },
            { start: 33, end: 40, text: "serving" },
          ],
          openDiscoveryId: "disc-resolution-milk",
        }),
      ])
    ).toEqual([
      { text: "1 cup " },
      {
        text: "whole milk",
        concept: {
          id: "c-milk",
          canonicalName: "whole milk",
          status: "VERIFIED",
        },
      },
      { text: ", " },
      { text: "plus extra", discoveryId: "disc-resolution-milk" },
      { text: " for " },
      { text: "serving", discoveryId: "disc-resolution-milk" },
    ]);

    const orLine =
      "frenched antelope chops or large venison chops (about 3 lb.)";
    expect(
      linkedLinePieces(orLine, [
        mention({
          id: "m-or",
          rawText: orLine,
          status: "NEEDS_REVIEW",
          concept: {
            id: "c-antelope",
            canonicalName: "antelope chop",
            status: "PROPOSED",
          },
          tokens: [
            {
              span: { start: 9, end: 23, text: "antelope chops" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
          ],
          unresolved: [],
          openDiscoveryId: "disc-resolution-or",
        }),
      ])
    ).toEqual([
      { text: "frenched", discoveryId: "disc-resolution-or" },
      { text: " " },
      {
        text: "antelope chops",
        concept: {
          id: "c-antelope",
          canonicalName: "antelope chop",
          status: "PROPOSED",
        },
      },
      { text: " " },
      {
        text: "or large venison chops (about 3 lb.)",
        discoveryId: "disc-resolution-or",
      },
    ]);
  });

  it("keeps a Teach link on the unapproved part when food already resolved", () => {
    expect(
      linkedLinePieces("¼ teaspoon dry mustard", [
        mention({
          id: "m-dry",
          rawText: "¼ teaspoon dry mustard",
          status: "NEEDS_REVIEW",
          concept: {
            id: "c-mustard",
            canonicalName: "mustard",
            status: "PROPOSED",
          },
          summary: {
            status: "NEEDS_REVIEW",
            conceptId: "c-mustard",
            conceptName: "mustard",
            attributes: [],
            preparations: [],
            candidateCount: 1,
            score: 0.5,
            text: "mustard",
            highlights: [{ start: 15, end: 22, text: "mustard" }],
          },
          tokens: [
            {
              span: { start: 15, end: 22, text: "mustard" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
          ],
          unresolved: [{ start: 11, end: 22, text: "dry mustard" }],
          openDiscoveryId: "disc-dry-mustard",
        }),
      ])
    ).toEqual([
      { text: "¼ teaspoon " },
      { text: "dry", discoveryId: "disc-dry-mustard" },
      { text: " " },
      {
        text: "mustard",
        concept: {
          id: "c-mustard",
          canonicalName: "mustard",
          status: "PROPOSED",
        },
      },
    ]);
  });

  it("links proposed foods even without FOOD token roles", () => {
    expect(
      linkedLinePieces("1 cup port", [
        mention({
          id: "m-port",
          rawText: "1 cup port",
          status: "AUTO_RESOLVED",
          concept: {
            id: "c-port",
            canonicalName: "port",
            status: "PROPOSED",
          },
          summary: {
            status: "AUTO_RESOLVED",
            conceptId: "c-port",
            conceptName: "port",
            attributes: [],
            preparations: [],
            candidateCount: 1,
            score: 0.9,
            text: "port",
            highlights: [],
          },
          tokens: [],
          unresolved: [],
        }),
      ])
    ).toEqual([
      { text: "1 cup " },
      {
        text: "port",
        concept: { id: "c-port", canonicalName: "port", status: "PROPOSED" },
      },
    ]);
  });

  it("falls back to mention rawText when the canonical name is not in the line", () => {
    expect(
      linkedLinePieces("Zest and juice of 1 lemon", [
        mention({
          id: "m-zest",
          rawText: "Zest",
          status: "AUTO_RESOLVED",
          concept: {
            id: "c-zest",
            canonicalName: "lemon zest",
            status: "VERIFIED",
          },
          summary: {
            status: "AUTO_RESOLVED",
            conceptId: "c-zest",
            conceptName: "lemon zest",
            attributes: [],
            preparations: [],
            candidateCount: 1,
            score: 0.7,
            text: "lemon zest",
            highlights: [],
          },
          tokens: [],
          unresolved: [],
        }),
        mention({
          id: "m-juice",
          rawText: "juice",
          status: "AUTO_RESOLVED",
          concept: {
            id: "c-juice",
            canonicalName: "lemon juice",
            status: "VERIFIED",
          },
          summary: {
            status: "AUTO_RESOLVED",
            conceptId: "c-juice",
            conceptName: "lemon juice",
            attributes: [],
            preparations: [],
            candidateCount: 1,
            score: 0.7,
            text: "lemon juice",
            highlights: [],
          },
          tokens: [],
          unresolved: [],
        }),
      ])
    ).toEqual([
      {
        text: "Zest",
        concept: {
          id: "c-zest",
          canonicalName: "lemon zest",
          status: "VERIFIED",
        },
      },
      { text: " and " },
      {
        text: "juice",
        concept: {
          id: "c-juice",
          canonicalName: "lemon juice",
          status: "VERIFIED",
        },
      },
      { text: " of 1 lemon" },
    ]);
  });
});

describe("NoteIngredientLineDisplay", () => {
  it("inlines the food link in the line when parsing succeeded", () => {
    renderWithNav(<NoteIngredientLineDisplay line={line()} />);
    const link = screen.getByRole("link", { name: "salt" });
    expect(link).toHaveAttribute("href", "/ingredients?id=c1");
    expect(link.parentElement).toHaveTextContent("1 tsp salt");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("styles parse failures in red and opens that line in Teach", async () => {
    const onEnsureGrammarReview = vi.fn(async () => ({
      success: true as const,
      data: { discoveryId: "d1" },
    }));
    const { push } = renderWithNav(
      <NoteIngredientLineDisplay
        line={line({
          parseStatus: "COMPLETED_WITH_ERROR",
          mentions: [],
        })}
        onEnsureGrammarReview={onEnsureGrammarReview}
      />
    );

    const teachLink = screen.getByRole("button", {
      name: /1 tsp salt.*could not be parsed/i,
    });
    expect(teachLink).toHaveClass("text-error-700");
    fireEvent.click(teachLink);
    await waitFor(() =>
      expect(onEnsureGrammarReview).toHaveBeenCalledWith("line-1")
    );
    expect(push).toHaveBeenCalledWith("/teach/d1");
  });

  it("styles parse errors without a Teach action when curation is unavailable", () => {
    renderWithNav(
      <NoteIngredientLineDisplay
        line={line({ parseStatus: "COMPLETED_WITH_ERROR", mentions: [] })}
      />
    );
    expect(screen.getByTitle("This line could not be parsed")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /open in Teach/i })
    ).not.toBeInTheDocument();
  });

  it("links unresolved Teach-queue phrases in red", () => {
    renderWithNav(
      <NoteIngredientLineDisplay
        line={line({
          reference: "¼ teaspoon dry mustard",
          mentions: [
            mention({
              id: "m-dry",
              rawText: "¼ teaspoon dry mustard",
              status: "UNRESOLVED",
              concept: null,
              summary: {
                status: "UNRESOLVED",
                conceptId: null,
                conceptName: null,
                attributes: [],
                preparations: [],
                candidateCount: 0,
                score: null,
                text: "dry mustard",
                highlights: [{ start: 11, end: 22, text: "dry mustard" }],
              },
              tokens: [],
              unresolved: [{ start: 11, end: 22, text: "dry mustard" }],
              openDiscoveryId: "disc-dry-mustard",
            }),
          ],
        })}
      />
    );
    const link = screen.getByRole("link", { name: /dry mustard/i });
    expect(link).toHaveAttribute("href", "/teach/disc-dry-mustard");
    expect(link).toHaveClass("text-error-700");
  });
});

describe("serializeIngredientBlocks", () => {
  it("keeps blank lines between ingredient groups", () => {
    expect(
      serializeIngredientBlocks([
        {
          lines: [
            line({ id: "a", reference: "2 eggs" }),
            line({ id: "b", reference: "1 cup milk" }),
          ],
        },
        { lines: [line({ id: "c", reference: "1 tsp salt" })] },
      ])
    ).toBe("2 eggs\n1 cup milk\n\n1 tsp salt");
  });
});

describe("serializeInstructionLines", () => {
  it("joins active instructions with newlines", () => {
    expect(
      serializeInstructionLines([
        { text: "Whisk.", isActive: true },
        { text: "Bake.", isActive: true },
        { text: "Skip me", isActive: false },
      ])
    ).toBe("Whisk.\nBake.");
  });
});
