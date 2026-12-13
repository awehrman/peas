import type { ReactNode } from "react";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../app-navigation";
import type { DecisionPreview, TeachVocabulary } from "../../teach/types";
import {
  type LexiconEditing,
  editEntryPayload,
  newEntryPayload,
} from "../entry-editor";
import { LexiconPageContent, type LexiconPageData } from "../lexicon-list";

const THIGH_ID = "00000000-0000-4000-8000-000000000010";
const GREEN = "00000000-0000-4000-8000-0000000000a1";
const UNRIPE = "00000000-0000-4000-8000-0000000000a2";
const CHOP = "00000000-0000-4000-8000-0000000000b1";

const COLOR_DEF = "00000000-0000-4000-8000-0000000000d1";
const RIPENESS_DEF = "00000000-0000-4000-8000-0000000000d2";

const vocabulary: TeachVocabulary = {
  definitions: [
    { id: COLOR_DEF, key: "color", name: "Color" },
    { id: RIPENESS_DEF, key: "ripeness", name: "Ripeness" },
  ],
  attributeValues: [
    {
      id: GREEN,
      key: "green",
      label: "Green",
      definitionId: COLOR_DEF,
      definitionKey: "color",
      definitionName: "Color",
    },
    {
      id: UNRIPE,
      key: "unripe",
      label: "Unripe",
      definitionId: RIPENESS_DEF,
      definitionKey: "ripeness",
      definitionName: "Ripeness",
    },
  ],
  preparations: [{ id: CHOP, key: "chop", label: "chop" }],
  degreeKeys: ["fine", "rough"],
  measurementModifierKeys: ["heaping"],
  instructionKeys: ["divided"],
};

const page: LexiconPageData = {
  items: [
    {
      id: "00000000-0000-4000-8000-000000000001",
      text: "chicken thighs",
      role: "FOOD",
      kind: "PLURAL",
      status: "ACTIVE",
      targetLabel: "chicken thigh",
      conceptId: THIGH_ID,
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      text: "green",
      role: "ATTRIBUTE",
      kind: null,
      status: "ACTIVE",
      targetLabel: "color: green",
      conceptId: null,
      attributeValueId: GREEN,
    },
    {
      id: "00000000-0000-4000-8000-000000000003",
      text: "finely",
      role: "DEGREE",
      kind: null,
      status: "DEPRECATED",
      targetLabel: "fine",
      conceptId: null,
      valueKey: "fine",
    },
  ],
  total: 3,
  page: 1,
  pageSize: 50,
};

function preview(affected: number): DecisionPreview {
  return {
    revision: 3,
    counts: {
      scanned: 4,
      affected,
      newlyResolved: 0,
      conceptChanged: 0,
      attributesChanged: affected,
      becameAmbiguous: 0,
      becameUnresolved: 0,
      verifiedConflicts: 0,
    },
    examples: [],
    truncated: false,
  };
}

function editing(affected = 0) {
  return {
    vocabulary,
    onApplyDecision: vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Updated “green”",
        mentionsUpdated: affected,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    })),
    onPreview: vi.fn(async () => preview(affected)),
    onSearchConcepts: vi.fn(async () => []),
  } satisfies LexiconEditing;
}

function renderPage(actions: LexiconEditing, includeRetired = false) {
  return render(
    (
      <AppNavigationProvider push={vi.fn()}>
        <LexiconPageContent
          data={page}
          role={null}
          includeRetired={includeRetired}
          editing={actions}
        />
      </AppNavigationProvider>
    ) as ReactNode
  );
}

afterEach(cleanup);

