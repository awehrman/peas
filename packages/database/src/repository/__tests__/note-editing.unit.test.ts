import { describe, expect, it } from "vitest";

import { fileStoredNoteContent } from "../note-editing";

describe("fileStoredNoteContent", () => {
  it("files ingredient groups and isolated instruction lines like import", () => {
    const filed = fileStoredNoteContent(
      "2 eggs\n1 cup milk\n\nFor the sauce:\n1 tsp salt\n\nWhisk everything together.\n\nBake until golden."
    );
    expect(filed.ingredients).toEqual([
      { blockIndex: 0, lineIndex: 0, text: "2 eggs", contentIndex: 0 },
      { blockIndex: 0, lineIndex: 1, text: "1 cup milk", contentIndex: 1 },
      { blockIndex: 1, lineIndex: 0, text: "For the sauce:", contentIndex: 3 },
      { blockIndex: 1, lineIndex: 1, text: "1 tsp salt", contentIndex: 4 },
    ]);
    expect(filed.instructions).toEqual([
      {
        lineIndex: 0,
        text: "Whisk everything together.",
        contentIndex: 6,
      },
      {
        lineIndex: 1,
        text: "Bake until golden.",
        contentIndex: 8,
      },
    ]);
  });

  it("drops lines shorter than three characters", () => {
    const filed = fileStoredNoteContent("2 eggs\n11\n\nWhisk everything together.");
    expect(filed.ingredients.map((line) => line.text)).toEqual(["2 eggs"]);
    expect(filed.instructions.map((line) => line.text)).toEqual([
      "Whisk everything together.",
    ]);
  });
});
