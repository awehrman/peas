import type { ReactNode } from "react";

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../app-navigation";
import { decisionOptionsFor, initialPayload } from "../decision-options";
import { DiscoveryQueuePageContent } from "../discovery-queue";
import { DiscoveryReviewPageContent } from "../discovery-review";
import { HighlightedLine, RoleLegend } from "../highlighted-line";
import { ImpactPreview } from "../impact-preview";
import {
  defaultTeachPhrase,
  MentionPanel,
  type NoteMention,
} from "../mention-panel";
import { PlaygroundPageContent } from "../playground";
import type {
  ConceptRef,
  DecisionPreview,
  ResolutionView,
  TeachDiscovery,
  TeachVocabulary,
} from "../types";

const MILK: ConceptRef = {
  id: "00000000-0000-4000-8000-000000000001",
  canonicalName: "milk",
  status: "VERIFIED",
};
const TOMATO: ConceptRef = {
  id: "00000000-0000-4000-8000-000000000002",
  canonicalName: "tomato",
  status: "VERIFIED",
};

const vocabulary: TeachVocabulary = {
  definitions: [{ id: "def-color", key: "color", name: "Color" }],
  attributeValues: [
    {
      id: "00000000-0000-4000-8000-0000000000a1",
      key: "green",
      label: "Green",
      definitionId: "def-color",
      definitionKey: "color",
      definitionName: "Color",
    },
  ],
  preparations: [
    { id: "00000000-0000-4000-8000-0000000000b1", key: "chop", label: "Chop" },
  ],
  degreeKeys: ["fine", "light"],
  measurementModifierKeys: ["heaping", "packed"],
  instructionKeys: ["divided"],
};

function discovery(
  overrides: Partial<TeachDiscovery> &
    Pick<TeachDiscovery, "type" | "payload" | "title">
): TeachDiscovery {
  return {
    id: "d1",
    key: overrides.title,
    status: "OPEN",
    priority: 4.2,
    mentionCount: 3,
    distinctNoteCount: 2,
    concepts: [],
    entries: [],
    ...overrides,
  };
}

const search = vi.fn(async (query: string) =>
  [MILK, TOMATO].filter((concept) => concept.canonicalName.includes(query))
);

function view(status: ResolutionView["status"], text: string): ResolutionView {
  return {
    status,
    conceptId: null,
    conceptName: null,
    attributes: [],
    preparations: [],
    candidateCount: 0,
    score: null,
    text,
    highlights: [],
  };
}

function withNavigation(children: ReactNode, push = vi.fn()) {
  return <AppNavigationProvider push={push}>{children}</AppNavigationProvider>;
}

