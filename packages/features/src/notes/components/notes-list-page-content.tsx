
import { NoteStatusBadge, getNoteStatusLabel } from "./note-status-badge";

import type { ReactNode } from "react";

import {
  Badge,
  Placeholder,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from "@peas/components";
import { ArrowDown, ArrowUp, ArrowUpDown, StickyNote } from "lucide-react";

import { AppLink, buildHref, useAppNavigation } from "../../app-navigation";
import { PageLinks, SearchForm, formatDate } from "../../shared";
import {
  NOTE_STATUS_OPTIONS,
  type NoteListItem,
  type NoteSortDirection,
  type NoteSortField,
  type NotesFilters,
  type NotesPageData,
} from "../types";
import {
  formatUnknownLinePercent,
  unknownLinePercent,
} from "../unknown-line-percent";

const NOTES_PATH = "/notes";

const DEFAULT_SORT: NoteSortField = "imported";
const DEFAULT_DIRECTION: NoteSortDirection = "desc";

interface NotesListPageContentProps {
  data: NotesPageData;
  filters: NotesFilters;
}

export function NotesListPageContent({
  data,
  filters,
}: NotesListPageContentProps): ReactNode {
  const { push } = useAppNavigation();
  const currentParams = {
    status: filters.status,
    q: filters.query,
    sort: filters.sort,
    dir: filters.direction,
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <StatusFilter filters={filters} />
        <SearchForm
          key={filters.query ?? ""}
          id="notes-search"
          label="Search titles"
          defaultValue={filters.query}
          placeholder="e.g. lemon bars"
          onSearch={(query) =>
            push(buildHref(NOTES_PATH, currentParams, { q: query, page: null }))
          }
        />
      </div>

      <p className="text-sm text-greyscale-600" aria-live="polite">
        {data.total} {data.total === 1 ? "note" : "notes"}
      </p>

      {data.items.length === 0 ? (
        <Placeholder
          label="No notes match these filters yet."
          icon={<StickyNote />}
        />
      ) : (
        <NotesTable notes={data.items} filters={filters} />
      )}

      <PageLinks
        label="Notes pagination"
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        getHref={(page) => buildHref(NOTES_PATH, currentParams, { page })}
      />
    </div>
  );
}

function StatusFilter({ filters }: { filters: NotesFilters }): ReactNode {
  const options: { label: string; status?: NotesFilters["status"] }[] = [
    { label: "All" },
    ...NOTE_STATUS_OPTIONS.map((status) => ({
      label: getNoteStatusLabel(status),
      status,
    })),
  ];

  return (
    <nav aria-label="Filter notes by status">
      <ul className="flex flex-wrap gap-2">
        {options.map((option) => {
          const isActive = filters.status === option.status;
          return (
            <li key={option.label}>
              <AppLink
                href={buildHref(NOTES_PATH, {
                  status: option.status,
                  q: filters.query,
                  sort: filters.sort,
                  dir: filters.direction,
                })}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition-colors",
                  isActive
                    ? "border-primary bg-primary text-primary-foreground"
                    : "hover:bg-accent"
                )}
              >
                {option.label}
              </AppLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function NotesTable({
  notes,
  filters,
}: {
  notes: NoteListItem[];
  filters: NotesFilters;
}): ReactNode {
  const sort = filters.sort ?? DEFAULT_SORT;
  const direction = filters.direction ?? DEFAULT_DIRECTION;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-16">
            <span className="sr-only">Image</span>
          </TableHead>
          <SortableHead
            field="title"
            label="Title"
            filters={filters}
            activeSort={sort}
            activeDirection={direction}
          />
          <SortableHead
            field="status"
            label="Status"
            filters={filters}
            activeSort={sort}
            activeDirection={direction}
          />
          <SortableHead
            field="ingredients"
            label="Ingredients"
            filters={filters}
            activeSort={sort}
            activeDirection={direction}
            align="right"
          />
          <SortableHead
            field="instructions"
            label="Instructions"
            filters={filters}
            activeSort={sort}
            activeDirection={direction}
            align="right"
          />
          <SortableHead
            field="unknowns"
            label="Unknown %"
            filters={filters}
            activeSort={sort}
            activeDirection={direction}
            align="right"
          />
          <SortableHead
            field="notebook"
            label="Notebook"
            filters={filters}
            activeSort={sort}
            activeDirection={direction}
          />
          <SortableHead
            field="imported"
            label="Imported"
            filters={filters}
            activeSort={sort}
            activeDirection={direction}
          />
        </TableRow>
      </TableHeader>
      <TableBody>
        {notes.map((note) => (
          <TableRow key={note.id}>
            <TableCell>
              {note.thumbnailUrl ? (
                <img
                  src={note.thumbnailUrl}
                  alt=""
                  loading="lazy"
                  width={48}
                  height={48}
                  className="h-12 w-12 rounded object-cover"
                />
              ) : (
                <div
                  className="h-12 w-12 rounded bg-greyscale-100"
                  aria-hidden="true"
                />
              )}
            </TableCell>
            <TableCell className="font-medium">
              <AppLink
                href={`${NOTES_PATH}/${note.id}`}
                className="hover:underline"
              >
                {note.title || "Untitled note"}
              </AppLink>
              {note.recipeId ? (
                <Badge variant="secondary" className="ml-2">
                  Recipe
                </Badge>
              ) : null}
            </TableCell>
            <TableCell>
              <NoteStatusBadge
                status={note.status}
                duplicateConfidence={note.duplicateConfidence}
              />
            </TableCell>
            <TableCell className="text-right">
              {note.ingredientLineCount}
            </TableCell>
            <TableCell className="text-right">
              {note.instructionLineCount}
            </TableCell>
            <UnknownPercentCell note={note} />
            <TableCell>{note.notebook ?? ""}</TableCell>
            <TableCell>{formatDate(note.createdAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function UnknownPercentCell({ note }: { note: NoteListItem }): ReactNode {
  const percent = unknownLinePercent(
    note.parsedUnknownCount,
    note.ingredientLineCount,
    note.instructionLineCount
  );
  return (
    <TableCell
      className={cn(
        "text-right tabular-nums",
        percent !== null &&
          percent > 0 &&
          "font-semibold text-warning-700"
      )}
      title={
        percent === null
          ? undefined
          : `${note.parsedUnknownCount} ingredient ${note.parsedUnknownCount === 1 ? "line" : "lines"} with unknowns of ${note.ingredientLineCount + note.instructionLineCount} total rows`
      }
    >
      {formatUnknownLinePercent(percent)}
    </TableCell>
  );
}

function SortableHead({
  field,
  label,
  filters,
  activeSort,
  activeDirection,
  align = "left",
}: {
  field: NoteSortField;
  label: string;
  filters: NotesFilters;
  activeSort: NoteSortField;
  activeDirection: NoteSortDirection;
  align?: "left" | "right";
}): ReactNode {
  const isActive = activeSort === field;
  const nextDirection: NoteSortDirection = isActive
    ? activeDirection === "asc"
      ? "desc"
      : "asc"
    : field === "imported" ||
        field === "ingredients" ||
        field === "instructions" ||
        field === "unknowns"
      ? "desc"
      : "asc";

  const href = buildHref(
    NOTES_PATH,
    {
      status: filters.status,
      q: filters.query,
      sort: filters.sort,
      dir: filters.direction,
    },
    {
      sort: field === DEFAULT_SORT ? null : field,
      dir:
        field === DEFAULT_SORT && nextDirection === DEFAULT_DIRECTION
          ? null
          : nextDirection,
      page: null,
    }
  );

  const Icon = !isActive
    ? ArrowUpDown
    : activeDirection === "asc"
      ? ArrowUp
      : ArrowDown;

  return (
    <TableHead
      className={cn(align === "right" && "text-right")}
      aria-sort={
        isActive
          ? activeDirection === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <AppLink
        href={href}
        className={cn(
          "inline-flex items-center gap-1 font-medium hover:text-greyscale-900",
          align === "right" && "flex-row-reverse",
          isActive ? "text-greyscale-900" : "text-muted-foreground"
        )}
      >
        {label}
        <Icon className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
        <span className="sr-only">
          {isActive
            ? `Sorted ${activeDirection === "asc" ? "ascending" : "descending"}, activate to reverse`
            : "Activate to sort"}
        </span>
      </AppLink>
    </TableHead>
  );
}
