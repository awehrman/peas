
import type { ReactNode } from "react";

import { cn } from "@peas/components";

import { AppLink } from "../app-navigation";
import { StructureRulesPanel } from "../teach/structure-rules";

type Filing = "INGREDIENT" | "INSTRUCTION" | "DROPPED";

interface FiledLine {
  text: string;
  filing: Filing;
  note?: string;
}

const FILING_STYLES: Record<
  Filing,
  { label: string; className: string }
> = {
  INGREDIENT: {
    label: "Ingredient",
    className: "bg-emerald-100 text-emerald-900",
  },
  INSTRUCTION: {
    label: "Instruction",
    className: "bg-sky-100 text-sky-900",
  },
  DROPPED: {
    label: "Ignored",
    className: "bg-greyscale-200 text-greyscale-700",
  },
};

function FilingBadge({ filing }: { filing: Filing }): ReactNode {
  const style = FILING_STYLES[filing];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
        style.className
      )}
    >
      {style.label}
    </span>
  );
}

function ExampleCard({
  title,
  caption,
  lines,
}: {
  title: string;
  caption?: string;
  lines: FiledLine[];
}): ReactNode {
  return (
    <figure
      aria-label={title}
      className="flex flex-col gap-2 rounded-lg border border-greyscale-200 bg-greyscale-50 p-3"
    >
      <figcaption className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-greyscale-900">{title}</span>
        {caption ? (
          <span className="text-xs text-greyscale-600">{caption}</span>
        ) : null}
      </figcaption>
      <ul className="flex flex-col gap-1.5 font-mono text-sm">
        {lines.map((line, index) => (
          <li
            key={`${index}-${line.text}`}
            className="flex flex-wrap items-start gap-2 rounded bg-white px-2 py-1.5 ring-1 ring-greyscale-200"
          >
            <FilingBadge filing={line.filing} />
            <span className="min-w-0 flex-1 text-greyscale-900">
              {line.text === "" ? (
                <span className="italic text-greyscale-500">(blank line)</span>
              ) : (
                line.text
              )}
            </span>
            {line.note ? (
              <span className="w-full text-xs text-greyscale-600 sm:w-auto">
                {line.note}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </figure>
  );
}

function RuleCallout({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="rounded-lg border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-greyscale-900">
      {children}
    </div>
  );
}

/**
 * Curator-facing guide to how Peas files recipe lines and reads ingredient lines, with glanceable examples.
 *
 * @example
 * <ParsingGuidePageContent />
 */
export function ParsingGuidePageContent(): ReactNode {
  return (
    <article className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-greyscale-900">
          How parsing works
        </h1>
        <p className="text-sm text-greyscale-700">
          Peas handles a recipe in two stages: first it{" "}
          <strong className="font-semibold">files each line</strong> as an
          ingredient or an instruction, then it{" "}
          <strong className="font-semibold">reads ingredient lines</strong> for
          amounts, foods, and modifiers. This page covers both, with examples.
          Word-by-word terms live in the{" "}
          <AppLink
            href="/teach/glossary"
            className="text-primary underline underline-offset-2"
          >
            glossary
          </AppLink>
          ; try any line in the{" "}
          <AppLink
            href="/teach/playground"
            className="text-primary underline underline-offset-2"
          >
            playground
          </AppLink>
          .
        </p>
      </header>

      <section
        aria-labelledby="parsing-two-stages"
        className="flex flex-col gap-3"
      >
        <h2
          id="parsing-two-stages"
          className="text-xl font-semibold text-greyscale-900"
        >
          Two stages
        </h2>
        <ol className="grid gap-3 sm:grid-cols-2">
          <li className="flex flex-col gap-1 rounded-lg border border-greyscale-200 p-4">
            <span className="text-xs font-semibold uppercase tracking-wide text-greyscale-500">
              Stage 1
            </span>
            <span className="font-semibold text-greyscale-900">
              File the line
            </span>
            <p className="text-sm text-greyscale-700">
              Blank lines (and tiny leftovers) decide ingredient vs instruction.
              Wrong filings show up on{" "}
              <AppLink
                href="/teach/structure"
                className="text-primary underline underline-offset-2"
              >
                Structure
              </AppLink>
              .
            </p>
          </li>
          <li className="flex flex-col gap-1 rounded-lg border border-greyscale-200 p-4">
            <span className="text-xs font-semibold uppercase tracking-wide text-greyscale-500">
              Stage 2
            </span>
            <span className="font-semibold text-greyscale-900">
              Read ingredient lines
            </span>
            <p className="text-sm text-greyscale-700">
              Grammar finds amounts and shape; the lexicon names foods and
              modifiers; the resolver picks a catalog ingredient.
            </p>
          </li>
        </ol>
      </section>

      <section
        aria-labelledby="parsing-filing"
        className="flex flex-col gap-4"
      >
        <h2
          id="parsing-filing"
          className="text-xl font-semibold text-greyscale-900"
        >
          Ingredient vs instruction
        </h2>
        <RuleCallout>
          <p className="font-semibold">The importer rule</p>
          <p className="mt-1 text-greyscale-800">
            A line is an <strong className="font-semibold">instruction</strong>{" "}
            only when it sits alone between blank lines (or short junk like a
            leftover page number), is at least 10 characters, and is not the
            first real content line. Everything else joins an{" "}
            <strong className="font-semibold">ingredient</strong> block. Lines
            under 3 characters are dropped and do not block isolation.
          </p>
        </RuleCallout>

        <div className="grid gap-4 lg:grid-cols-2">
          <ExampleCard
            title="Clean recipe"
            caption="Blank lines separate the list from the steps."
            lines={[
              { text: "2 eggs", filing: "INGREDIENT" },
              { text: "1 cup milk", filing: "INGREDIENT" },
              { text: "", filing: "DROPPED", note: "separator" },
              {
                text: "Whisk everything together.",
                filing: "INSTRUCTION",
              },
              { text: "", filing: "DROPPED", note: "separator" },
              {
                text: "Bake for 30 minutes.",
                filing: "INSTRUCTION",
              },
            ]}
          />
          <ExampleCard
            title="Short junk between steps"
            caption='"11" is ignored, so both steps still count as instructions.'
            lines={[
              { text: "2 eggs", filing: "INGREDIENT" },
              { text: "1 cup milk", filing: "INGREDIENT" },
              { text: "", filing: "DROPPED", note: "separator" },
              {
                text: "Carefully roll up and transfer to a baking dish.",
                filing: "INSTRUCTION",
              },
              {
                text: "11",
                filing: "DROPPED",
                note: "page/step leftover",
              },
              {
                text: "Serve with fresh basil and salad leaves",
                filing: "INSTRUCTION",
              },
            ]}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <ExampleCard
            title="Steps without blank lines"
            caption="Consecutive steps become one ingredient block — a common misfile."
            lines={[
              { text: "2 cups flour", filing: "INGREDIENT" },
              { text: "", filing: "DROPPED", note: "separator" },
              {
                text: "Whisk the flour and salt in a large bowl.",
                filing: "INGREDIENT",
                note: "no blank after",
              },
              {
                text: "Bake for 12 minutes, until golden.",
                filing: "INGREDIENT",
                note: "stuck to previous",
              },
            ]}
          />
          <ExampleCard
            title="Step glued to a garnish"
            caption="A plating step next to an ingredient line has no blank isolation."
            lines={[
              {
                text: "To plate, slice the venison into even slices…",
                filing: "INGREDIENT",
                note: "looks like a step",
              },
              {
                text: "nasturtium leaves, to garnish",
                filing: "INGREDIENT",
              },
            ]}
          />
        </div>

        <p className="text-sm text-greyscale-700">
          When the blank-line rule gets it wrong, the structure classifier
          proposes a better label (instruction, heading, note, or a split like
          heading + instruction). Review those on{" "}
          <AppLink
            href="/teach/structure"
            className="text-primary underline underline-offset-2"
          >
            Structure
          </AppLink>
          , or move a line from the note page. Refiling as an ingredient parses
          and resolves it.
        </p>

        <StructureRulesPanel variant="compact" />
      </section>

      <section
        aria-labelledby="parsing-headings"
        className="flex flex-col gap-4"
      >
        <h2
          id="parsing-headings"
          className="text-xl font-semibold text-greyscale-900"
        >
          Headings and glued lines
        </h2>
        <p className="text-sm text-greyscale-700">
          Section labels such as &quot;For the sauce:&quot; are often filed as
          ingredients or stuck onto the start of a step. Structure review can
          reclassify them as headings, or split a glued line into a heading plus
          the rest.
        </p>
        <ExampleCard
          title="Glued heading + step"
          caption="Importer may keep this as one instruction; Structure can propose a split."
          lines={[
            {
              text: "For the Cumberland sauce: Combine all the ingredients in a small saucepan…",
              filing: "INSTRUCTION",
              note: "heading glued to step",
            },
          ]}
        />
      </section>

      <section
        aria-labelledby="parsing-reading"
        className="flex flex-col gap-4"
      >
        <h2
          id="parsing-reading"
          className="text-xl font-semibold text-greyscale-900"
        >
          Reading an ingredient line
        </h2>
        <p className="text-sm text-greyscale-700">
          Once a line is filed as an ingredient, Peas reads it without changing
          the original text. Three layers do the work:
        </p>
        <ul className="grid gap-3 sm:grid-cols-3">
          <li className="rounded-lg border border-greyscale-200 p-3">
            <p className="font-semibold text-greyscale-900">Grammar</p>
            <p className="mt-1 text-sm text-greyscale-700">
              Finds shape: quantities, units, ranges, packages, commas before
              prep notes. No food words live here.
            </p>
          </li>
          <li className="rounded-lg border border-greyscale-200 p-3">
            <p className="font-semibold text-greyscale-900">Lexicon</p>
            <p className="mt-1 text-sm text-greyscale-700">
              Names the words: foods, attributes, preparations, degrees. Teaching
              Peas edits this.
            </p>
          </li>
          <li className="rounded-lg border border-greyscale-200 p-3">
            <p className="font-semibold text-greyscale-900">Resolver</p>
            <p className="mt-1 text-sm text-greyscale-700">
              Picks the catalog ingredient and applies attributes and
              preparations that fit.
            </p>
          </li>
        </ul>

        <RuleCallout>
          <p className="font-semibold">Units get a preferred display</p>
          <p className="mt-1 text-greyscale-800">
            Matched units keep the spelling from the line for offsets, but
            quantity text uses a preferred form:{" "}
            <span className="font-mono">tsp</span> /{" "}
            <span className="font-mono">TSP</span> /{" "}
            <span className="font-mono">t</span> /{" "}
            <span className="font-mono">teaspoon</span> all show as{" "}
            <span className="font-mono">tsp</span> after parse.
          </p>
        </RuleCallout>

        <ExampleCard
          title="One ingredient line"
          caption="Summary shape after parse (playground-style)."
          lines={[
            {
              text: '1 TSP paprika  →  [1 tsp] paprika',
              filing: "INGREDIENT",
              note: "unit display normalized",
            },
            {
              text: '1 ½ lbs boneless chicken thighs, finely diced',
              filing: "INGREDIENT",
              note: "quantity + attribute + food + degree + prep",
            },
          ]}
        />

        <p className="text-sm text-greyscale-700">
          Step-by-step walkthrough of that chicken line, plus every term:{" "}
          <AppLink
            href="/teach/glossary"
            className="text-primary underline underline-offset-2"
          >
            Glossary
          </AppLink>
          .
        </p>
      </section>

      <section
        aria-labelledby="parsing-teach"
        className="flex flex-col gap-3"
      >
        <h2
          id="parsing-teach"
          className="text-xl font-semibold text-greyscale-900"
        >
          What you teach vs what is code
        </h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-greyscale-200 p-4">
            <dt className="font-semibold text-greyscale-900">You teach</dt>
            <dd className="mt-1 text-sm text-greyscale-700">
              Foods, alternate names, attributes, preparations, relationships,
              structure filings, and{" "}
              <AppLink
                href="/teach/units"
                className="text-primary underline underline-offset-2"
              >
                units
              </AppLink>{" "}
              (display and new measures). Those land in the lexicon, unit table,
              and ingredient catalog and reparse or reread affected lines.
            </dd>
          </div>
          <div className="rounded-lg border border-greyscale-200 p-4">
            <dt className="font-semibold text-greyscale-900">Reviewed code</dt>
            <dd className="mt-1 text-sm text-greyscale-700">
              Grammar, the blank-line importer rule, and the structure
              classifier. Those change only through versioned parser releases.
              Builtin unit defaults ship with the parser and seed the teachable
              unit table.
            </dd>
          </div>
        </dl>
      </section>
    </article>
  );
}
