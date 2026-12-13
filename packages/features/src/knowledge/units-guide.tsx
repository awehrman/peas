import type { ReactNode } from "react";
import { useMemo, useState } from "react";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@peas/components";

import { AppLink } from "../app-navigation";
import {
  ConfirmDialog,
  InlineError,
  type MutationAction,
  useMutation,
} from "../shared";

export type UnitDimension = "MASS" | "VOLUME" | "COUNT" | "PACKAGE" | "LENGTH";
export type MeasureUnitStatus = "ACTIVE" | "DEPRECATED";

export interface MeasureUnitRow {
  id: string;
  dimension: UnitDimension;
  display: string | null;
  aliases: string[];
  caseSensitiveAliases: string[];
  abbreviations: string[];
  builtin: boolean;
  status: MeasureUnitStatus;
}

export interface UpsertUnitInput {
  id: string;
  dimension: UnitDimension;
  display?: string | null;
  aliases: string[];
  caseSensitiveAliases?: string[];
  abbreviations?: string[];
}

const DIMENSION_ORDER: UnitDimension[] = [
  "MASS",
  "VOLUME",
  "COUNT",
  "PACKAGE",
  "LENGTH",
];

const DIMENSION_LABELS: Record<UnitDimension, string> = {
  MASS: "Mass",
  VOLUME: "Volume",
  COUNT: "Count",
  PACKAGE: "Package",
  LENGTH: "Length",
};

function preferredDisplay(unit: MeasureUnitRow): string {
  if (unit.display?.trim()) return unit.display.trim();
  return unit.id.replaceAll("_", " ");
}

function aliasOptions(unit: MeasureUnitRow): string[] {
  return [
    ...new Set([
      ...unit.aliases,
      ...unit.caseSensitiveAliases,
      ...unit.abbreviations,
    ]),
  ];
}

function splitSpellings(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,;\n]+/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
    ),
  ];
}

export interface UnitsGuidePageContentProps {
  units: readonly MeasureUnitRow[];
  includeDeprecated?: boolean;
  onIncludeDeprecatedChange?: (include: boolean) => void;
  onUpsertUnit?: MutationAction<[UpsertUnitInput]>;
  onRetireUnit?: MutationAction<[string]>;
  canEdit?: boolean;
}

/**
 * Teachable measure units: set display spelling, add units, or retire. Alias changes reparse matching lines.
 *
 * @example
 * <UnitsGuidePageContent units={rows} canEdit onUpsertUnit={upsert} onRetireUnit={retire} />
 */