describe("entry decisions", () => {
  it("builds EDIT_ENTRY with only the role's target, and adds foods and modifiers with the matching decision", () => {
    const draft = {
      text: " finely ",
      role: "DEGREE" as const,
      target: "fine",
      targetLabel: "",
      kind: "ALIAS" as const,
      status: "DEPRECATED" as const,
    };
    expect(editEntryPayload("e1", draft)).toEqual({
      type: "EDIT_ENTRY",
      entryId: "e1",
      text: "finely",
      role: "DEGREE",
      status: "DEPRECATED",
      valueKey: "fine",
    });
    expect(
      newEntryPayload({
        ...draft,
        role: "FOOD",
        target: THIGH_ID,
        kind: "REGIONAL",
      })
    ).toEqual({
      type: "MAP_TO_CONCEPT",
      phrase: "finely",
      conceptId: THIGH_ID,
      kind: "REGIONAL",
    });
    expect(
      newEntryPayload({ ...draft, role: "PREPARATION", target: CHOP })
    ).toEqual({
      type: "CLASSIFY_MODIFIER",
      token: "finely",
      role: "PREPARATION",
      preparationId: CHOP,
    });
    expect(
      newEntryPayload({
        text: "cooked",
        role: "ATTRIBUTE",
        target: "",
        targetLabel: "",
        kind: "ALIAS",
        status: "ACTIVE",
        attributeMode: "new_dimension",
        newDefinitionKey: "heat_treatment",
        newDefinitionName: "Heat treatment",
        newValueKey: "cooked",
        newValueLabel: "Cooked",
      })
    ).toEqual({
      type: "CLASSIFY_MODIFIER",
      token: "cooked",
      role: "ATTRIBUTE",
      newAttribute: {
        newDefinition: { key: "heat_treatment", name: "Heat treatment" },
        key: "cooked",
        label: "Cooked",
      },
    });
  });
});