describe("decisionOptionsFor", () => {
  it("offers create, map, and reject for an unknown food, prefilled from suggested heads", () => {
    const options = decisionOptionsFor(
      discovery({
        type: "UNKNOWN_FOOD_PHRASE",
        title: "calamansi juice",
        payload: {
          type: "UNKNOWN_FOOD_PHRASE",
          phrase: "calamansi juice",
          headToken: "juice",
          suggestedHeadConceptIds: [TOMATO.id],
        },
        concepts: [TOMATO],
      }),
      vocabulary,
      search
    );
    expect(options.map((option) => option.key)).toEqual([
      "create",
      "map",
      "reject",
    ]);
    expect(initialPayload(options)).toEqual({
      type: "CREATE_CONCEPT",
      canonicalName: "calamansi juice",
      phrase: "calamansi juice",
      relationships: [
        { targetConceptId: TOMATO.id, relationshipType: "DERIVED_FROM" },
      ],
    });
    expect(initialPayload(options, 1)).toBeNull();
    expect(initialPayload(options, 2)).toEqual({
      type: "REJECT",
      reason: "Not useful",
    });
  });

  it("keeps typed related-food drafts and blocks create until a related food is set", () => {
    const options = decisionOptionsFor(
      discovery({
        type: "UNKNOWN_FOOD_PHRASE",
        title: "venison backstrap",
        payload: {
          type: "UNKNOWN_FOOD_PHRASE",
          phrase: "venison backstrap",
          headToken: "backstrap",
          suggestedHeadConceptIds: [],
        },
        concepts: [],
      }),
      vocabulary,
      search
    );
    const create = options[0]!;
    const baseState = {
      concept: null,
      text: "venison backstrap",
      relatedText: "",
      relatedDraft: "",
      choice: "",
      relationshipType: "PART_OF" as const,
      conceptIds: [],
    };
    expect(create.build(baseState)).toBeNull();
    expect(
      create.build({
        ...baseState,
        relatedDraft: "venison",
      })
    ).toEqual({
      type: "CREATE_CONCEPT",
      canonicalName: "venison backstrap",
      phrase: "venison backstrap",
      relationships: [
        {
          relationshipType: "PART_OF",
          createTarget: { canonicalName: "venison" },
        },
      ],
    });
  });

  it("orders modifier roles by suggestion and guesses value keys", () => {
    const options = decisionOptionsFor(
      discovery({
        type: "UNKNOWN_MODIFIER",
        title: "loosely",
        payload: {
          type: "UNKNOWN_MODIFIER",
          token: "loosely",
          position: "PRE_HEAD",
          neighbors: ["packed"],
          suggestedRoles: ["DEGREE"],
          adjacentHeads: [{ conceptId: MILK.id, distinctNotes: 2 }],
        },
        concepts: [MILK],
      }),
      vocabulary,
      search
    );
    expect(options.map((option) => option.key)).toEqual([
      "degree",
      "measurement",
      "preparation",
      "attribute",
      "instruction",
      "comment",
      "reject",
    ]);
    expect(initialPayload(options)).toEqual({
      type: "CLASSIFY_MODIFIER",
      token: "loosely",
      role: "DEGREE",
      valueKey: "loose",
    });
    expect(initialPayload(options, 2)).toEqual({
      type: "CLASSIFY_MODIFIER",
      token: "loosely",
      role: "PREPARATION",
      preparationId: vocabulary.preparations[0]?.id,
    });
    expect(initialPayload(options, 3)).toEqual({
      type: "CLASSIFY_MODIFIER",
      token: "loosely",
      role: "ATTRIBUTE",
      attributeValueId: vocabulary.attributeValues[0]?.id,
      applicableConceptIds: [MILK.id],
    });
    expect(initialPayload(options, 5)).toEqual({
      type: "IGNORE_TOKEN",
      token: "loosely",
    });
  });

  it("builds attribute, identity, ambiguity, relationship, and fallback options", () => {
    const entry = {
      id: "00000000-0000-4000-8000-0000000000e1",
      text: "green",
      role: "ATTRIBUTE",
      targetLabel: "color: green",
      conceptId: null,
      attributeValueId: vocabulary.attributeValues[0]?.id ?? null,
    };
    const attribute = decisionOptionsFor(
      discovery({
        type: "ATTRIBUTE_INTERPRETATION",
        title: "green with tomato",
        payload: {
          type: "ATTRIBUTE_INTERPRETATION",
          phrase: "green",
          entryIds: [entry.id],
          headConceptId: TOMATO.id,
        },
        concepts: [TOMATO],
        entries: [entry],
      }),
      vocabulary,
      search
    );
    expect(attribute[0]?.label).toBe('"green" means color: green for tomato');
    expect(initialPayload(attribute)).toMatchObject({
      type: "CLASSIFY_MODIFIER",
      role: "ATTRIBUTE",
      applicableConceptIds: [TOMATO.id],
    });

    const identity = decisionOptionsFor(
      discovery({
        type: "IDENTITY_DECISION",
        title: "green milk",
        payload: {
          type: "IDENTITY_DECISION",
          phrase: "green milk",
          modifierEntryIds: [entry.id],
          headConceptId: MILK.id,
          cooccurrence: 3,
        },
        concepts: [MILK],
        entries: [entry],
      }),
      vocabulary,
      search
    );
    expect(
      identity.map(
        (option) => initialPayload(identity, identity.indexOf(option))?.type
      )
    ).toEqual([
      "CONCEPT_PLUS_ATTRIBUTE",
      "CREATE_CONCEPT",
      "MAP_TO_CONCEPT",
      "REJECT",
    ]);
    expect(initialPayload(identity, 1)).toMatchObject({
      relationships: [{ targetConceptId: MILK.id, relationshipType: "IS_A" }],
      attributeValueIds: [entry.attributeValueId],
    });

    const foods = [
      {
        ...entry,
        id: "00000000-0000-4000-8000-0000000000f1",
        role: "FOOD",
        targetLabel: "milk",
        conceptId: MILK.id,
        attributeValueId: null,
      },
      {
        ...entry,
        id: "00000000-0000-4000-8000-0000000000f2",
        role: "FOOD",
        targetLabel: "tomato",
        conceptId: TOMATO.id,
        attributeValueId: null,
      },
    ];
    const ambiguous = decisionOptionsFor(
      discovery({
        type: "AMBIGUOUS_MATCH",
        title: "pepper",
        payload: {
          type: "AMBIGUOUS_MATCH",
          phrase: "pepper",
          entryIds: foods.map((food) => food.id),
        },
        entries: foods,
      }),
      vocabulary,
      search
    );
    expect(initialPayload(ambiguous)).toEqual({
      type: "MAP_TO_CONCEPT",
      phrase: "pepper",
      conceptId: MILK.id,
      kind: "ALIAS",
      exclusive: true,
    });
    expect(initialPayload(ambiguous, 2)).toEqual({
      type: "MARK_AMBIGUOUS",
      phrase: "pepper",
      entryIds: foods.map((food) => food.id),
    });

    const relationship = decisionOptionsFor(
      discovery({
        type: "RELATIONSHIP_SUGGESTION",
        title: "x",
        payload: {
          type: "RELATIONSHIP_SUGGESTION",
          sourceConceptId: TOMATO.id,
          targetConceptId: MILK.id,
          relationshipType: "PART_OF",
          evidence: "legacy",
        },
        concepts: [TOMATO, MILK],
      }),
      vocabulary,
      search
    );
    expect(initialPayload(relationship)).toEqual({
      type: "ADD_RELATIONSHIP",
      sourceConceptId: TOMATO.id,
      targetConceptId: MILK.id,
      relationshipType: "PART_OF",
    });

    const drift = decisionOptionsFor(
      discovery({
        type: "VERIFIED_DRIFT",
        title: "drift",
        payload: {
          type: "VERIFIED_DRIFT",
          mentionId: MILK.id,
          verifiedConceptId: null,
          proposedConceptId: null,
          parserVersion: "2",
          lastSeen: 1,
          lexiconRevision: 1,
        },
      }),
      vocabulary,
      search
    );
    expect(drift.map((option) => option.key)).toEqual(["reject"]);

    const mentionId = "00000000-0000-4000-8000-0000000000m1";
    const review = decisionOptionsFor(
      discovery({
        type: "RESOLUTION_REVIEW",
        title: "whole milk (serving)",
        payload: {
          type: "RESOLUTION_REVIEW",
          phrase: "whole milk",
          conceptId: MILK.id,
          mentionId,
          reasons: ["head:whole milk(2 tokens)"],
          unresolved: ["serving"],
        },
        concepts: [MILK],
      }),
      vocabulary,
      search
    );
    expect(review.map((option) => option.key)).toEqual([
      "accept",
      "assign",
      "ignore-serving",
      "instruction-serving",
      "reject",
    ]);
    expect(initialPayload(review)).toEqual({
      type: "CORRECT_MENTION",
      mentionId,
      conceptId: MILK.id,
      attributeValueIds: [],
    });
    expect(initialPayload(review, 2)).toEqual({
      type: "IGNORE_TOKEN",
      token: "serving",
    });

    const dangling = decisionOptionsFor(
      discovery({
        type: "RESOLUTION_REVIEW",
        title: "black peppercorns (Freshly)",
        payload: {
          type: "RESOLUTION_REVIEW",
          phrase: "black peppercorns",
          conceptId: MILK.id,
          mentionId,
          reasons: ["dangling_degree:Freshly"],
          unresolved: ["Freshly"],
          danglingDegrees: [{ degree: "Freshly", neighbor: "ground" }],
        },
        concepts: [MILK],
      }),
      vocabulary,
      search
    );
    expect(dangling.map((option) => option.key)).toEqual([
      "degree-prep-Freshly-ground",
      "accept",
      "assign",
      "reject",
    ]);
    expect(initialPayload(dangling)).toEqual({
      type: "CLASSIFY_MODIFIER",
      token: "ground",
      role: "PREPARATION",
      newPreparation: { key: "ground", label: "ground" },
    });
  });
});

