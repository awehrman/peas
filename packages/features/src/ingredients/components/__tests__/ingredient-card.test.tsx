import type { ReactNode } from "react";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../../app-navigation";
import type { IngredientDetail, IngredientOption } from "../../types";
import {
  type CheckIngredientName,
  IngredientCard,
  IngredientCardPreview,
  type SaveIngredient,
} from "../ingredient-card";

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

const TOMATO = { id: "00000000-0000-4000-8000-000000000001", name: "tomato" };
const CANNED = {
  id: "00000000-0000-4000-8000-000000000002",
  name: "canned tomatoes",
};
const PASTE = {
  id: "00000000-0000-4000-8000-000000000003",
  name: "tomato paste",
};
const CHERRY = {
  id: "00000000-0000-4000-8000-000000000004",
  name: "cherry tomato",
};

const canned: IngredientDetail = {
  id: CANNED.id,
  name: "canned tomatoes",
  plural: null,
  isReviewed: false,
  reviewedAt: null,
  isComposedIngredient: true,
  propertyStates: [
    {
      property: "VEGETABLE",
      explicit: null,
      inherited: "TRUE",
      inheritedFrom: TOMATO,
    },
  ],
  dietaryTags: ["VEGAN", "VEGETARIAN", "GLUTEN_FREE"],
  aliases: [],
  substitutions: [],
  relationships: [{ relationshipType: "PROCESSED_FROM", ingredient: TOMATO }],
  variants: [],
  categories: ["pantry"],
  tags: ["staple"],
  referenceCount: 2,
  canDelete: false,
  references: [
    {
      id: "r1",
      reference: "1 can tomatoes",
      noteId: "note1",
      noteTitle: "Sauce",
      recipeId: "rec1",
      recipeTitle: "Sauce",
    },
  ],
  definedIn: [],
  composedRecipe: null,
};

const tomato: IngredientDetail = {
  ...canned,
  id: TOMATO.id,
  name: "tomato",
  plural: "tomatoes",
  isReviewed: true,
  isComposedIngredient: false,
  propertyStates: [
    {
      property: "VEGETABLE",
      explicit: "TRUE",
      inherited: null,
      inheritedFrom: null,
    },
  ],
  relationships: [],
  categories: [],
  tags: [],
  referenceCount: 0,
  canDelete: false,
  references: [],
  variants: [
    { relationshipType: "IS_A", ingredient: CHERRY },
    { relationshipType: "PROCESSED_FROM", ingredient: CANNED },
    { relationshipType: "PROCESSED_FROM", ingredient: PASTE },
  ],
};

function renderCard(
  ingredient: IngredientDetail,
  {
    isReviewQueue = true,
    onSave = vi.fn<SaveIngredient>(async () => ({
      success: true,
      data: { nextId: null },
    })),
    onCheckName,
    onCreateOption,
    search = [],
  }: {
    isReviewQueue?: boolean;
    onSave?: SaveIngredient;
    onCheckName?: CheckIngredientName;
    onCreateOption?: (name: string) => Promise<IngredientOption>;
    search?: IngredientOption[];
  } = {}
) {
  render(
    withNavigation(
      <IngredientCard
        ingredient={ingredient}
        categoryOptions={["pantry", "produce"]}
        isReviewQueue={isReviewQueue}
        onSave={onSave}
        onCheckName={onCheckName}
        onCreateOption={onCreateOption}
        onSearch={vi.fn(async () => search)}
      />
    )
  );
  return { onSave };
}

/** The automatic tags shown in the Tags field while editing. */
function autoTags(): string[] {
  const list = screen.queryByRole("list", { name: "Tags added automatically" });
  return list
    ? within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent ?? "")
    : [];
}

