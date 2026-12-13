/** Who may curate food knowledge: Knowledge section + teaching from notes. Keep in sync with packages/api/src/context.ts. */
export function canCurateKnowledge(viewer: { isAdmin: boolean }): boolean {
  return viewer.isAdmin;
}