describe("HighlightedLine", () => {
  it("styles words by role, names the role for screen readers, and marks spans", () => {
    const { container } = render(
      <p>
        <HighlightedLine
          text="2 cups organic milk"
          tokens={[
            {
              span: { start: 7, end: 14, text: "organic" },
              kind: "UNKNOWN",
              roles: [],
              zone: "MAIN",
            },
            {
              span: { start: 15, end: 19, text: "milk" },
              kind: "LEXEME",
              roles: ["FOOD"],
              zone: "MAIN",
            },
          ]}
          marks={[{ start: 7, end: 14, text: "organic" }]}
        />
      </p>
    );
    expect(container.textContent).toBe(
      "2 cups organic (unknown) milk (ingredient)"
    );
    expect(container.querySelector("mark")?.textContent).toBe(
      "organic (unknown)"
    );
    render(<RoleLegend />);
    const legend = screen.getByLabelText("Highlight legend");
    expect(legend).toHaveTextContent("ingredient");
    expect(legend).toHaveTextContent("comment");
  });
});

describe("ImpactPreview", () => {
  const preview: DecisionPreview = {
    revision: 7,
    counts: {
      scanned: 3,
      affected: 2,
      newlyResolved: 1,
      conceptChanged: 1,
      attributesChanged: 0,
      becameAmbiguous: 1,
      becameUnresolved: 0,
      verifiedConflicts: 1,
    },
    examples: [
      {
        mentionId: "m1",
        noteId: "n1",
        noteTitle: "Pie",
        lineText: "2 tbsp icing sugar",
        before: view("UNRESOLVED", "unresolved: icing sugar"),
        after: view("AUTO_RESOLVED", "powdered sugar"),
        verifiedConflict: false,
      },
      {
        mentionId: "m2",
        noteId: null,
        noteTitle: null,
        lineText: "1 cup sugar",
        before: view("VERIFIED", "sugar"),
        after: view("AUTO_RESOLVED", "powdered sugar"),
        verifiedConflict: true,
      },
    ],
    truncated: true,
  };

  it("explains every state in a polite live region", () => {
    const { rerender, container } = render(
      <ImpactPreview preview={null} isLoading={false} error={null} />
    );
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent(
      "Choose an option"
    );
    rerender(<ImpactPreview preview={null} isLoading error={null} />);
    expect(screen.getByText("Working out the impact…")).toBeInTheDocument();
    rerender(
      <ImpactPreview preview={null} isLoading={false} error="Bad payload" />
    );
    expect(screen.getByText("Bad payload")).toBeInTheDocument();
    rerender(
      <ImpactPreview
        preview={{
          ...preview,
          counts: { ...preview.counts, affected: 0 },
          examples: [],
          truncated: false,
        }}
        isLoading={false}
        error={null}
      />
    );
    expect(screen.getByTestId("impact-summary")).toHaveTextContent(
      "No stored mentions change (3 mentions checked)."
    );

    rerender(
      <ImpactPreview preview={preview} isLoading={false} error={null} />
    );
    expect(screen.getByTestId("impact-summary")).toHaveTextContent(
      "2 mentions would change: 1 newly resolved, 1 with a different ingredient, 0 with different attributes. Only the first matches were checked."
    );
    expect(
      screen.getByText(/1 verified mention would read differently/)
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 would become ambiguous and 0 unresolved.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Examples of the change" }).children
    ).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Pie" })).toHaveAttribute(
      "href",
      "/notes/n1"
    );
    expect(screen.getByText("verified, will not change")).toBeInTheDocument();
  });
});