describe("IngredientCard view mode", () => {
  it("shows only what is filled in, with no plus buttons, and switches to editing", () => {
    renderCard(canned, { isReviewQueue: false });
    expect(
      screen.getByRole("heading", { name: "canned tomatoes", level: 2 })
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Add / })).toBeNull();
    expect(screen.queryByText("Substitutes")).toBeNull();
    expect(screen.queryByText("Alternate names")).toBeNull();

    expect(
      within(screen.getByRole("list", { name: "Base ingredients" })).getByRole(
        "listitem"
      )
    ).toHaveTextContent("canned tomatoes is processed from tomato");
    expect(screen.getByRole("list", { name: "Core type" })).toHaveTextContent(
      "Vegetable (from tomato)"
    );
    expect(screen.queryByRole("list", { name: "Allergens" })).toBeNull();
    expect(
      within(screen.getByRole("list", { name: "Tags" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual(["vegan", "vegetarian", "gluten-free", "staple"]);
    expect(screen.getByRole("list", { name: "Categories" })).toHaveTextContent(
      "pantry"
    );
    expect(screen.getByText("Composed ingredient")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Defined in" })).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Edit canned tomatoes" })
    );
    expect(screen.getByLabelText("Name", { exact: true })).toHaveValue(
      "canned tomatoes"
    );
  });

  it("lists Defined in note and composed recipe links", () => {
    renderCard(
      {
        ...canned,
        definedIn: [
          {
            id: "nc1",
            noteId: "note2",
            noteTitle: "Cumberland notes",
            recipeId: null,
            recipeTitle: null,
            blockIndex: 1,
          },
        ],
        composedRecipe: {
          id: "rec1",
          title: "Ham",
          noteId: "note1",
        },
      },
      { isReviewQueue: false }
    );
    const section = screen.getByRole("heading", {
      name: "Defined in",
      level: 3,
    }).parentElement;
    expect(section).toBeTruthy();
    expect(within(section!).getByRole("link", { name: "Ham" })).toHaveAttribute(
      "href",
      "/recipes/rec1"
    );
    expect(
      within(section!).getByRole("link", { name: "Cumberland notes" })
    ).toHaveAttribute("href", "/notes/note2");
    expect(section).toHaveTextContent("(recipe)");
    expect(section).toHaveTextContent("(group 2)");
  });

  it("throws away changes on cancel, and returns to the view after saving", async () => {
    const { onSave } = renderCard(tomato, { isReviewQueue: false });
    fireEvent.click(screen.getByRole("button", { name: "Edit tomato" }));
    fireEvent.change(screen.getByLabelText("Name", { exact: true }), {
      target: { value: "roma tomato" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "tomato, tomatoes"
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit tomato" }));
    expect(screen.getByLabelText("Name", { exact: true })).toHaveValue(
      "tomato"
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
    expect(
      screen.getByRole("button", { name: "Edit tomato" })
    ).toBeInTheDocument();
  });

  it("opens in edit mode in the review queue, where cancel resets the form", () => {
    renderCard(canned);
    const nameField = screen.getByLabelText("Name", { exact: true });
    fireEvent.change(nameField, { target: { value: "tinned tomatoes" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Name", { exact: true })).toHaveValue(
      "canned tomatoes"
    );
  });

  it("approves the ingredient when saving from the review queue", async () => {
    const { onSave } = renderCard({ ...canned, isReviewed: false });
    expect(
      screen.getByText("Needs review (saving approves it)")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(vi.mocked(onSave).mock.calls[0]![0]).toMatchObject({
      markReviewed: true,
    });
    expect(await screen.findByText("Approved")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Saved · Approved");
  });

  it("offers Remove only when the ingredient has no references or variants", async () => {
    const onDelete = vi.fn(async () => ({ success: true as const }));
    const onDeleted = vi.fn();
    render(
      withNavigation(
        <IngredientCard
          ingredient={{
            ...tomato,
            referenceCount: 0,
            canDelete: true,
            variants: [],
            references: [],
          }}
          categoryOptions={[]}
          isReviewQueue={false}
          onSave={vi.fn(async () => ({
            success: true,
            data: { nextId: null },
          }))}
          onSearch={vi.fn(async () => [])}
          onDelete={onDelete}
          onDeleted={onDeleted}
        />
      )
    );
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();

    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(tomato.id));
    expect(onDeleted).toHaveBeenCalled();

    cleanup();
    render(
      withNavigation(
        <IngredientCard
          ingredient={canned}
          categoryOptions={[]}
          isReviewQueue={false}
          onSave={vi.fn(async () => ({
            success: true,
            data: { nextId: null },
          }))}
          onSearch={vi.fn(async () => [])}
          onDelete={onDelete}
        />
      )
    );
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("merges the open ingredient into a picked survivor", async () => {
    const onMerge = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Taught: merged unsalted butter into butter",
        mentionsUpdated: 2,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
        decisionId: "d1",
      },
    }));
    const onMerged = vi.fn();
    const onSearch = vi.fn(async () => [
      { id: "00000000-0000-4000-8000-000000000099", name: "butter" },
    ]);

    render(
      withNavigation(
        <IngredientCard
          ingredient={{
            ...tomato,
            id: "00000000-0000-4000-8000-000000000098",
            name: "unsalted butter",
            plural: null,
            canDelete: false,
            variants: [],
          }}
          categoryOptions={[]}
          isReviewQueue={false}
          onSave={vi.fn(async () => ({
            success: true,
            data: { nextId: null },
          }))}
          onSearch={onSearch}
          onMerge={onMerge}
          onMerged={onMerged}
        />
      )
    );

    fireEvent.click(screen.getByRole("button", { name: "Merge into…" }));
    expect(
      screen.getByRole("heading", {
        name: "Merge “unsalted butter” into…",
      })
    ).toBeInTheDocument();

    const search = screen.getByRole("combobox", {
      name: "Keep this ingredient",
    });
    fireEvent.change(search, { target: { value: "butter" } });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "butter" })).toBeInTheDocument()
    );
    fireEvent.mouseDown(screen.getByRole("option", { name: "butter" }));
    await waitFor(() =>
      expect(
        screen.getByRole("list", { name: /selected keep this ingredient/i })
      ).toHaveTextContent("butter")
    );

    fireEvent.click(screen.getByRole("button", { name: /^Merge$/ }));
    await waitFor(() => expect(onMerge).toHaveBeenCalledTimes(1));
    expect(onMerge).toHaveBeenCalledWith(
      {
        type: "MERGE_CONCEPTS",
        survivorId: "00000000-0000-4000-8000-000000000099",
        mergedId: "00000000-0000-4000-8000-000000000098",
      },
      null
    );
    expect(onMerged).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000099"
    );
  });

  it("links the preview pencil to the Ingredients page", () => {
    render(
      withNavigation(<IngredientCardPreview ingredient={tomato} />)
    );
    expect(
      screen.getByRole("link", { name: "Edit tomato on Ingredients" })
    ).toHaveAttribute("href", `/ingredients?id=${tomato.id}`);
    expect(
      screen.queryByRole("button", { name: "Edit tomato" })
    ).not.toBeInTheDocument();
  });

  it("links note references in italics and recipe references normally", () => {
    render(
      withNavigation(
        <IngredientCard
          ingredient={{
            ...canned,
            referenceCount: 2,
            references: [
              {
                id: "r-note",
                reference: "1 can tomatoes",
                noteId: "note-open",
                noteTitle: "Pantry tomatoes",
                recipeId: null,
                recipeTitle: null,
              },
              {
                id: "r-recipe",
                reference: "2 cans tomatoes",
                noteId: "note-promoted",
                noteTitle: "Sauce",
                recipeId: "rec1",
                recipeTitle: "Sauce",
              },
            ],
          }}
          categoryOptions={[]}
          isReviewQueue={false}
          onSave={vi.fn(async () => ({
            success: true,
            data: { nextId: null },
          }))}
          onSearch={vi.fn(async () => [])}
        />
      )
    );
    const noteLink = screen.getByRole("link", { name: "Pantry tomatoes" });
    expect(noteLink).toHaveAttribute("href", "/notes/note-open");
    expect(noteLink).toHaveClass("italic");
    const recipeLink = screen.getByRole("link", { name: "Sauce" });
    expect(recipeLink).toHaveAttribute("href", "/recipes/rec1");
    expect(recipeLink).not.toHaveClass("italic");
  });
});

