import { describe, expect, it } from "vitest";

import { discoveryIdForRow } from "../components/quick-add-unknowns-dialog";

describe("discoveryIdForRow", () => {
  it("passes the discovery only on the last batch row that still references it", () => {
    const rows = [
      { openDiscoveryId: "d1" },
      { openDiscoveryId: "d2" },
      { openDiscoveryId: "d1" },
    ];
    expect(discoveryIdForRow(rows, 0)).toBeNull();
    expect(discoveryIdForRow(rows, 1)).toBe("d2");
    expect(discoveryIdForRow(rows, 2)).toBe("d1");
  });

  it("returns null when the row has no open discovery", () => {
    expect(discoveryIdForRow([{ openDiscoveryId: null }], 0)).toBeNull();
  });
});
