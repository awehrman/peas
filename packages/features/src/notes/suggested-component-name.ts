/**
 * Strips a structure heading into a composed-food name.
 *
 * @example
 * suggestedComponentName("For the Cumberland sauce:") // "Cumberland sauce"
 * suggestedComponentName("Garnish") // "Garnish"
 */
export function suggestedComponentName(headingText: string): string {
  return headingText
    .trim()
    .replace(/^for\s+(?:the\s+)?/iu, "")
    .replace(/[:.\-–—]+\s*$/u, "")
    .trim();
}
