
import type { ReactNode } from "react";

import { cn } from "@peas/components";

import { AppLink } from "../app-navigation";

export const KNOWLEDGE_SECTIONS = [
  { key: "queue", label: "Review queue", href: "/teach" },
  { key: "lexicon", label: "Lexicon", href: "/teach/lexicon" },
  { key: "structure", label: "Structure", href: "/teach/structure" },
  { key: "health", label: "Health", href: "/teach/health" },
  { key: "parsing", label: "Parsing", href: "/teach/parsing" },
  { key: "units", label: "Units", href: "/teach/units" },
  { key: "glossary", label: "Glossary", href: "/teach/glossary" },
] as const;

export type KnowledgeSection = (typeof KNOWLEDGE_SECTIONS)[number]["key"];

/**
 * Which Knowledge tab a path belongs to.
 *
 * @example
 * knowledgeSectionFor("/teach/0193...") // "queue"
 * knowledgeSectionFor("/teach/lexicon") // "lexicon"
 */
export function knowledgeSectionFor(pathname: string): KnowledgeSection {
  if (pathname.startsWith("/teach/lexicon") || pathname.startsWith("/lexicon"))
    return "lexicon";
  if (pathname.startsWith("/teach/health")) return "health";
  if (pathname.startsWith("/teach/structure")) return "structure";
  if (pathname.startsWith("/teach/parsing")) return "parsing";
  if (pathname.startsWith("/teach/units")) return "units";
  if (pathname.startsWith("/teach/glossary")) return "glossary";
  return "queue";
}

/**
 * The Knowledge section's tabs: the review queue (Teach Peas), the lexicon, structure review, corpus health, parsing guide, and the glossary.
 *
 * @example
 * <KnowledgeTabs active="lexicon" />
 */
export function KnowledgeTabs({
  active,
}: {
  active: KnowledgeSection;
}): ReactNode {
  return (
    <nav aria-label="Knowledge" className="border-b border-greyscale-200">
      <ul className="flex flex-wrap gap-6">
        {KNOWLEDGE_SECTIONS.map((section) => (
          <li key={section.key}>
            <AppLink
              href={section.href}
              aria-current={section.key === active ? "page" : undefined}
              className={cn(
                "-mb-px inline-block border-b-2 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                section.key === active
                  ? "border-primary font-medium text-greyscale-900"
                  : "border-transparent text-greyscale-600 hover:text-greyscale-900"
              )}
            >
              {section.label}
            </AppLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
