/**
 * Share of ingredient + instruction rows that are ingredient lines with leftover unknown text.
 * Returns null when the note has no rows to score.
 */
export function unknownLinePercent(
  unknownLineCount: number,
  ingredientLineCount: number,
  instructionLineCount: number
): number | null {
  const totalRows = ingredientLineCount + instructionLineCount;
  if (totalRows <= 0) return null;
  return Math.round((100 * Math.max(0, unknownLineCount)) / totalRows);
}

export function formatUnknownLinePercent(percent: number | null): string {
  if (percent === null) return "—";
  return `${percent}%`;
}
