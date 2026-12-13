import type { ReactNode } from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../app-navigation";
import {
  MentionAnnotator,
  tokenizeLine,
  wordIndicesOverlappingSpan,
} from "../mention-annotator";
import type { TeachVocabulary } from "../types";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function withNavigation(children: ReactNode) {
  return (
    <AppNavigationProvider push={vi.fn()}>{children}</AppNavigationProvider>
  );
}

const vocabulary: TeachVocabulary = {
  definitions: [
    {
      id: "00000000-0000-4000-8000-0000000000d1",
      key: "color",
      name: "Color",
    },
  ],
  attributeValues: [
    {
      id: "00000000-0000-4000-8000-0000000000a1",
      key: "extra_virgin",
      label: "Extra-virgin",
      definitionId: "00000000-0000-4000-8000-0000000000d1",
      definitionKey: "fat",
      definitionName: "Fat",
    },
  ],
  preparations: [
    { id: "00000000-0000-4000-8000-0000000000b1", key: "chop", label: "Chop" },
  ],
  degreeKeys: ["fine"],
  measurementModifierKeys: ["heaping"],
  instructionKeys: ["divided"],
};

describe("tokenizeLine", () => {
  it("keeps offsets for multi-word food phrases", () => {
    const words = tokenizeLine("2 tablespoons balsamic vinegar");
    expect(words.filter((word) => word.selectable).map((word) => word.text)).toEqual([
      "2",
      "tablespoons",
      "balsamic",
      "vinegar",
    ]);
  });
});

describe("wordIndicesOverlappingSpan", () => {
  it("selects only selectable words that overlap the unknown phrase span", () => {
    const words = tokenizeLine("¼ teaspoon dry mustard");
    const indices = wordIndicesOverlappingSpan(words, { start: 11, end: 22 });
    expect(
      [...indices].sort((a, b) => a - b).map((index) => words[index]?.text)
    ).toEqual(["dry", "mustard"]);
  });
});

describe("selection across punctuation", () => {
  it("lets Comment save a parenthetical that includes commas", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught: comment may substitute currant, blackberry, or wild dewberry jelly",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="½ cup jelly (may substitute currant, blackberry, or wild dewberry jelly)"
        mentionId="00000000-0000-4000-8000-0000000000c6"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "may", exact: true }));
    const jellyChips = screen.getAllByRole("button", {
      name: "jelly",
      exact: true,
    });
    fireEvent.click(jellyChips[jellyChips.length - 1]!);
    expect(
      screen.getByText((_, element) =>
        Boolean(
          element?.tagName === "P" &&
            element.textContent?.includes("Selected:") &&
            element.textContent.includes(
              "may substitute currant, blackberry, or wild dewberry jelly"
            )
        )
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "IGNORE_TOKEN",
          token: "may substitute currant, blackberry, or wild dewberry jelly",
        },
        null
      )
    );
  });
});

