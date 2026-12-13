import type { SyntaxToken, TextSpan } from "./types";

import type { ReactNode } from "react";

import { cn } from "@peas/components";

interface RoleStyle {
  className: string;
  pillClassName: string;
  label: string;
}

/**
 * Lexicon roles: colored underline on the line; matching pill in the legend.
 * Label “ingredient” is the user-facing name for FOOD.
 */
const ROLE_STYLES = {
  FOOD: {
    className:
      "font-medium text-emerald-900 underline decoration-emerald-500 decoration-2 underline-offset-2",
    pillClassName: "bg-emerald-100 text-emerald-900",
    label: "ingredient",
  },
  ATTRIBUTE: {
    className:
      "font-medium text-sky-900 underline decoration-sky-500 decoration-2 underline-offset-2",
    pillClassName: "bg-sky-100 text-sky-900",
    label: "attribute",
  },
  PREPARATION: {
    className:
      "font-medium text-yellow-900 underline decoration-yellow-500 decoration-2 underline-offset-2",
    pillClassName: "bg-yellow-100 text-yellow-900",
    label: "preparation",
  },
  DEGREE: {
    className:
      "font-medium text-orange-900 underline decoration-orange-500 decoration-2 underline-offset-2",
    pillClassName: "bg-orange-100 text-orange-900",
    label: "degree",
  },
  MEASUREMENT_MODIFIER: {
    className:
      "font-medium text-violet-900 underline decoration-violet-500 decoration-2 underline-offset-2",
    pillClassName: "bg-violet-100 text-violet-900",
    label: "measurement",
  },
  INSTRUCTION: {
    className:
      "font-medium text-slate-800 underline decoration-slate-500 decoration-2 underline-offset-2",
    pillClassName: "bg-slate-200 text-slate-800",
    label: "instruction",
  },
  COMMENT: {
    className:
      "font-medium text-teal-800 underline decoration-teal-500 decoration-2 decoration-dashed underline-offset-2",
    pillClassName: "bg-teal-100 text-teal-900",
    label: "comment",
  },
  UNKNOWN: {
    className:
      "font-medium text-rose-900 underline decoration-rose-500 decoration-2 underline-offset-2",
    pillClassName: "bg-rose-100 text-rose-900",
    label: "unknown",
  },
} as const satisfies Record<string, RoleStyle>;

function roleStyle(role: string): RoleStyle | undefined {
  return Object.hasOwn(ROLE_STYLES, role)
    ? ROLE_STYLES[role as keyof typeof ROLE_STYLES]
    : undefined;
}

function styleFor(token: SyntaxToken): RoleStyle | undefined {
  if (token.kind === "UNKNOWN") return ROLE_STYLES.UNKNOWN;
  const role =
    token.roles.find((candidate) => roleStyle(candidate)) ?? token.roles[0];
  return role ? roleStyle(role) : undefined;
}

/** Pill background/text classes for a lexicon role (or UNKNOWN kind). */
export function rolePillClassName(
  roles: readonly string[],
  kind?: string
): string | undefined {
  if (kind === "UNKNOWN") return ROLE_STYLES.UNKNOWN.pillClassName;
  const role = roles.find((candidate) => roleStyle(candidate)) ?? roles[0];
  return role ? roleStyle(role)?.pillClassName : undefined;
}

interface Piece {
  text: string;
  end: number;
  token?: SyntaxToken;
  marked: boolean;
}

function pieces(
  text: string,
  tokens: readonly SyntaxToken[],
  marks: readonly TextSpan[]
): Piece[] {
  const boundaries = new Set<number>([0, text.length]);
  for (const span of [...tokens.map((token) => token.span), ...marks]) {
    boundaries.add(Math.max(0, Math.min(text.length, span.start)));
    boundaries.add(Math.max(0, Math.min(text.length, span.end)));
  }
  const sorted = [...boundaries].sort((a, b) => a - b);
  const result: Piece[] = [];
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const start = sorted[index] as number;
    const end = sorted[index + 1] as number;
    if (start === end) continue;
    result.push({
      text: text.slice(start, end),
      end,
      token: tokens.find(
        (token) =>
          token.span.start <= start &&
          token.span.end >= end &&
          token.kind !== "PUNCT"
      ),
      marked: marks.some((span) => span.start <= start && span.end >= end),
    });
  }
  return result;
}

/**
 * A raw line with its words styled by lexicon role (ingredient, attribute, preparation, unknown, ...) and optional marked spans, such as the phrase a discovery is about. Screen readers hear each role after the word.
 *
 * @example
 * <HighlightedLine text="1 lb boneless chicken thighs" tokens={mention.tokens} />
 * <HighlightedLine text={example.lineText} marks={[example.span]} />
 */
export function HighlightedLine({
  text,
  tokens = [],
  marks = [],
  className,
}: {
  text: string;
  tokens?: readonly SyntaxToken[];
  marks?: readonly TextSpan[];
  className?: string;
}): ReactNode {
  return (
    <span className={cn("leading-6", className)}>
      {pieces(text, tokens, marks).map((piece, index) => {
        const style = piece.token ? styleFor(piece.token) : undefined;
        const content = (
          <span className={style?.className}>
            {piece.text}
            {style && piece.token?.span.end === piece.end ? (
              <span className="sr-only"> ({style.label})</span>
            ) : null}
          </span>
        );
        return piece.marked ? (
          <mark
            key={index}
            className="rounded-sm bg-amber-100 px-0.5 text-inherit ring-1 ring-amber-400"
          >
            {content}
          </mark>
        ) : (
          <span key={index}>{content}</span>
        );
      })}
    </span>
  );
}

/** Compact colored pills for each highlight role. */
export function RoleLegend(): ReactNode {
  return (
    <ul
      aria-label="Highlight legend"
      className="flex flex-wrap gap-1 text-xs"
    >
      {Object.entries(ROLE_STYLES).map(([role, style]) => (
        <li key={role}>
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 font-medium",
              style.pillClassName
            )}
          >
            {style.label}
          </span>
        </li>
      ))}
    </ul>
  );
}