describe("DiscoveryQueuePageContent", () => {
  it("lists discoveries with type filters and refreshes on demand", async () => {
    const onRefresh = vi.fn(async () => ({ success: true as const }));
    render(
      withNavigation(
        <DiscoveryQueuePageContent
          items={[
            discovery({
              type: "UNKNOWN_FOOD_PHRASE",
              title: "calamansi juice",
              payload: {},
            }),
          ]}
          counts={[
            { type: "UNKNOWN_FOOD_PHRASE", count: 1 },
            { type: "AMBIGUOUS_MATCH", count: 0 },
          ]}
          activeType="UNKNOWN_FOOD_PHRASE"
          nextCursor="d9"
          taughtMessage="Taught: x"
          onRefresh={onRefresh}
        />
      )
    );
    const filters = screen.getByRole("navigation", { name: "Discovery type" });
    expect(
      within(filters)
        .getAllByRole("link")
        .map((link) => link.textContent)
    ).toEqual(["All1", "Ingredients1"]);
    expect(
      within(filters).getByRole("link", { name: /Ingredients/ })
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("link", { name: /calamansi juice/ })
    ).toHaveAttribute("href", "/teach/d1");
    expect(screen.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/teach?type=UNKNOWN_FOOD_PHRASE&cursor=d9"
    );
    expect(screen.getByRole("status")).toHaveTextContent("Taught: x");
    fireEvent.click(
      screen.getByRole("button", { name: /Refresh discoveries/ })
    );
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
  });

  it("says when there is nothing to review", () => {
    render(
      withNavigation(
        <DiscoveryQueuePageContent
          items={[]}
          counts={[]}
          activeType={null}
          nextCursor={null}
        />
      )
    );
    expect(screen.getByText(/Nothing to review/)).toBeInTheDocument();
  });

  it("selects Ingredients discoveries and quick-adds them as concepts", async () => {
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));
    const onRefresh = vi.fn(async () => ({ success: true as const }));

    render(
      withNavigation(
        <DiscoveryQueuePageContent
          items={[
            discovery({
              id: "d-vinegar",
              type: "UNKNOWN_FOOD_PHRASE",
              title: "white wine vinegar",
              payload: {
                type: "UNKNOWN_FOOD_PHRASE",
                phrase: "white wine vinegar",
                headToken: "vinegar",
                suggestedHeadConceptIds: [],
              },
            }),
            discovery({
              id: "d-soy",
              type: "UNKNOWN_FOOD_PHRASE",
              title: "soy sauce",
              payload: {
                type: "UNKNOWN_FOOD_PHRASE",
                phrase: "soy sauce",
                headToken: "sauce",
                suggestedHeadConceptIds: [],
              },
            }),
            discovery({
              id: "d-mod",
              type: "UNKNOWN_MODIFIER",
              title: "finely",
              payload: {
                type: "UNKNOWN_MODIFIER",
                token: "finely",
                position: "PRE_HEAD",
                neighbors: ["chopped"],
                suggestedRoles: ["DEGREE"],
              },
            }),
          ]}
          counts={[
            { type: "UNKNOWN_FOOD_PHRASE", count: 2 },
            { type: "UNKNOWN_MODIFIER", count: 1 },
          ]}
          activeType="UNKNOWN_FOOD_PHRASE"
          nextCursor={null}
          onApplyDecision={onApplyDecision}
          onRefresh={onRefresh}
        />
      )
    );

    expect(
      screen.queryByRole("checkbox", { name: "Select finely" })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(
      screen.getByRole("checkbox", { name: "Select white wine vinegar" })
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Select soy sauce" })
    ).toBeChecked();

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Select soy sauce" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Quick add (1)" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Quick add ingredients",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add 1 ingredient" })
    );

    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CREATE_CONCEPT",
          canonicalName: "white wine vinegar",
          phrase: "white wine vinegar",
          relationships: [],
          plural: null,
        },
        "d-vinegar"
      )
    );
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added 1 ingredient"
    );
  });
});

