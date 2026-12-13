import { entryMatchKey, splitPluralPhrase } from "@peas/parser/v2";

import type { NoteMention } from "../../teach/mention-panel";
import type { NoteDetail, NoteIngredientLine } from "../types";

/** One unresolved food phrase collected from a note's ingredient lines. */
export interface RemainingUnknownIngredient {
  /** Stable key for React lists and dedupe (normalized phrase). */
  key: string;
  /** Exact unresolved span text from the note. */
  sourcePhrase: string;
  /** Proposed canonical name (singular when the source looks plural). */
  name: string;
  /** Proposed plural when the source looks plural; otherwise null (do not invent one). */
  plural: string | null;
  /** Mention to settle when this span is that mention's only unresolved phrase. */
  mentionId: string | null;
  /** Open Teach discovery for the mention, when one exists. */
  openDiscoveryId: string | null;
}

/**
 * Split a food phrase into singular name + plural only when the last word already looks plural. Never invents a plural for a singular phrase.
 *
 * @example
 * splitIngredientNames("eggs") // { name: "egg", plural: "eggs" }
 * splitIngredientNames("thyme") // { name: "thyme", plural: null }
 * splitIngredientNames("bay leaves") // { name: "bay leaf", plural: "bay leaves" }
 * splitIngredientNames("venison chops") // { name: "venison chop", plural: "venison chops" }
 */
export function splitIngredientNames(phrase: string): {
  name: string;
  plural: string | null;
} {
  return splitPluralPhrase(phrase);
}

function activeIngredientLines(
  note: Pick<NoteDetail, "ingredientBlocks">
): NoteIngredientLine[] {
  return note.ingredientBlocks.flatMap((block) =>
    block.lines.filter(
      (line) => line.isActive && line.lineKind !== "SECTION_HEADING"
    )
  );
}

function unresolvedSpans(mention: NoteMention): { text: string }[] {
  const fromUnresolved = mention.unresolved
    .map((span) => span.text.trim())
    .filter(Boolean);
  if (fromUnresolved.length > 0)
    return fromUnresolved.map((text) => ({ text }));

  return mention.tokens
    .filter((token) => token.kind === "UNKNOWN" && token.zone === "MAIN")
    .map((token) => ({ text: token.span.text.trim() }))
    .filter((span) => span.text.length > 0);
}

/**
 * Unique unresolved ingredient phrases on a note, with singular/plural split when the source already looks plural.
 *
 * @example
 * collectRemainingUnknownIngredients(note) // [{ sourcePhrase: "eggs", name: "egg", plural: "eggs", ... }]
 */
export function collectRemainingUnknownIngredients(
  note: Pick<NoteDetail, "ingredientBlocks">
): RemainingUnknownIngredient[] {
  const byKey = new Map<string, RemainingUnknownIngredient>();

  for (const line of activeIngredientLines(note)) {
    for (const mention of line.mentions) {
      const spans = unresolvedSpans(mention);
      for (const span of spans) {
        const key = entryMatchKey(span.text);
        if (!key) continue;

        const { name, plural } = splitIngredientNames(span.text);
        if (!name) continue;

        const mentionId =
          spans.length === 1 && mention.unresolved.length <= 1
            ? mention.id
            : null;
        const openDiscoveryId = mention.openDiscoveryId ?? null;

        const existing = byKey.get(key);
        if (existing) {
          if (!existing.mentionId && mentionId) existing.mentionId = mentionId;
          if (!existing.openDiscoveryId && openDiscoveryId)
            existing.openDiscoveryId = openDiscoveryId;
          continue;
        }

        byKey.set(key, {
          key,
          sourcePhrase: span.text,
          name,
          plural,
          mentionId,
          openDiscoveryId,
        });
      }
    }
  }

  return [...byKey.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );
}
