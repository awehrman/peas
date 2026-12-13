
import type { ConceptRef, SearchConcepts } from "./types";

import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";

import { Badge, Input, Label, cn } from "@peas/components";
import { X } from "lucide-react";

const SEARCH_DEBOUNCE_MS = 250;

type PickerChoice =
  | { kind: "existing"; option: ConceptRef }
  | { kind: "create"; name: string };

interface ConceptPickerProps {
  label: string;
  value: ConceptRef | null;
  onChange: (value: ConceptRef | null) => void;
  onSearch: SearchConcepts;
  placeholder?: string;
  /** Seeds the search field (e.g. the selected phrase) until the user picks a value. */
  initialQuery?: string;
  /**
   * When set, typing a name that is not an exact match offers creating that food
   * in the same list (used for related-food on CREATE_CONCEPT).
   */
  allowCreate?: boolean;
  /** Selected “create this name” choice; mutually exclusive with `value`. */
  createName?: string | null;
  onCreateNameChange?: (name: string | null) => void;
  /**
   * Live typed text while the field is focused (so Save can use it before blur
   * commits a create selection).
   */
  onDraftNameChange?: (name: string) => void;
  createOptionLabel?: (name: string) => string;
}

/**
 * Searchable combobox for one ingredient (names and FOOD lexicon entries).
 * With `allowCreate`, the same field can pick an existing ingredient or create a new one.
 *
 * @example
 * <ConceptPicker label="Ingredient" value={concept} onChange={setConcept} onSearch={searchConcepts} />
 * <ConceptPicker label="Related ingredient" value={related} onChange={setRelated} createName={createName} onCreateNameChange={setCreateName} onDraftNameChange={setDraft} allowCreate onSearch={searchConcepts} />
 */
export function ConceptPicker({
  label,
  value,
  onChange,
  onSearch,
  placeholder = "Search ingredients",
  initialQuery = "",
  allowCreate = false,
  createName = null,
  onCreateNameChange,
  onDraftNameChange,
  createOptionLabel = (name) => `Create “${name}”`,
}: ConceptPickerProps): ReactNode {
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;
  const [query, setQuery] = useState(() =>
    value ? "" : initialQuery.trim()
  );
  const [searchedQuery, setSearchedQuery] = useState("");
  const [results, setResults] = useState<ConceptRef[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearchedQuery("");
      return;
    }
    let isCancelled = false;
    const timeout = setTimeout(() => {
      onSearch(trimmed)
        .then((options) => {
          if (isCancelled) return;
          setResults(options);
          setSearchedQuery(trimmed);
          setActiveIndex(0);
          setIsOpen(true);
        })
        .catch(() => {
          if (!isCancelled) {
            setResults([]);
            setSearchedQuery(trimmed);
          }
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      isCancelled = true;
      clearTimeout(timeout);
    };
  }, [query, onSearch]);

  const lowerQuery = searchedQuery.toLowerCase();
  const exactMatch = results.find(
    (option) => option.canonicalName.toLowerCase() === lowerQuery
  );
  const canCreate =
    allowCreate &&
    Boolean(onCreateNameChange) &&
    searchedQuery !== "" &&
    searchedQuery === query.trim() &&
    !exactMatch;
  const choices: PickerChoice[] = [
    ...results.map((option) => ({ kind: "existing" as const, option })),
    ...(canCreate ? [{ kind: "create" as const, name: searchedQuery }] : []),
  ];

  function setDraft(next: string) {
    setQuery(next);
    onDraftNameChange?.(next);
  }

  function chooseExisting(option: ConceptRef) {
    onChange(option);
    onCreateNameChange?.(null);
    setDraft("");
    setSearchedQuery("");
    setResults([]);
    setIsOpen(false);
  }

  function chooseCreate(name: string) {
    const trimmed = name.trim();
    if (!trimmed || !onCreateNameChange) return;
    onChange(null);
    onCreateNameChange(trimmed);
    setDraft("");
    setSearchedQuery("");
    setResults([]);
    setIsOpen(false);
  }

  function pick(choice: PickerChoice) {
    if (choice.kind === "existing") chooseExisting(choice.option);
    else chooseCreate(choice.name);
  }

  function commitTypedQuery() {
    if (!allowCreate || !onCreateNameChange) return;
    const trimmed = query.trim();
    if (!trimmed) return;
    const exact = results.find(
      (option) => option.canonicalName.toLowerCase() === trimmed.toLowerCase()
    );
    if (exact) chooseExisting(exact);
    else chooseCreate(trimmed);
  }

  function clear() {
    onChange(null);
    onCreateNameChange?.(null);
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setIsOpen(false);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (isOpen && choices.length > 0) {
        const choice = choices[activeIndex];
        if (choice) pick(choice);
        return;
      }
      commitTypedQuery();
      return;
    }
    if (!isOpen || choices.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % choices.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + choices.length) % choices.length);
    }
  }

  const choiceId = (choice: PickerChoice) =>
    `${listboxId}-${choice.kind === "existing" ? choice.option.id : "create"}`;
  const activeChoice = choices[activeIndex];
  const showResults = isOpen && choices.length > 0;
  const selectedLabel = value?.canonicalName ?? createName ?? null;

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={inputId}>{label}</Label>
      {selectedLabel ? (
        <div>
          <Badge variant="secondary" className="gap-1 pr-1">
            {createName && !value ? `New: ${createName}` : selectedLabel}
            <button
              type="button"
              aria-label={`Clear ${label.toLowerCase()} (${selectedLabel})`}
              className="rounded-sm p-0.5 hover:bg-greyscale-200"
              onClick={clear}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </Badge>
        </div>
      ) : (
        <div className="relative">
          <Input
            id={inputId}
            role="combobox"
            aria-expanded={showResults}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              showResults && activeChoice ? choiceId(activeChoice) : undefined
            }
            value={query}
            placeholder={
              allowCreate ? "Search or type a new ingredient" : placeholder
            }
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              setIsOpen(false);
              window.setTimeout(() => {
                if (query.trim()) commitTypedQuery();
              }, 0);
            }}
            onFocus={() => setIsOpen(choices.length > 0)}
          />
          <ul
            id={listboxId}
            role="listbox"
            aria-label={`${label} suggestions`}
            className={cn(
              "absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md",
              !showResults && "hidden"
            )}
          >
            {choices.map((choice, index) => (
              <li
                key={choiceId(choice)}
                id={choiceId(choice)}
                role="option"
                aria-selected={index === activeIndex}
                className={cn(
                  "cursor-pointer rounded-sm px-2 py-1 text-sm",
                  choice.kind === "create" && "text-primary-700",
                  index === activeIndex && "bg-accent text-accent-foreground"
                )}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(choice);
                }}
              >
                {choice.kind === "existing" ? (
                  <>
                    {choice.option.canonicalName}
                    {choice.option.status === "PROPOSED" ? (
                      <span className="ml-2 text-xs text-greyscale-600">
                        (proposed)
                      </span>
                    ) : null}
                  </>
                ) : (
                  createOptionLabel(choice.name)
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