describe("DiscoveryReviewPageContent UNKNOWN_FOOD_PHRASE", () => {
  const food = discovery({
    type: "UNKNOWN_FOOD_PHRASE",
    title: "dry mustard",
    mentionCount: 8,
    payload: {
      type: "UNKNOWN_FOOD_PHRASE",
      phrase: "dry mustard",
      headToken: "mustard",
    },
  });
  const preview: DecisionPreview = {
    revision: 2,
    counts: {
      scanned: 1,
      affected: 0,
      newlyResolved: 0,
      conceptChanged: 0,
      attributesChanged: 0,
      becameAmbiguous: 0,
      becameUnresolved: 0,
      verifiedConflicts: 0,
    },
    examples: [],
    truncated: false,
  };

  function renderCard(
    overrides: Partial<Parameters<typeof DiscoveryReviewPageContent>[0]> = {}
  ) {
    const push = vi.fn();
    const props = {
      discovery: food,
      examples: [
        {
          mentionId: "m1",
          noteId: "n1",
          noteTitle: "Rub",
          lineText: "¼ teaspoon dry mustard",
          span: { start: 11, end: 22, text: "dry mustard" },
        },
      ],
      vocabulary,
      previousId: "d0",
      nextId: "d2",
      onApplyDecision: vi.fn(async () => ({
        success: true as const,
        data: {
          summary: "Taught",
          mentionsUpdated: 1,
          needsBackgroundReinterpret: false,
          reinterpretCommand: null,
        },
      })),
      onDefer: vi.fn(async () => ({ success: true as const })),
      onPreviewDecision: vi.fn(async () => preview),
      onSearchConcepts: search,
      onLoadExamples: vi.fn(async () => []),
      ...overrides,
    };
    render(withNavigation(<DiscoveryReviewPageContent {...props} />, push));
    return { push, props };
  }

  it("preselects unknown phrase words and has no DecisionOptions radios", () => {
    renderCard();
    expect(
      screen.getByRole("heading", { name: "dry mustard", level: 1 })
    ).toHaveFocus();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: "dry" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "mustard" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const remaining = screen.getByTestId("remaining-unknowns");
    expect(remaining).toHaveTextContent(/dry/);
    expect(remaining).toHaveTextContent(/mustard/);
  });

  it("teaches mustard then dry as an attribute, closing only on the last unknown", async () => {
    const { push, props } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "dry" }));
    expect(screen.getByRole("button", { name: "dry" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByText(/Selected:/)).toHaveTextContent(/mustard/);

    fireEvent.click(screen.getByRole("button", { name: "Ingredient" }));
    fireEvent.click(screen.getByRole("button", { name: "Quick add" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(props.onApplyDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "CREATE_CONCEPT",
          canonicalName: "mustard",
          phrase: "mustard",
        }),
        null
      )
    );
    expect(props.onApplyDecision).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "APPROVE_CONCEPT" }),
      expect.anything()
    );
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByTestId("remaining-unknowns")).toHaveTextContent(/dry/);

    fireEvent.click(screen.getByRole("button", { name: "Modifies ingredient" }));
    fireEvent.click(screen.getByRole("button", { name: "Attribute" }));
    // Unknown "dry" defaults to Create new; pick an existing dimension.
    fireEvent.change(screen.getByLabelText("Dimension"), {
      target: { value: "def-color" },
    });
    fireEvent.change(screen.getByLabelText("Value label"), {
      target: { value: "Dry" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(props.onApplyDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "CLASSIFY_MODIFIER",
          token: "dry",
          role: "ATTRIBUTE",
        }),
        "d1"
      )
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        `/teach/d2?taught=${encodeURIComponent("Taught")}`
      )
    );
  });

  it("supports navigation, examples, and defer shortcuts without number keys", async () => {
    const { push, props } = renderCard({ nextId: null });
    fireEvent.keyDown(window, { key: "3" });
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.keyDown(window, { key: "k" });
    expect(push).toHaveBeenCalledWith("/teach/d0");

    fireEvent.keyDown(window, { key: "e" });
    expect(
      await screen.findByRole("dialog", { name: /Examples of/ })
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(props.onLoadExamples).toHaveBeenCalledWith(0, 20)
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );

    fireEvent.keyDown(window, { key: "d" });
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        `/teach?taught=${encodeURIComponent("Deferred “dry mustard”")}`
      )
    );
  });

  it("flags the line for grammar review without closing the discovery", async () => {
    const { push, props } = renderCard();
    fireEvent.click(
      screen.getByRole("button", { name: "Flag line for grammar review" })
    );
    await waitFor(() =>
      expect(props.onApplyDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "FLAG_GRAMMAR_REVIEW",
          phrase: "dry mustard",
        }),
        null
      )
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("teaches zest as a FOOD_PART without aliasing it onto orange zest", async () => {
    const zest = discovery({
      type: "UNKNOWN_FOOD_PHRASE",
      title: "orange zest",
      payload: {
        type: "UNKNOWN_FOOD_PHRASE",
        phrase: "orange zest",
        headToken: "zest",
      },
    });
    const { push, props } = renderCard({
      discovery: zest,
      examples: [
        {
          mentionId: "m1",
          noteId: "n1",
          noteTitle: "Cocktail",
          lineText: "Zest and juice of 1 orange",
          span: { start: 0, end: 4, text: "Zest" },
        },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: "Part / product word" }));
    expect(screen.getByLabelText("Value key")).toHaveValue("zest");
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /Also create\/link composed food for this line/,
      })
    );
    expect(screen.getByLabelText("Composed ingredient name")).toHaveValue(
      "orange zest"
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() =>
      expect(props.onApplyDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "CLASSIFY_MODIFIER",
          token: "Zest",
          role: "FOOD_PART",
          valueKey: "zest",
        }),
        null
      )
    );
    await waitFor(() =>
      expect(props.onApplyDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "CREATE_CONCEPT",
          canonicalName: "orange zest",
          phrase: "orange zest",
          relationships: [
            expect.objectContaining({
              relationshipType: "PART_OF",
              createTarget: { canonicalName: "orange" },
            }),
          ],
        }),
        "d1"
      )
    );
    await waitFor(() => expect(push).toHaveBeenCalled());
  });
});