export function UnitsGuidePageContent({
  units,
  includeDeprecated = false,
  onIncludeDeprecatedChange,
  onUpsertUnit,
  onRetireUnit,
  canEdit = false,
}: UnitsGuidePageContentProps): ReactNode {
  const grouped = useMemo(() => {
    const groups = new Map<UnitDimension, MeasureUnitRow[]>();
    for (const dimension of DIMENSION_ORDER) groups.set(dimension, []);
    for (const unit of units) {
      const list = groups.get(unit.dimension);
      if (list) list.push(unit);
      else groups.set(unit.dimension, [unit]);
    }
    return groups;
  }, [units]);

  const upsert = useMutation(onUpsertUnit);
  const retire = useMutation(onRetireUnit);

  return (
    <article className="flex max-w-5xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-greyscale-900">Units</h1>
        <p className="text-sm text-greyscale-700">
          Units are teachable structural vocabulary: mass, volume, count, package, and length. Changing spellings reparses matching ingredient lines so the grammar picks them up. See{" "}
          <AppLink
            href="/teach/parsing"
            className="text-primary underline underline-offset-2"
          >
            How parsing works
          </AppLink>{" "}
          and the{" "}
          <AppLink
            href="/teach/glossary#unit"
            className="text-primary underline underline-offset-2"
          >
            glossary
          </AppLink>
          .
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {canEdit && onUpsertUnit ? (
            <AddUnitDialog onSave={onUpsertUnit} />
          ) : null}
          {onIncludeDeprecatedChange ? (
            <label className="flex items-center gap-2 text-sm text-greyscale-700">
              <input
                type="checkbox"
                checked={includeDeprecated}
                onChange={(event) =>
                  onIncludeDeprecatedChange(event.target.checked)
                }
              />
              Show retired
            </label>
          ) : null}
        </div>
        <InlineError message={upsert.error ?? retire.error} />
      </header>

      {DIMENSION_ORDER.map((dimension) => {
        const rows = grouped.get(dimension) ?? [];
        if (rows.length === 0) return null;
        return (
          <section
            key={dimension}
            aria-labelledby={`units-${dimension.toLowerCase()}`}
            className="flex flex-col gap-3"
          >
            <h2
              id={`units-${dimension.toLowerCase()}`}
              className="text-lg font-semibold text-greyscale-900"
            >
              {DIMENSION_LABELS[dimension]}
              <span className="ml-2 text-sm font-normal text-greyscale-600">
                {rows.length}
              </span>
            </h2>
            <div className="overflow-x-auto rounded-lg border border-greyscale-200">
              <table className="w-full min-w-[42rem] border-collapse text-left text-sm">
                <thead className="bg-greyscale-50 text-greyscale-700">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Id
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Display
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Spellings
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Abbreviations
                    </th>
                    {canEdit ? (
                      <th scope="col" className="px-3 py-2 font-medium">
                        <span className="sr-only">Actions</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((unit) => (
                    <UnitRow
                      key={unit.id}
                      unit={unit}
                      canEdit={canEdit}
                      onUpsert={onUpsertUnit ? upsert.run : undefined}
                      onRetire={onRetireUnit ? retire.run : undefined}
                      isBusy={upsert.isPending || retire.isPending}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </article>
  );
}

interface UnitRowProps {
  unit: MeasureUnitRow;
  canEdit: boolean;
  onUpsert?: MutationAction<[UpsertUnitInput]>;
  onRetire?: MutationAction<[string]>;
  isBusy: boolean;
}

function UnitRow({
  unit,
  canEdit,
  onUpsert,
  onRetire,
  isBusy,
}: UnitRowProps): ReactNode {
  const options = aliasOptions(unit);
  const currentDisplay = preferredDisplay(unit);
  const isRetired = unit.status === "DEPRECATED";

  async function saveDisplay(next: string) {
    if (!onUpsert || next === currentDisplay) return;
    await onUpsert({
      id: unit.id,
      dimension: unit.dimension,
      display: next,
      aliases: unit.aliases,
      caseSensitiveAliases: unit.caseSensitiveAliases,
      abbreviations: unit.abbreviations,
    });
  }

  return (
    <tr
      className={`border-t border-greyscale-200 align-top ${
        isRetired ? "bg-greyscale-50 text-greyscale-500" : ""
      }`}
    >
      <td className="px-3 py-2 font-mono text-greyscale-900">
        {unit.id}
        {unit.builtin ? (
          <span className="ml-2 text-xs font-sans text-greyscale-500">
            builtin
          </span>
        ) : null}
        {isRetired ? (
          <span className="ml-2 text-xs font-sans text-greyscale-500">
            retired
          </span>
        ) : null}
      </td>
      <td className="px-3 py-2">
        {canEdit && onUpsert && !isRetired ? (
          <select
            className="max-w-[12rem] rounded border border-greyscale-300 bg-white px-2 py-1 font-mono text-greyscale-800"
            value={currentDisplay}
            disabled={isBusy}
            aria-label={`Display for ${unit.id}`}
            onChange={(event) => {
              void saveDisplay(event.target.value);
            }}
          >
            {options.map((alias) => (
              <option key={alias} value={alias}>
                {alias}
              </option>
            ))}
            {!options.includes(currentDisplay) ? (
              <option value={currentDisplay}>{currentDisplay}</option>
            ) : null}
          </select>
        ) : (
          <span className="font-mono text-greyscale-800">{currentDisplay}</span>
        )}
      </td>
      <td className="px-3 py-2 text-greyscale-800">
        {[
          ...unit.aliases,
          ...unit.caseSensitiveAliases.map(
            (alias) => `${alias} (case-sensitive)`
          ),
        ].join(", ")}
      </td>
      <td className="px-3 py-2 font-mono text-greyscale-700">
        {unit.abbreviations.join(", ") || "—"}
      </td>
      {canEdit ? (
        <td className="px-3 py-2 text-right">
          {!isRetired && onRetire ? (
            <ConfirmDialog
              trigger={
                <Button type="button" variant="ghost" size="sm" disabled={isBusy}>
                  Retire
                </Button>
              }
              title={`Retire ${unit.id}?`}
              description="Matching lines will be reparsed without this unit. You can still show retired units with the checkbox above."
              confirmLabel="Retire unit"
              onConfirm={() => onRetire(unit.id)}
            />
          ) : null}
        </td>
      ) : null}
    </tr>
  );
}

interface AddUnitDialogProps {
  onSave: MutationAction<[UpsertUnitInput]>;
}

function AddUnitDialog({ onSave }: AddUnitDialogProps): ReactNode {
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [dimension, setDimension] = useState<UnitDimension>("COUNT");
  const [aliasesText, setAliasesText] = useState("");
  const [abbreviationsText, setAbbreviationsText] = useState("");
  const [display, setDisplay] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const aliases = splitSpellings(aliasesText);
  const abbreviations = splitSpellings(abbreviationsText);
  const displayChoices = [
    ...new Set([
      ...aliases,
      ...(display.trim() ? [display.trim()] : []),
    ]),
  ];

  function reset() {
    setId("");
    setDimension("COUNT");
    setAliasesText("");
    setAbbreviationsText("");
    setDisplay("");
    setLocalError(null);
  }

  async function handleSave() {
    setLocalError(null);
    if (!/^[a-z][a-z0-9_]*$/.test(id.trim())) {
      setLocalError(
        "Id must start with a letter and use lowercase letters, digits, and underscores"
      );
      return;
    }
    if (aliases.length === 0) {
      setLocalError("Add at least one spelling");
      return;
    }
    setIsPending(true);
    try {
      const result = await onSave({
        id: id.trim(),
        dimension,
        display: display.trim() || aliases[0] || null,
        aliases,
        abbreviations,
      });
      if (!result.success) {
        setLocalError(result.message);
        return;
      }
      reset();
      setOpen(false);
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Button type="button" onClick={() => setOpen(true)}>
        Add unit
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add unit</DialogTitle>
          <DialogDescription>
            New spellings reparse matching lines so the grammar recognizes them.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="unit-id">Id</Label>
            <Input
              id="unit-id"
              value={id}
              onChange={(event) => setId(event.target.value)}
              placeholder="e.g. pat"
              className="font-mono"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="unit-dimension">Dimension</Label>
            <select
              id="unit-dimension"
              className="rounded border border-greyscale-300 px-2 py-2"
              value={dimension}
              onChange={(event) =>
                setDimension(event.target.value as UnitDimension)
              }
            >
              {DIMENSION_ORDER.map((value) => (
                <option key={value} value={value}>
                  {DIMENSION_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="unit-aliases">Spellings</Label>
            <Input
              id="unit-aliases"
              value={aliasesText}
              onChange={(event) => setAliasesText(event.target.value)}
              placeholder="pat, pats"
            />
            <p className="text-xs text-greyscale-500">
              Comma-separated singular and plural forms.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="unit-abbreviations">Abbreviations</Label>
            <Input
              id="unit-abbreviations"
              value={abbreviationsText}
              onChange={(event) => setAbbreviationsText(event.target.value)}
              placeholder="optional"
              className="font-mono"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="unit-display">Display</Label>
            <select
              id="unit-display"
              className="rounded border border-greyscale-300 px-2 py-2 font-mono"
              value={display || aliases[0] || ""}
              onChange={(event) => setDisplay(event.target.value)}
              disabled={displayChoices.length === 0}
            >
              {displayChoices.length === 0 ? (
                <option value="">Add spellings first</option>
              ) : (
                displayChoices.map((choice) => (
                  <option key={choice} value={choice}>
                    {choice}
                  </option>
                ))
              )}
            </select>
          </div>
          <InlineError message={localError} />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isPending}
            onClick={() => {
              void handleSave();
            }}
          >
            {isPending ? "Saving…" : "Save unit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
