import { describe, expect, it } from "vitest";

import {
  SIGNAL_DESCRIPTIONS,
  SIGNAL_IDS,
  SIGNAL_WEIGHTS,
  STRUCTURE_CLASSIFIER_VERSION,
  structureSignalCatalog,
} from "../structure/index.js";

describe("structureSignalCatalog", () => {
  it("covers every signal with the live weights and classifier version", () => {
    const catalog = structureSignalCatalog();
    expect(catalog.version).toBe(STRUCTURE_CLASSIFIER_VERSION);
    expect(Object.keys(catalog.byId).sort()).toEqual([...SIGNAL_IDS].sort());
    for (const id of SIGNAL_IDS) {
      expect(catalog.byId[id].weight).toBe(SIGNAL_WEIGHTS[id].weight);
      expect(catalog.byId[id].kind).toBe(SIGNAL_WEIGHTS[id].kind);
      expect(catalog.byId[id].description).toBe(SIGNAL_DESCRIPTIONS[id]);
      expect(catalog.byId[id].description.length).toBeGreaterThan(10);
    }
    const listed = catalog.groups.flatMap((group) => group.signals.map((s) => s.id));
    expect(listed.sort()).toEqual([...SIGNAL_IDS].sort());
  });

  it("groups signals by kind with stronger weights first", () => {
    const heading = structureSignalCatalog().groups.find(
      (group) => group.kind === "SECTION_HEADING"
    );
    expect(heading?.signals[0]?.id).toBe("COLON_HEADING");
    expect(heading?.signals.map((s) => s.id)).toContain("FOR_THE");
  });
});