describe("DiscoveryReviewPageContent UNKNOWN_MODIFIER", () => {
  const modifier = discovery({
    type: "UNKNOWN_MODIFIER",
    title: "sea",
    payload: {
      type: "UNKNOWN_MODIFIER",
      token: "sea",
      suggestedRoles: ["ATTRIBUTE"],
      adjacentHeads: [{ conceptId: MILK.id, name: "salt" }],
    },
  });
  const preview: DecisionPreview = {
    revision: 2,
    counts: {
      scanned: 1,
      affected: 0,
      newlyResolved: 0,
      conceptChanged: 0,
      attributesChanged: 0,
      becameAmbiguous: 0,
      becameUnresolved: 0,
      verifiedConflicts: 0,
    },
    examples: [],
    truncated: false,
  };

  it("uses the token teach UI so sea salt can be added as an ingredient", async () => {
    const push = vi.fn();
    const onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught",
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));
    render(
      withNavigation(
        <DiscoveryReviewPageContent
          discovery={modifier}
          examples={[
            {
              mentionId: "m1",
              noteId: "n1",
              noteTitle: "Rub",
              lineText: "½ teaspoon sea salt",
              span: { start: 11, end: 14, text: "sea" },
            },
          ]}
          vocabulary={vocabulary}
          previousId="d0"
          nextId="d2"
          onApplyDecision={onApplyDecision}
          onDefer={vi.fn(async () => ({ success: true as const }))}
          onPreviewDecision={vi.fn(async () => preview)}
          onSearchConcepts={search}
          onLoadExamples={vi.fn(async () => [])}
        />,
        push
      )
    );

    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: "sea" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    // Expand selection to include salt, then quick-add as one ingredient.
    fireEvent.click(screen.getByRole("button", { name: "salt" }));
    expect(screen.getByText(/Selected:/)).toHaveTextContent(/sea salt/);

    fireEvent.click(screen.getByRole("button", { name: "Ingredient" }));
    fireEvent.click(screen.getByRole("button", { name: "Quick add" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(onApplyDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "CREATE_CONCEPT",
          canonicalName: "sea salt",
          phrase: "sea salt",
        }),
        "d1"
      )
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        `/teach/d2?taught=${encodeURIComponent("Taught")}`
      )
    );
  });
});

