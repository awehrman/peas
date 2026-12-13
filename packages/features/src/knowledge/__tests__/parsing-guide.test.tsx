import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppNavigationProvider } from "../../app-navigation";
import { ParsingGuidePageContent } from "../parsing-guide";

describe("ParsingGuidePageContent", () => {
  it("explains filing and reading with glanceable examples", () => {
    render(
      <AppNavigationProvider push={vi.fn()}>
        <ParsingGuidePageContent />
      </AppNavigationProvider>
    );

    expect(
      screen.getByRole("heading", { name: "How parsing works", level: 1 })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Ingredient vs instruction" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The importer rule/i)
    ).toBeInTheDocument();

    const clean = screen.getByRole("figure", { name: "Clean recipe" });
    expect(within(clean).getByText("2 eggs")).toBeInTheDocument();
    expect(within(clean).getAllByText("Ingredient").length).toBeGreaterThan(0);
    expect(within(clean).getAllByText("Instruction").length).toBeGreaterThan(0);

    const junk = screen.getByRole("figure", {
      name: "Short junk between steps",
    });
    expect(within(junk).getByText("11")).toBeInTheDocument();
    expect(within(junk).getAllByText("Ignored").length).toBeGreaterThan(0);

    expect(
      screen.getAllByRole("link", { name: "Structure" })[0]
    ).toHaveAttribute("href", "/teach/structure");
    expect(screen.getByRole("link", { name: "glossary" })).toHaveAttribute(
      "href",
      "/teach/glossary"
    );
    expect(
      screen.getByRole("heading", { name: "Reading an ingredient line" })
    ).toBeInTheDocument();
    expect(screen.getByText(/preferred display/i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Structure classifier signals" })
    ).toBeInTheDocument();
    expect(screen.getByText("colon heading")).toBeInTheDocument();
  });
});
