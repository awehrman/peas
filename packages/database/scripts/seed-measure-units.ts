/**
 * Loads builtin measure units from the parser UNIT_TABLE. Safe to run repeatedly.
 *
 *   yarn workspace @peas/database db:seed:units
 */
import { seedMeasureUnits } from "../src/seed/measure-units.js";

const summary = await seedMeasureUnits();
console.log(
  summary.unitsAdded === 0
    ? "Measure units: already up to date"
    : `Measure units: ${summary.unitsAdded} added at revision ${summary.revision}`
);