describe("IngredientCard edit mode", () => {
  it("groups a base food's variants and keeps list fields behind plus buttons", async () => {
    renderCard(tomato);
    const processed = screen.getByRole("list", {
      name: "Processed from tomato",
    });
    expect(
      within(processed)
        .getAllByRole("link")
        .map((link) => link.textContent)
    ).toEqual(["canned tomatoes", "tomato paste"]);
    expect(
      screen.queryByRole("textbox", { name: "Alternate names" })
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Add an alternate name" })
    );
    const aliases = screen.getByRole("textbox", { name: "Alternate names" });
    expect(aliases).toHaveFocus();
    fireEvent.blur(aliases);
    await waitFor(() =>
      expect(
        screen.queryByRole("textbox", { name: "Alternate names" })
      ).toBeNull()
    );
    expect(
      screen.getByRole("button", { name: "Add a substitute" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add a category" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add a tag" })
    ).toBeInTheDocument();
  });

  it("refuses an alternate name that another ingredient or this one already uses", async () => {
    const onCheckName = vi.fn<CheckIngredientName>(async (name) =>
      name === "passata" ? { id: PASTE.id, name: "tomato paste" } : null
    );
    renderCard(tomato, { onCheckName });
    fireEvent.click(
      screen.getByRole("button", { name: "Add an alternate name" })
    );
    const aliases = screen.getByRole("textbox", { name: "Alternate names" });

    fireEvent.change(aliases, { target: { value: "passata" } });
    fireEvent.keyDown(aliases, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "“passata” is already a name of tomato paste"
    );
    expect(onCheckName).toHaveBeenCalledWith("passata", TOMATO.id);
    expect(aliases).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(aliases, { target: { value: "Tomatoes" } });
    fireEvent.keyDown(aliases, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "already this ingredient's name"
    );

    fireEvent.change(aliases, { target: { value: "love apple" } });
    fireEvent.keyDown(aliases, { key: "Enter" });
    await waitFor(() =>
      expect(
        screen.getByRole("list", { name: "Alternate names" })
      ).toHaveTextContent("love apple")
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("adds a base ingredient only with a relationship and an existing ingredient, and removes it", async () => {
    const { onSave } = renderCard(
      { ...canned, relationships: [] },
      { search: [TOMATO, CHERRY] }
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Add a base ingredient" })
    );
    const adder = screen.getByRole("group", { name: "New base ingredient" });
    expect(within(adder).getByLabelText("Relationship")).toHaveFocus();

    fireEvent.click(
      within(adder).getByRole("button", { name: "Add base ingredient" })
    );
    expect(within(adder).getByRole("alert")).toHaveTextContent(
      "Choose how canned tomatoes relates"
    );
    fireEvent.change(within(adder).getByLabelText("Relationship"), {
      target: { value: "PROCESSED_FROM" },
    });
    fireEvent.click(
      within(adder).getByRole("button", { name: "Add base ingredient" })
    );
    expect(within(adder).getByRole("alert")).toHaveTextContent(
      "Choose an existing ingredient"
    );

    fireEvent.change(
      within(adder).getByRole("combobox", { name: "Base ingredient" }),
      {
        target: { value: "tom" },
      }
    );
    fireEvent.mouseDown(
      await within(adder).findByRole("option", { name: "tomato" })
    );
    fireEvent.click(
      within(adder).getByRole("button", { name: "Add base ingredient" })
    );

    expect(
      screen.queryByRole("group", { name: "New base ingredient" })
    ).toBeNull();
    expect(
      screen.getByLabelText("How canned tomatoes relates to tomato")
    ).toHaveValue("PROCESSED_FROM");

    fireEvent.click(
      screen.getByRole("button", { name: "Add a base ingredient" })
    );
    fireEvent.click(
      within(
        screen.getByRole("group", { name: "New base ingredient" })
      ).getByRole("button", {
        name: "Cancel",
      })
    );
    expect(
      screen.queryByRole("group", { name: "New base ingredient" })
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(vi.mocked(onSave).mock.calls[0]![0]).toMatchObject({
      relationships: [
        { ingredientId: TOMATO.id, relationshipType: "PROCESSED_FROM" },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: "Remove tomato" }));
    expect(
      screen.queryByLabelText("How canned tomatoes relates to tomato")
    ).toBeNull();
  });

  it("can create a new proposed base ingredient from the picker", async () => {
    const created = {
      id: "00000000-0000-4000-8000-0000000000aa",
      name: "venison",
    };
    const onCreateOption = vi.fn(async () => created);
    const { onSave } = renderCard(
      { ...canned, name: "venison backstrap", relationships: [] },
      { search: [], onCreateOption }
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Add a base ingredient" })
    );
    const adder = screen.getByRole("group", { name: "New base ingredient" });
    fireEvent.change(within(adder).getByLabelText("Relationship"), {
      target: { value: "PART_OF" },
    });
    fireEvent.change(
      within(adder).getByRole("combobox", { name: "Base ingredient" }),
      { target: { value: "venison" } }
    );
    fireEvent.mouseDown(
      await within(adder).findByRole("option", {
        name: /Add “venison” as a new ingredient/,
      })
    );
    await waitFor(() => expect(onCreateOption).toHaveBeenCalledWith("venison"));
    fireEvent.click(
      within(adder).getByRole("button", { name: "Add base ingredient" })
    );

    expect(
      screen.getByLabelText("How venison backstrap relates to venison")
    ).toHaveValue("PART_OF");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(vi.mocked(onSave).mock.calls[0]![0]).toMatchObject({
      relationships: [
        { ingredientId: created.id, relationshipType: "PART_OF" },
      ],
    });
  });

  it("offers the five closest existing ingredients as substitutes, and removes them", async () => {
    const matches = Array.from({ length: 7 }, (_, index) => ({
      id: `00000000-0000-4000-8000-00000000010${index}`,
      name: `tomato ${index + 1}`,
    }));
    renderCard(canned, { search: matches });
    fireEvent.click(screen.getByRole("button", { name: "Add a substitute" }));
    fireEvent.change(
      screen.getByRole("combobox", { name: "Add a substitute" }),
      {
        target: { value: "tom" },
      }
    );
    const listbox = await screen.findByRole("listbox", {
      name: "Add a substitute suggestions",
    });
    await waitFor(() =>
      expect(within(listbox).getAllByRole("option")).toHaveLength(5)
    );
    expect(
      within(listbox).queryByRole("option", { name: /as a new ingredient/ })
    ).toBeNull();

    fireEvent.mouseDown(
      within(listbox).getByRole("option", { name: "tomato 2" })
    );
    expect(screen.getByRole("list", { name: "Substitutes" })).toHaveTextContent(
      "tomato 2"
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove tomato 2" }));
    expect(screen.queryByRole("list", { name: "Substitutes" })).toBeNull();
  });

  it("adds and removes categories and tags", async () => {
    const { onSave } = renderCard(canned);
    fireEvent.click(screen.getByRole("button", { name: "Add a category" }));
    const categories = screen.getByRole("combobox", { name: "Categories" });
    expect(categories).toHaveAttribute("placeholder", "add category");
    fireEvent.change(categories, { target: { value: "produce" } });
    fireEvent.keyDown(categories, { key: "Enter" });
    await waitFor(() =>
      expect(
        screen.getByRole("list", { name: "Categories" })
      ).toHaveTextContent("produce")
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove pantry" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove staple" }));

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(vi.mocked(onSave).mock.calls[0]![0]).toMatchObject({
      categories: ["produce"],
      tags: [],
    });
  });

  it('shows inherited properties, and saves a "does not contain" override', async () => {
    const { onSave } = renderCard({ ...canned, relationships: [] });
    const vegetable = screen.getByRole("checkbox", { name: "Vegetable" });
    expect(vegetable).toBeChecked();
    expect(vegetable).toHaveAccessibleDescription("(from tomato)");
    expect(autoTags()).toEqual(["vegan", "vegetarian", "gluten-free"]);

    fireEvent.click(vegetable);
    expect(vegetable).not.toBeChecked();
    expect(vegetable).toHaveAccessibleDescription("(not, unlike tomato)");
    expect(autoTags()).toEqual([]);

    fireEvent.click(screen.getByRole("checkbox", { name: "Dairy" }));
    expect(autoTags()).toEqual(["vegetarian", "gluten-free"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Gluten" }));
    expect(autoTags()).toEqual(["vegetarian"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Gluten" }));

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(vi.mocked(onSave).mock.calls[0]![0]).toMatchObject({
      properties: ["DAIRY"],
      excludedProperties: ["VEGETABLE"],
    });
  });

  it("marks a food made or processed from another as composed, and reports save errors", async () => {
    const onSave = vi.fn<SaveIngredient>(async () => ({
      success: false,
      message: "That name is already used",
    }));
    renderCard({ ...canned, isComposedIngredient: false }, { onSave });
    const composed = screen.getByRole("checkbox", {
      name: /Composed ingredient/,
    });
    expect(composed).toBeChecked();
    expect(composed).toBeDisabled();
    expect(composed).toHaveAccessibleDescription("(is processed from tomato)");

    const relation = screen.getByLabelText(
      "How canned tomatoes relates to tomato"
    );
    fireEvent.change(relation, { target: { value: "IS_A" } });
    expect(composed).not.toBeChecked();
    expect(composed).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Save and next" }));
    expect(
      await screen.findByText("That name is already used")
    ).toBeInTheDocument();
    expect(onSave.mock.calls[0]![0]).toMatchObject({
      isComposedIngredient: false,
      advanceToNext: true,
    });
    cleanup();
  });
});
