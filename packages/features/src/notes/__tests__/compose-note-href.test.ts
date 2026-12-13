import { describe, expect, it } from "vitest";

import {
  composedHeadingFromProposal,
  composeNoteHref,
} from "../compose-note-href";

describe("composeNoteHref", () => {
  it("builds a note deep link with a stripped composed name", () => {
    expect(composeNoteHref("n1", "For the Cumberland sauce:")).toBe(
      "/notes/n1?compose=Cumberland%20sauce"
    );
  });
});

describe("composedHeadingFromProposal", () => {
  it("prefers a SECTION_HEADING split part", () => {
    expect(
      composedHeadingFromProposal({
        parts: [
          { kind: "SECTION_HEADING", text: "For the Cumberland sauce:" },
          { kind: "INSTRUCTION", text: "Combine all the ingredients." },
        ],
        signals: [],
        text: "For the Cumberland sauce: Combine all…",
      })
    ).toBe("For the Cumberland sauce:");
  });

  it("falls back to colon-heading signal text", () => {
    expect(
      composedHeadingFromProposal({
        parts: [],
        signals: [
          { id: "COLON_HEADING", text: "For the Cumberland sauce:" },
        ],
        text: "For the Cumberland sauce: Combine all…",
      })
    ).toBe("For the Cumberland sauce:");
  });
});