describe("MentionAnnotator", () => {
  it("tints selectable word chips by role without a duplicate reading strip", () => {
    render(
      <MentionAnnotator
        lineText="1 ½ lbs boneless chicken thighs, finely diced"
        mentionId="00000000-0000-4000-8000-0000000000c0"
        vocabulary={vocabulary}
        tokens={[
          {
            span: { start: 9, end: 17, text: "boneless" },
            kind: "LEXEME",
            roles: ["ATTRIBUTE"],
            zone: "PHRASE",
          },
          {
            span: { start: 18, end: 32, text: "chicken thighs" },
            kind: "LEXEME",
            roles: ["FOOD"],
            zone: "PHRASE",
          },
          {
            span: { start: 34, end: 40, text: "finely" },
            kind: "LEXEME",
            roles: ["DEGREE"],
            zone: "TRAILING",
          },
          {
            span: { start: 41, end: 46, text: "diced" },
            kind: "LEXEME",
            roles: ["PREPARATION"],
            zone: "TRAILING",
          },
        ]}
        onApplyDecision={async () => ({
          success: true as const,
          data: {
            summary: "ok",
            mentionsUpdated: 0,
            needsBackgroundReinterpret: false,
            reinterpretCommand: null,
          },
        })}
        onSearchConcepts={async () => []}
      />
    );

    expect(
      screen.queryByLabelText("Current reading")
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Quantity")).not.toBeInTheDocument();
    expect(screen.queryByText("Reading")).not.toBeInTheDocument();
    // Legend stays on the note page header, not inside the annotator.
    expect(
      screen.queryByRole("list", { name: "Highlight legend" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "boneless" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "chicken" })
    ).toBeInTheDocument();
  });

  it("auto-links when the selected phrase exactly matches a catalog ingredient", async () => {
    const conceptId = "00000000-0000-4000-8000-0000000000aa";
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Linked balsamic vinegar",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));
    const onDone = vi.fn();

    render(
      <MentionAnnotator
        lineText="2 tablespoons balsamic vinegar"
        mentionId="00000000-0000-4000-8000-0000000000c1"
        initialSelectedText="balsamic vinegar"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => [
          {
            id: conceptId,
            canonicalName: "balsamic vinegar",
            status: "VERIFIED",
          },
        ]}
        onDone={onDone}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Ingredient" }));
    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CORRECT_MENTION",
          mentionId: "00000000-0000-4000-8000-0000000000c1",
          conceptId,
          attributeValueIds: [],
          teachPhrase: "balsamic vinegar",
        },
        null
      )
    );
    expect(onDone).toHaveBeenCalledWith("Linked balsamic vinegar", undefined);
  });

  it("labels a selected span as a new food concept", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: 'Created "balsamic vinegar"',
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="2 tablespoons balsamic vinegar"
        mentionId="00000000-0000-4000-8000-0000000000c1"
        initialSelectedText="balsamic vinegar"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    expect(
      screen.getByText((_, element) =>
        Boolean(
          element?.tagName === "P" &&
            element.textContent?.includes("Selected:") &&
            element.textContent.includes("balsamic vinegar")
        )
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ingredient" }));
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CREATE_CONCEPT",
          canonicalName: "balsamic vinegar",
          phrase: "balsamic vinegar",
          relationships: [],
          mentionId: "00000000-0000-4000-8000-0000000000c1",
        },
        null
      )
    );
  });

  it("creates an ingredient and opens the full card when Create new is chosen", async () => {
    const created = {
      id: "00000000-0000-4000-8000-0000000000bb",
      name: "venison backstrap",
      plural: null,
      isReviewed: false,
      reviewedAt: null,
      isComposedIngredient: false,
      propertyStates: [],
      dietaryTags: [],
      aliases: [],
      substitutions: [],
      relationships: [],
      variants: [],
      categories: [],
      tags: [],
      referenceCount: 0,
      references: [],
    };
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Corrected to venison backstrap",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));
    const onCreateIngredient = vi.fn(async () => created);
    const onLoadIngredient = vi.fn(async () => created);
    const onSaveIngredient = vi.fn(async () => ({
      success: true as const,
      data: { nextId: null },
    }));
    const onSearchIngredients = vi.fn(async () => []);

    render(
      withNavigation(
        <MentionAnnotator
          lineText="1 lb venison backstrap"
          mentionId="00000000-0000-4000-8000-0000000000c9"
          initialSelectedText="venison backstrap"
          vocabulary={vocabulary}
          onApplyDecision={onApplyDecision}
          onSearchConcepts={async () => []}
          ingredientCuration={{
            onCreateIngredient,
            onLoadIngredient,
            onSaveIngredient,
            onSearchIngredients,
            categoryOptions: [],
          }}
        />
      )
    );

    fireEvent.click(screen.getByRole("button", { name: "Ingredient" }));
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));

    await waitFor(() =>
      expect(onCreateIngredient).toHaveBeenCalledWith({
        name: "venison backstrap",
        plural: null,
      })
    );
    expect(
      await screen.findByLabelText("Name", { exact: true })
    ).toHaveValue("venison backstrap");
    expect(
      screen.getByText(/Edit names, properties, and base ingredients here/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save label" }));
    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CORRECT_MENTION",
          mentionId: "00000000-0000-4000-8000-0000000000c9",
          conceptId: created.id,
          attributeValueIds: [],
          teachPhrase: "venison backstrap",
        },
        null
      )
    );
    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        { type: "APPROVE_CONCEPT", conceptId: created.id },
        null
      )
    );
  });

  it("labels a selected span as an attribute lexicon entry", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught attribute",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="extra-virgin olive oil"
        mentionId="00000000-0000-4000-8000-0000000000c2"
        initialSelectedText="extra-virgin"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Modifies ingredient" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Attribute" }));
    // Unknown attribute defaults to Create new — switch to existing
    fireEvent.click(screen.getByRole("button", { name: "Existing attribute" }));
    fireEvent.change(screen.getByLabelText("Attribute value"), {
      target: { value: "00000000-0000-4000-8000-0000000000a1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CLASSIFY_MODIFIER",
          token: "extra-virgin",
          role: "ATTRIBUTE",
          attributeValueId: "00000000-0000-4000-8000-0000000000a1",
        },
        null
      )
    );
  });

  it("creates a new attribute value for the selected span", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught attribute",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="1 tsp smoky paprika"
        mentionId="00000000-0000-4000-8000-0000000000c4"
        initialSelectedText="smoky"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Modifies ingredient" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Attribute" }));
    expect(screen.getByRole("button", { name: "Create new" })).toHaveClass(
      /bg-greyscale-900/
    );
    fireEvent.change(screen.getByLabelText("Dimension"), {
      target: { value: "00000000-0000-4000-8000-0000000000d1" },
    });
    fireEvent.change(screen.getByLabelText("Value label"), {
      target: { value: "Smoky" },
    });
    fireEvent.change(screen.getByLabelText("Value key"), {
      target: { value: "smoky" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CLASSIFY_MODIFIER",
          token: "smoky",
          role: "ATTRIBUTE",
          newAttribute: {
            definitionId: "00000000-0000-4000-8000-0000000000d1",
            key: "smoky",
            label: "Smoky",
          },
        },
        null
      )
    );
  });

  it("creates a new attribute dimension and value", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught attribute",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="1 jar jarred tomatoes"
        mentionId="00000000-0000-4000-8000-0000000000c5"
        initialSelectedText="jarred"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Modifies ingredient" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Attribute" }));
    fireEvent.click(screen.getByRole("button", { name: "New dimension" }));
    fireEvent.change(screen.getByLabelText("Dimension name"), {
      target: { value: "Packaging" },
    });
    fireEvent.change(screen.getByLabelText("Dimension key"), {
      target: { value: "packaging" },
    });
    fireEvent.change(screen.getByLabelText("Value label"), {
      target: { value: "Jarred" },
    });
    fireEvent.change(screen.getByLabelText("Value key"), {
      target: { value: "jarred" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CLASSIFY_MODIFIER",
          token: "jarred",
          role: "ATTRIBUTE",
          newAttribute: {
            newDefinition: { key: "packaging", name: "Packaging" },
            key: "jarred",
            label: "Jarred",
          },
        },
        null
      )
    );
  });

  it("creates a new preparation for the selected span", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught preparation",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="1 cup spatchcocked chicken"
        mentionId="00000000-0000-4000-8000-0000000000c3"
        initialSelectedText="spatchcocked"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Modifies ingredient" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Preparation" }));
    expect(screen.getByRole("button", { name: "Create new" })).toHaveClass(
      /bg-greyscale-900/
    );
    fireEvent.change(screen.getByLabelText("Label"), {
      target: { value: "Spatchcocked" },
    });
    fireEvent.change(screen.getByLabelText("Key"), {
      target: { value: "spatchcock" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CLASSIFY_MODIFIER",
          token: "spatchcocked",
          role: "PREPARATION",
          newPreparation: { key: "spatchcock", label: "Spatchcocked" },
        },
        null
      )
    );
  });

  it("marks a selected span as a comment without grammar review by default", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught: comment optional",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="1 jar jelly (optional)"
        mentionId="00000000-0000-4000-8000-0000000000c4"
        initialSelectedText="optional"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(
      screen.getByText(/will be treated as a comment and left out of the reading/)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Flag for grammar review" })
    ).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        { type: "IGNORE_TOKEN", token: "optional" },
        null
      )
    );
  });

  it("deletes a covering lexicon entry from the selection", async () => {
    const entryId = "00000000-0000-4000-8000-0000000000e1";
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Deleted “optional”",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      withNavigation(
        <MentionAnnotator
          lineText="1 cup sugar, optional"
          mentionId="00000000-0000-4000-8000-0000000000c7"
          vocabulary={vocabulary}
          tokens={[
            {
              span: { start: 14, end: 22, text: "optional" },
              kind: "LEXEME",
              roles: ["COMMENT"],
              entryIds: [entryId],
              zone: "TRAILING",
            },
          ]}
          onApplyDecision={onApplyDecision}
          onSearchConcepts={async () => []}
        />
      )
    );

    fireEvent.click(screen.getByRole("button", { name: "optional", exact: true }));
    expect(screen.getByText(/Taught as comment/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete from lexicon" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        { type: "RETIRE_ENTRY", entryId },
        null
      )
    );
  });

  it("includes flagForGrammarReview when the comment checkbox is checked", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught: comment may substitute",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));

    render(
      <MentionAnnotator
        lineText="1 jar jelly (may substitute currant jelly)"
        mentionId="00000000-0000-4000-8000-0000000000c5"
        initialSelectedText="may substitute currant jelly"
        vocabulary={vocabulary}
        onApplyDecision={onApplyDecision}
        onSearchConcepts={async () => []}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Flag for grammar review" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "IGNORE_TOKEN",
          token: "may substitute currant jelly",
          flagForGrammarReview: true,
        },
        null
      )
    );
  });
});
