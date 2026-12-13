const IRREGULAR: Readonly<Record<string, string>> = {
  leaf: "leaves",
  loaf: "loaves",
  half: "halves",
  knife: "knives",
  calf: "calves",
  tomato: "tomatoes",
  potato: "potatoes",
  mango: "mangoes",
  hero: "heroes",
  child: "children",
  goose: "geese",
  mouse: "mice",
  tooth: "teeth",
  foot: "feet",
};

/** Mass nouns that recipes never pluralize; generating "flours" would only add noise to the lexicon. */
const UNCOUNTABLE = new Set([
  "flour",
  "sugar",
  "salt",
  "rice",
  "milk",
  "water",
  "butter",
  "oil",
  "cream",
  "honey",
  "broth",
  "stock",
  "vinegar",
  "pepper",
  "cheese",
  "bread",
  "garlic",
  "parsley",
  "cilantro",
  "basil",
  "thyme",
  "oregano",
  "rosemary",
  "dill",
  "mint",
  "sage",
  "fish",
  "meat",
  "pork",
  "beef",
  "lamb",
  "chicken",
  "juice",
  "zest",
  "yeast",
]);

const IRREGULAR_SINGULAR: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(IRREGULAR).map(([singular, plural]) => [plural, singular])
);

/**
 * A generated English plural for a lexicon phrase, changing only the last word; null when the phrase already looks plural or is a mass noun. Prefer {@link splitPluralPhrase} when teaching from text that may already be plural — only store a PLURAL entry when the source was plural (or a person typed one), never invent one for a singular name.
 *
 * @example
 * generatePlural("chicken thigh")   // "chicken thighs"
 * generatePlural("cherry tomato")   // "cherry tomatoes"
 * generatePlural("berry")           // "berries"
 * generatePlural("bay leaf")        // "bay leaves"
 * generatePlural("radishes")        // null (already plural)
 * generatePlural("all-purpose flour") // null (mass noun)
 */
export function generatePlural(phrase: string): string | null {
  const trimmed = phrase.trim();
  const match = /^(.*?)([\p{L}]+)$/u.exec(trimmed);
  if (!match) return null;
  const prefix = match[1] ?? "";
  const word = match[2] ?? "";
  const lower = word.toLowerCase();
  if (UNCOUNTABLE.has(lower)) return null;

  const irregular = IRREGULAR[lower];
  if (irregular) return prefix + matchCase(word, irregular);
  if (looksPluralWord(lower)) return null;

  let plural: string;
  if (/(s|x|z|ch|sh)$/.test(lower)) plural = `${word}es`;
  else if (/[^aeiou]y$/.test(lower)) plural = `${word.slice(0, -1)}ies`;
  else plural = `${word}s`;
  return prefix + plural;
}

/**
 * Split a food phrase into singular name + plural only when the last word already looks plural. Never invents a plural for a singular phrase.
 *
 * @example
 * splitPluralPhrase("venison chops") // { name: "venison chop", plural: "venison chops" }
 * splitPluralPhrase("bay leaves") // { name: "bay leaf", plural: "bay leaves" }
 * splitPluralPhrase("thyme") // { name: "thyme", plural: null }
 */
export function splitPluralPhrase(phrase: string): {
  name: string;
  plural: string | null;
} {
  const trimmed = phrase.trim().toLowerCase();
  if (!trimmed) return { name: "", plural: null };

  const words = trimmed.split(/\s+/).filter(Boolean);
  const last = words[words.length - 1] ?? "";
  if (!last || !looksPluralWord(last)) return { name: trimmed, plural: null };

  const singularLast = singularizeWord(last);
  if (!singularLast || singularLast === last)
    return { name: trimmed, plural: null };

  const name = [...words.slice(0, -1), singularLast].join(" ");
  if (!name || name === trimmed) return { name: trimmed, plural: null };
  return { name, plural: trimmed };
}

function looksPluralWord(lower: string): boolean {
  if (IRREGULAR_SINGULAR[lower]) return true;
  if (UNCOUNTABLE.has(lower)) return false;
  if (lower.endsWith("ies") && lower.length > 3) return true;
  if (lower.endsWith("ves") && lower.length > 3) return true;
  if (lower.endsWith("oes") && lower.length > 3) return true;
  if (lower.endsWith("ses") || lower.endsWith("xes") || lower.endsWith("zes"))
    return true;
  if (lower.endsWith("ches") || lower.endsWith("shes")) return true;
  if (lower.endsWith("ss") || lower.endsWith("us") || lower.endsWith("is"))
    return false;
  return lower.endsWith("s") && lower.length > 1;
}

function singularizeWord(word: string): string | null {
  const lower = word.toLowerCase();
  const irregular = IRREGULAR_SINGULAR[lower];
  if (irregular) return matchCase(word, irregular);
  if (lower.endsWith("ies") && lower.length > 3)
    return matchCase(word, `${lower.slice(0, -3)}y`);
  if (lower.endsWith("ves") && lower.length > 3)
    return matchCase(word, `${lower.slice(0, -3)}f`);
  if (lower.endsWith("oes") && lower.length > 3)
    return matchCase(word, lower.slice(0, -2));
  if (
    lower.endsWith("ses") ||
    lower.endsWith("xes") ||
    lower.endsWith("zes") ||
    lower.endsWith("ches") ||
    lower.endsWith("shes")
  )
    return matchCase(word, lower.slice(0, -2));
  if (lower.endsWith("s") && !lower.endsWith("ss") && lower.length > 1)
    return matchCase(word, lower.slice(0, -1));
  return null;
}

function matchCase(original: string, replacement: string): string {
  if (original === original.toUpperCase()) return replacement.toUpperCase();
  if (original[0] === original[0]?.toUpperCase())
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  return replacement;
}
