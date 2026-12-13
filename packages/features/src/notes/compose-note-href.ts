import { suggestedComponentName } from "./suggested-component-name";

/**
 * Note deep link that opens the mark-composed dialog with a suggested name.
 *
 * @example
 * composeNoteHref("cm3n...", "For the Cumberland sauce:") // "/notes/cm3n...?compose=Cumberland%20sauce"
 */
export function composeNoteHref(noteId: string, headingText: string): string {
  const name = suggestedComponentName(headingText);
  if (!name) return `/notes/${noteId}`;
  return `/notes/${noteId}?compose=${encodeURIComponent(name)}`;
}

/**
 * Heading text to use for a composed-food deep link from a structure proposal.
 * Prefers a SECTION_HEADING split part, then a colon-heading / for-the signal.
 */
export function composedHeadingFromProposal(proposal: {
  parts: { kind: string; text: string }[];
  signals: { id: string; text?: string | null }[];
  text: string;
}): string | null {
  const headingPart = proposal.parts.find(
    (part) => part.kind === "SECTION_HEADING"
  );
  if (headingPart?.text.trim()) return headingPart.text;

  const signal = proposal.signals.find(
    (row) =>
      (row.id === "COLON_HEADING" || row.id === "FOR_THE") &&
      Boolean(row.text?.trim())
  );
  if (signal?.text?.trim()) return signal.text;

  if (/^for\s+/iu.test(proposal.text.trim())) return proposal.text;
  return null;
}
