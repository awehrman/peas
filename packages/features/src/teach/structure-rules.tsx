
import type { ReactNode } from "react";

import { Badge, cn } from "@peas/components";
import {
  type ScoredBlockKind,
  structureSignalCatalog,
} from "@peas/parser/v2";

import { AppLink } from "../app-navigation";

const KIND_NAMES: Record<ScoredBlockKind, string> = {
  INGREDIENT: "ingredient",
  INSTRUCTION: "step",
  SECTION_HEADING: "heading",
  NOTE: "note",
  OTHER: "other text",
};

const KIND_ORDER: ScoredBlockKind[] = [
  "INGREDIENT",
  "INSTRUCTION",
  "SECTION_HEADING",
  "NOTE",
  "OTHER",
];

function formatWeight(weight: number): string {
  const sign = weight > 0 ? "+" : "";
  return `${sign}${weight}`;
}

function signalLabel(id: string): string {
  return id.toLowerCase().replace(/_/g, " ");
}

/**
 * Classifier signals currently in play, sourced from @peas/parser so the teach UI cannot drift from SIGNAL_WEIGHTS.
 *
 * @example
 * <StructureRulesPanel />
 * <StructureRulesPanel variant="compact" />
 */
export function StructureRulesPanel({
  variant = "full",
  className,
  defaultOpen = false,
}: {
  variant?: "full" | "compact";
  className?: string;
  /** When true, the details panel starts expanded (full variant only). */
  defaultOpen?: boolean;
}): ReactNode {
  const catalog = structureSignalCatalog();
  const groups =
    variant === "compact"
      ? catalog.groups.filter((group) =>
          ["SECTION_HEADING", "INSTRUCTION", "NOTE"].includes(group.kind)
        )
      : catalog.groups;

  const body = (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-greyscale-700">
        Classifier {catalog.version}. A kind wins when it reaches at least{" "}
        {catalog.minKindScore} points and leads the next kind; findings appear
        when another kind leads the importer&apos;s filing by{" "}
        {catalog.findingMargin}+. Settled lines (own lead ≥ {catalog.settledLead}
        ) ignore neighbor context.
        {variant === "compact" ? (
          <>
            {" "}
            Full signal list on{" "}
            <AppLink
              href="/teach/structure"
              className="text-primary underline underline-offset-2"
            >
              Structure
            </AppLink>
            .
          </>
        ) : null}
      </p>

      {variant === "full" ? (
        <div className="rounded-lg border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-greyscale-900">
          <p className="font-semibold">Blank-line importer</p>
          <p className="mt-1 text-greyscale-800">{catalog.importer.summary}</p>
          <p className="mt-1 text-xs text-greyscale-700">
            Dropped under {catalog.importer.minLineLength} characters;
            isolated instructions need{" "}
            {catalog.importer.minInstructionLength}+ characters.
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        {groups.map((group) => (
          <section
            key={group.kind}
            aria-labelledby={`structure-rules-${group.kind}`}
            className="flex flex-col gap-2"
          >
            <h3
              id={`structure-rules-${group.kind}`}
              className="text-sm font-semibold text-greyscale-900"
            >
              {KIND_NAMES[group.kind]}
            </h3>
            <ul className="flex flex-col gap-2">
              {group.signals.map((signal) => (
                <li
                  key={signal.id}
                  className="flex flex-col gap-0.5 rounded-md border border-greyscale-200 bg-white px-3 py-2 sm:flex-row sm:items-baseline sm:gap-3"
                >
                  <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                    <span className="font-mono text-xs font-medium text-greyscale-900">
                      {signalLabel(signal.id)}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        signal.weight < 0
                          ? "border-destructive/40 text-destructive"
                          : "text-greyscale-800"
                      )}
                    >
                      {formatWeight(signal.weight)}
                    </Badge>
                  </div>
                  <p className="min-w-0 flex-1 text-sm text-greyscale-700">
                    {signal.description}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {variant === "compact" ? (
        <p className="text-xs text-greyscale-600">
          Showing {groups.flatMap((g) => g.signals).length} of{" "}
          {catalog.groups.flatMap((g) => g.signals).length} signals (
          {KIND_ORDER.map((kind) => KIND_NAMES[kind]).join(", ")}
          ). Negative weights vote against that kind.
        </p>
      ) : (
        <p className="text-xs text-greyscale-600">
          Negative weights vote against that kind. Pattern keys on review cards
          are {"{proposed kind}:{strongest signal}"} (for example
          SECTION_HEADING:COLON_HEADING).
        </p>
      )}
    </div>
  );

  if (variant === "compact") {
    return (
      <section
        aria-labelledby="structure-rules-compact"
        className={cn("flex flex-col gap-3", className)}
      >
        <h2
          id="structure-rules-compact"
          className="text-xl font-semibold text-greyscale-900"
        >
          Structure classifier signals
        </h2>
        {body}
      </section>
    );
  }

  return (
    <details
      className={cn(
        "rounded-lg border border-greyscale-200 bg-greyscale-50 open:bg-white",
        className
      )}
      open={defaultOpen || undefined}
    >
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-greyscale-900 marker:content-none [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-baseline justify-between gap-2">
          <span>Rules in play</span>
          <span className="font-normal text-greyscale-600">
            classifier {catalog.version} ·{" "}
            {catalog.groups.flatMap((g) => g.signals).length} signals
          </span>
        </span>
      </summary>
      <div className="border-t border-greyscale-200 px-4 py-4">{body}</div>
    </details>
  );
}