describe("LexiconPageContent editing", () => {
  it("stays read-only without editing actions", () => {
    render(
      <AppNavigationProvider push={vi.fn()}>
        <LexiconPageContent data={page} role={null} />
      </AppNavigationProvider>
    );
    expect(
      screen.queryByRole("button", { name: /^Edit / })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add entry" })
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show retired" })).toHaveAttribute(
      "href",
      "/teach/lexicon?retired=1"
    );
  });

  it("repoints an entry from its row and saves straight away when no mention changes", async () => {
    const actions = editing();
    renderPage(actions);
    fireEvent.click(
      screen.getByRole("button", { name: "Edit green (attribute)" })
    );
    const form = screen.getByRole("form", { name: "Edit “green”" });
    fireEvent.change(within(form).getByRole("combobox", { name: "Meaning" }), {
      target: { value: UNRIPE },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    const payload = {
      type: "EDIT_ENTRY",
      entryId: page.items[1]!.id,
      text: "green",
      role: "ATTRIBUTE",
      status: "ACTIVE",
      attributeValueId: UNRIPE,
    };
    await waitFor(() =>
      expect(actions.onApplyDecision).toHaveBeenCalledWith(payload, null)
    );
    expect(actions.onPreview).toHaveBeenCalledWith(payload);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Updated “green”"
    );
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it("asks before retiring a modifier that changes stored mentions, and leaves ingredient names read-only", async () => {
    const actions = editing(3);
    renderPage(actions, true);
    expect(screen.getByText("retired")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hide retired" })).toHaveAttribute(
      "href",
      "/teach/lexicon"
    );
    expect(
      screen.queryByRole("button", {
        name: "Edit chicken thighs (ingredient name)",
      })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete chicken thighs" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Edit on Ingredients" })
    ).toHaveAttribute("href", `/ingredients?id=${THIGH_ID}`);

    fireEvent.click(
      screen.getByRole("button", { name: "Edit green (attribute)" })
    );
    const form = screen.getByRole("form", { name: "Edit “green”" });
    fireEvent.change(within(form).getByRole("combobox", { name: "Status" }), {
      target: { value: "DEPRECATED" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog", {
      name: "This changes how 3 mentions read",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save and update lines" })
    );
    await waitFor(() =>
      expect(actions.onApplyDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "EDIT_ENTRY",
          status: "DEPRECATED",
          attributeValueId: GREEN,
        }),
        null
      )
    );
  });

  it("deletes an entry with RETIRE_ENTRY after impact confirmation", async () => {
    const actions = editing(2);
    actions.onApplyDecision = vi.fn(async () => ({
      success: true as const,
      data: {
        summary: "Deleted “green”",
        mentionsUpdated: 2,
        needsBackgroundReinterpret: false,
        reinterpretCommand: null,
      },
    }));
    renderPage(actions);
    fireEvent.click(screen.getByRole("button", { name: "Delete green" }));
    const dialog = await screen.findByRole("dialog", {
      name: "This changes how 2 mentions read",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save and update lines" })
    );
    await waitFor(() =>
      expect(actions.onApplyDecision).toHaveBeenCalledWith(
        {
          type: "RETIRE_ENTRY",
          entryId: page.items[1]!.id,
        },
        null
      )
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Deleted “green”"
    );
  });

  it("marks active rows that share the same text on the page", () => {
    const actions = editing();
    render(
      (
        <AppNavigationProvider push={vi.fn()}>
          <LexiconPageContent
            data={{
              ...page,
              items: [
                page.items[1]!,
                {
                  id: "00000000-0000-4000-8000-000000000099",
                  text: "green",
                  role: "COMMENT",
                  kind: null,
                  status: "ACTIVE",
                  targetLabel: "comment",
                  conceptId: null,
                  valueKey: "comment",
                },
              ],
              total: 2,
            }}
            role={null}
            editing={actions}
          />
        </AppNavigationProvider>
      ) as ReactNode
    );
    expect(screen.getAllByText("same text")).toHaveLength(2);
  });

  it("adds a new modifier entry without offering ingredient names, and cancels without saving", async () => {
    const actions = editing();
    renderPage(actions);
    fireEvent.click(screen.getByRole("button", { name: "Add entry" }));
    let form = screen.getByRole("form", { name: "New lexicon entry" });
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(actions.onApplyDecision).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Add entry" }));
    form = screen.getByRole("form", { name: "New lexicon entry" });
    expect(
      within(form).queryByRole("combobox", { name: "Status" })
    ).not.toBeInTheDocument();
    expect(
      within(form)
        .getByRole("combobox", { name: "Role" })
        .querySelector('option[value="FOOD"]')
    ).toBeNull();
    fireEvent.change(within(form).getByRole("textbox", { name: "Text" }), {
      target: { value: "roughly" },
    });
    fireEvent.change(within(form).getByRole("combobox", { name: "Role" }), {
      target: { value: "DEGREE" },
    });
    fireEvent.change(within(form).getByRole("combobox", { name: "Meaning" }), {
      target: { value: "rough" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add entry" }));
    await waitFor(() =>
      expect(actions.onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CLASSIFY_MODIFIER",
          token: "roughly",
          role: "DEGREE",
          valueKey: "rough",
        },
        null
      )
    );
  });

  it("adds an attribute by creating a new dimension and value", async () => {
    const actions = editing();
    renderPage(actions);
    fireEvent.click(screen.getByRole("button", { name: "Add entry" }));
    const form = screen.getByRole("form", { name: "New lexicon entry" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Text" }), {
      target: { value: "cooked" },
    });
    fireEvent.change(
      within(form).getByRole("combobox", { name: "Attribute meaning" }),
      { target: { value: "new_dimension" } }
    );
    fireEvent.change(within(form).getByLabelText("Dimension name"), {
      target: { value: "Heat treatment" },
    });
    fireEvent.change(within(form).getByLabelText("Dimension key"), {
      target: { value: "heat_treatment" },
    });
    fireEvent.change(within(form).getByLabelText("Value label"), {
      target: { value: "Cooked" },
    });
    fireEvent.change(within(form).getByLabelText("Value key"), {
      target: { value: "cooked" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add entry" }));
    await waitFor(() =>
      expect(actions.onApplyDecision).toHaveBeenCalledWith(
        {
          type: "CLASSIFY_MODIFIER",
          token: "cooked",
          role: "ATTRIBUTE",
          newAttribute: {
            newDefinition: { key: "heat_treatment", name: "Heat treatment" },
            key: "cooked",
            label: "Cooked",
          },
        },
        null
      )
    );
  });
});
