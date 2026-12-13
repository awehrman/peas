
import { RankedList, StatCard, StatTile, formatCount } from "./stat-charts";

import type { ReactNode } from "react";

import { AppLink } from "../../app-navigation";
import { formatDate } from "../../shared";
import type { CorpusAnalytics } from "../types";

/**
 * Ingredient usage across notes: settled mentions, ingredients with and without mentions, most-used ingredients counting kinds and parts, rare ingredients, and how ingredients are prepared and described. The most-used list by direct lines is the dashboard's "Most-used ingredients" card.
 *
 * @example
 * <CorpusAnalyticsSection analytics={data.corpusAnalytics} />
 */
export function CorpusAnalyticsSection({
  analytics,
}: {
  analytics: CorpusAnalytics;
}): ReactNode {
  return (
    <section aria-labelledby="corpus-analytics" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="corpus-analytics"
          className="text-lg font-semibold text-greyscale-900"
        >
          Ingredient usage
        </h2>
        <p className="text-xs text-muted-foreground">
          Updated {formatDate(analytics.computedAt)}
          {analytics.isStale ? "; refreshing in the background" : ""}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Settled mentions"
          value={analytics.settledMentions}
          detail="Resolved or verified on a line"
        />
        <StatTile
          label="Ingredients mentioned"
          value={analytics.conceptsWithMentions}
          detail="In at least one note"
        />
        <StatTile
          label="Rare ingredients"
          value={analytics.rareConceptCount}
          detail="In one or two notes"
        />
        <StatTile
          label="Approved, unused"
          value={analytics.unusedVerifiedConcepts}
          detail="Approved ingredients not in any note"
        />
      </div>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Including kinds and parts"
          description="Mentions of an ingredient plus its more specific kinds and parts"
        >
          <RankedList
            label="Most-used ingredients including kinds and parts"
            unit={["mention", "mentions"]}
            emptyLabel="No settled mentions yet."
            items={analytics.topExpanded.map((rank) => ({
              key: rank.concept.id,
              label: `${rank.concept.canonicalName} (${formatCount(rank.directMentions)} directly)`,
              count: rank.expandedMentions,
              href: `/ingredients?id=${encodeURIComponent(rank.concept.id)}`,
            }))}
          />
        </StatCard>
        <StatCard
          title="Rare ingredients"
          description="Mentioned in one or two notes"
        >
          {analytics.rare.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No rare ingredients yet.
            </p>
          ) : (
            <ul
              aria-label="Rare ingredients"
              className="flex flex-col gap-1.5 text-sm"
            >
              {analytics.rare.map((rank) => (
                <li
                  key={rank.concept.id}
                  className="flex items-baseline justify-between gap-3"
                >
                  <AppLink
                    href={`/ingredients?id=${encodeURIComponent(rank.concept.id)}`}
                    className="truncate hover:underline"
                  >
                    {rank.concept.canonicalName}
                  </AppLink>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatCount(rank.directNotes)}{" "}
                    {rank.directNotes === 1 ? "note" : "notes"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </StatCard>
        <StatCard
          title="Preparations"
          description="How ingredient lines are prepared"
        >
          <RankedList
            label="Preparations"
            unit={["mention", "mentions"]}
            emptyLabel="No preparations recorded yet."
            items={analytics.preparations.map((row) => ({
              key: row.preparationKey,
              label: `${row.label} (${formatCount(row.concepts)} ${row.concepts === 1 ? "ingredient" : "ingredients"})`,
              count: row.mentions,
            }))}
          />
        </StatCard>
        <StatCard
          title="Properties"
          description="Attributes on resolved ingredient mentions"
        >
          <RankedList
            label="Properties"
            unit={["mention", "mentions"]}
            emptyLabel="No properties recorded yet."
            items={analytics.attributes.map((row) => ({
              key: `${row.definitionKey}:${row.valueKey}`,
              label: `${row.definitionName}: ${row.label}`,
              count: row.mentions,
            }))}
          />
        </StatCard>
      </div>
    </section>
  );
}