describe("PlaygroundPageContent", () => {
  it("shows each mention and simulates a decision", async () => {
    const push = vi.fn();
    const onPreviewDecision = vi.fn(async () => ({
      revision: 3,
      counts: {
        scanned: 0,
        affected: 0,
        newlyResolved: 0,
        conceptChanged: 0,
        attributesChanged: 0,
        becameAmbiguous: 0,
        becameUnresolved: 0,
        verifiedConflicts: 0,
      },
      examples: [],
      truncated: false,
    }));
    render(
      withNavigation(
        <PlaygroundPageContent
          line="2 cups organic milk"
          mode="CONSERVATIVE"
          result={{
            line: "2 cups organic milk",
            revision: 3,
            mode: "CONSERVATIVE",
            syntax: "[2 cup] organic {milk:FOOD}",
            alternativeCount: 1,
            mentions: [
              {
                segmentIndex: 0,
                partIndex: 1,
                span: { start: 0, end: 19, text: "2 cups organic milk" },
                status: "NEEDS_REVIEW",
                quantity: "2 cup",
                tokens: [],
                candidates: [
                  {
                    conceptId: MILK.id,
                    conceptName: "milk",
                    score: 0.42,
                    reasons: ["head:milk(1 token)"],
                    attributes: ["color:green"],
                    preparations: [],
                    modifiers: [],
                  },
                ],
                unresolved: [{ start: 7, end: 14, text: "organic" }],
                summary: {
                  ...view("NEEDS_REVIEW", "milk"),
                  preparations: ["chop (fine)"],
                },
              },
            ],
          }}
          onPreviewDecision={onPreviewDecision}
        />,
        push
      )
    );
    expect(screen.getByLabelText("Syntax summary")).toHaveTextContent(
      "[2 cup] organic {milk:FOOD}"
    );
    expect(screen.getByText("Segment 1, part 2")).toBeInTheDocument();
    expect(screen.getByText("head:milk(1 token)")).toBeInTheDocument();
    expect(
      screen.getByText("Lexicon revision 3 · 1 other segmentations considered")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Exploratory/ }));
    fireEvent.click(screen.getByRole("button", { name: "Read line" }));
    expect(push).toHaveBeenCalledWith(
      "/teach/playground?line=2+cups+organic+milk&mode=EXPLORATORY"
    );

    const payload = screen.getByLabelText(/Decision \(JSON/);
    fireEvent.change(payload, { target: { value: "{ not json" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview impact" }));
    expect(
      await screen.findByText("The decision must be valid JSON")
    ).toBeInTheDocument();
    fireEvent.change(payload, {
      target: { value: '{ "type": "IGNORE_TOKEN", "token": "organic" }' },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview impact" }));
    await waitFor(() =>
      expect(onPreviewDecision).toHaveBeenCalledWith({
        type: "IGNORE_TOKEN",
        token: "organic",
      })
    );
  });
});

describe("defaultTeachPhrase", () => {
  const base: NoteMention = {
    id: "00000000-0000-4000-8000-0000000000c1",
    segmentIndex: 0,
    rawText: "½ cup American beautyberry jelly (may substitute currant jelly)",
    status: "NEEDS_REVIEW",
    concept: {
      id: "00000000-0000-4000-8000-0000000000aa",
      canonicalName: "beautyberry jelly",
      status: "VERIFIED",
    },
    quantity: "1/2 cup",
    verified: false,
    summary: view("NEEDS_REVIEW", "beautyberry jelly"),
    tokens: [
      {
        span: { start: 16, end: 32, text: "beautyberry jelly" },
        kind: "LEXEME",
        roles: ["FOOD"],
        zone: "PHRASE",
      },
      {
        span: {
          start: 34,
          end: 62,
          text: "may substitute currant jelly",
        },
        kind: "UNKNOWN",
        roles: [],
        zone: "TRAILING",
      },
    ],
    candidates: [],
    unresolved: [
      {
        start: 34,
        end: 62,
        text: "may substitute currant jelly",
      },
    ],
  };

  it("auto-selects only unresolved/unknown text", () => {
    expect(defaultTeachPhrase(base)).toBe("may substitute currant jelly");
  });

  it("does not fall back to the resolved ingredient or full line", () => {
    expect(
      defaultTeachPhrase({
        ...base,
        unresolved: [],
        tokens: base.tokens.filter((token) => token.kind !== "UNKNOWN"),
      })
    ).toBe("");
  });
});

describe("MentionPanel", () => {
  const mention: NoteMention = {
    id: "00000000-0000-4000-8000-0000000000c1",
    segmentIndex: 0,
    rawText: "1 cup raw milk",
    status: "NEEDS_REVIEW",
    concept: null,
    quantity: "1 cup",
    verified: false,
    summary: view("NEEDS_REVIEW", "milk"),
    tokens: [],
    candidates: [],
    unresolved: [{ start: 6, end: 9, text: "raw" }],
  };

  it("opens the word annotator when teaching an unresolved mention", async () => {
    const onCorrectMention = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: 'Created "raw"',
        mentionsUpdated: 1,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));
    render(
      <AppNavigationProvider>
        <MentionPanel
          lineText="1 cup raw milk"
          mentions={[mention]}
          onCorrectMention={onCorrectMention}
          onSearchConcepts={search}
          vocabulary={vocabulary}
        />
      </AppNavigationProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Show details/i }));
    fireEvent.click(screen.getByRole("button", { name: "Teach this line" }));

    expect(screen.getAllByText("Not understood").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Select the words that belong together/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText((_, element) =>
        Boolean(
          element?.tagName === "P" &&
            element.textContent?.includes("Selected:") &&
            element.textContent.includes("raw")
        )
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ingredient" }));
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    fireEvent.click(screen.getByRole("button", { name: "Save label" }));

    await waitFor(() =>
      expect(onCorrectMention).toHaveBeenCalledWith(
        {
          type: "CREATE_CONCEPT",
          canonicalName: "raw",
          phrase: "raw",
          mentionId: mention.id,
          relationships: [],
        },
        null
      )
    );
  });

  it("renders nothing without mentions", () => {
    const { container } = render(<MentionPanel lineText="x" mentions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
