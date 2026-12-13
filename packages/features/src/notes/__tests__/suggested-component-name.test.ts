import { describe, expect, it } from "vitest";

import { suggestedComponentName } from "../suggested-component-name";

describe("suggestedComponentName", () => {
  it("strips For the / For and trailing punctuation", () => {
    expect(suggestedComponentName("For the Cumberland sauce:")).toBe(
      "Cumberland sauce"
    );
    expect(suggestedComponentName("For garnish.")).toBe("garnish");
  });

  it("keeps plain headings", () => {
    expect(suggestedComponentName("Garnish")).toBe("Garnish");
  });
});
