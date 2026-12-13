import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../app-navigation";
import {
  UnitsGuidePageContent,
  type MeasureUnitRow,
} from "../units-guide";

const UNITS: MeasureUnitRow[] = [
  {
    id: "tsp",
    dimension: "VOLUME",
    display: "tsp",
    aliases: ["tsp", "teaspoon", "teaspoons", "t"],
    caseSensitiveAliases: [],
    abbreviations: ["tsp"],
    builtin: true,
    status: "ACTIVE",
  },
  {
    id: "pat",
    dimension: "COUNT",
    display: "pat",
    aliases: ["pat", "pats"],
    caseSensitiveAliases: [],
    abbreviations: [],
    builtin: true,
    status: "ACTIVE",
  },
];

describe("UnitsGuidePageContent", () => {
  it("lists units and updates display spelling", async () => {
    const onUpsertUnit = vi.fn(async () => ({ success: true as const }));

    render(
      <AppNavigationProvider push={vi.fn()}>
        <UnitsGuidePageContent
          units={UNITS}
          canEdit
          onUpsertUnit={onUpsertUnit}
        />
      </AppNavigationProvider>
    );

    expect(screen.getByRole("heading", { name: "Units", level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/teachable structural vocabulary/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "glossary" })).toHaveAttribute(
      "href",
      "/teach/glossary#unit"
    );

    fireEvent.change(screen.getByLabelText("Display for tsp"), {
      target: { value: "teaspoon" },
    });
    expect(onUpsertUnit).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "tsp",
        display: "teaspoon",
        aliases: expect.arrayContaining(["tsp", "teaspoon"]),
      })
    );
  });

  it("adds a unit from the dialog", async () => {
    const onUpsertUnit = vi.fn(async () => ({ success: true as const }));

    render(
      <AppNavigationProvider push={vi.fn()}>
        <UnitsGuidePageContent
          units={UNITS}
          canEdit
          onUpsertUnit={onUpsertUnit}
        />
      </AppNavigationProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Add unit" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Id"), {
      target: { value: "blob" },
    });
    fireEvent.change(within(dialog).getByLabelText("Spellings"), {
      target: { value: "blob, blobs" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save unit" }));

    await vi.waitFor(() => {
      expect(onUpsertUnit).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "blob",
          dimension: "COUNT",
          aliases: ["blob", "blobs"],
        })
      );
    });
  });
});
