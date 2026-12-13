import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../app-navigation";
import { StructureRulesPanel } from "../structure-rules";

describe("StructureRulesPanel", () => {
  it("lists live classifier signals on the structure page", () => {
    render(
      <AppNavigationProvider push={vi.fn()}>
        <StructureRulesPanel />
      </AppNavigationProvider>
    );

    expect(screen.getByText("Rules in play")).toBeInTheDocument();
    expect(screen.getByText("Blank-line importer")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "heading" })
    ).toBeInTheDocument();
    expect(screen.getByText("colon heading")).toBeInTheDocument();
    expect(
      screen.getByText(/Short line with no quantity that ends in a colon/)
    ).toBeInTheDocument();
    expect(screen.getAllByText("+4").length).toBeGreaterThan(0);
  });

  it("shows a shorter signal set on the parsing guide", () => {
    render(
      <AppNavigationProvider push={vi.fn()}>
        <StructureRulesPanel variant="compact" />
      </AppNavigationProvider>
    );

    expect(
      screen.getByRole("heading", { name: "Structure classifier signals" })
    ).toBeInTheDocument();
    expect(screen.queryByText(/Blank-line importer/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Structure" })).toHaveAttribute(
      "href",
      "/teach/structure"
    );
    const heading = screen.getByRole("heading", { name: "heading" });
    expect(
      within(heading.closest("section") as HTMLElement).getByText(
        "colon heading"
      )
    ).toBeInTheDocument();
  });
});
