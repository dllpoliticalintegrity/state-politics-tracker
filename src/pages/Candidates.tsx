import { useCandidates, useCandidateTotals } from "@/hooks/useCandidates";
import { useRaceConfig, useStateConfig } from "@/states/StateContext";
import { isGeneralMatchup, pollRowIsCandidate, readCandidatePct, useRacePolling, useRacePolls } from "@/hooks/usePolling";
import CandidateCard, { type CandidateCardStats } from "@/components/CandidateCard";
import { raceResult, resultRank } from "@/states/results";
import { offBallotLast } from "@/lib/candidateStatus";

const DAY_MS = 24 * 60 * 60 * 1000;

export default function Candidates() {
  const { data: candidates, isLoading, error } = useCandidates();
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  const result = raceResult(stateCfg.code, race);
  const { data: totalsMap } = useCandidateTotals();
  const { data: polling } = useRacePolling();
  const { data: racePollsAll } = useRacePolls();
  const racePolls = (racePollsAll ?? []).filter((r) => isGeneralMatchup(r.matchup));

  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const ninetyDaysAgo = new Date(today.getTime() - 90 * DAY_MS)
    .toISOString()
    .slice(0, 10);

  const statsBySlug = new Map<string, CandidateCardStats>();
  for (const c of candidates ?? []) {
    const rawSeries = (racePolls ?? [])
      .filter((r) => pollRowIsCandidate(r, c))
      .map((r) => {
        const iso = (r.field_end ?? "").slice(0, 10);
        const n = Number(r.pct);
        if (!iso || iso > todayIso || !Number.isFinite(n)) return null;
        return { iso, pct: n };
      })
      .filter((x): x is { iso: string; pct: number } => x !== null)
      .sort((a, b) => a.iso.localeCompare(b.iso));
    const pollSeries = rawSeries.map((r) => r.pct);
    const avgPct = readCandidatePct(polling?.average, c.name, c.id);
    const validAvg =
      avgPct !== null && Number.isFinite(avgPct) && avgPct > 0 ? avgPct : null;

    let pollDelta: number | null = null;
    if (validAvg !== null && rawSeries.length >= 2) {
      const earlier = rawSeries.filter((r) => r.iso <= ninetyDaysAgo);
      if (earlier.length > 0) {
        const earlyMean =
          earlier.reduce((s, r) => s + r.pct, 0) / earlier.length;
        pollDelta = Math.round((validAvg - earlyMean) * 10) / 10;
      }
    }

    const totals = totalsMap?.get(c.id) ?? { raised: 0, spent: 0, cash: 0 };
    statsBySlug.set(c.slug, {
      pollPct: validAvg,
      pollDelta,
      pollSeries,
      raised: totals.raised,
    });
  }

  // Polled races list the candidates in the polling average, ranked by it;
  // races without public polling (row offices, legislative districts) list
  // everyone, ranked by money raised. Candidates who are off the ballot
  // (lost primary, withdrawn, …) rank last and render greyed out.
  const hasPollingSource = !!race.pollingSourceUrl;
  const ranked = (candidates ?? [])
    .map((c) => ({ c, stats: statsBySlug.get(c.slug)! }))
    .filter((x) => !hasPollingSource || resultRank(result, x.c.slug) !== null || (x.stats?.pollPct !== null && x.stats?.pollPct !== undefined))
    .sort(
      (a, b) =>
        offBallotLast(a.c, b.c) ||
        (resultRank(result, b.c.slug) ?? -1) - (resultRank(result, a.c.slug) ?? -1) ||
        (b.stats?.pollPct ?? -1) - (a.stats?.pollPct ?? -1) ||
        (b.stats?.raised ?? 0) - (a.stats?.raised ?? 0),
    );

  return (
    <div className="min-h-[80vh]">
      <section className="container pt-12 pb-6 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {`${race.generalDate.slice(0, 4)} ${stateCfg.name} ${race.title}'s race`}
        </p>
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
          The candidates
        </h1>
        <p className="text-base text-muted-foreground">
          {result ? (Object.keys(result.shares).length ? "Ranked by share of the vote." : "Winners first, then by total raised.") : hasPollingSource ? "Ranked by polling average, then by total raised." : "Ranked by total raised."}
        </p>
      </section>

      <section className="container pb-16">
        {isLoading && (
          <div className="text-sm text-muted-foreground py-10 text-center">
            Loading candidates…
          </div>
        )}
        {error && (
          <div className="text-sm text-destructive py-10 text-center">
            Something went wrong loading candidates. Try refreshing.
          </div>
        )}
        {!isLoading && !error && ranked.length === 0 && (
          <div className="text-sm text-muted-foreground py-10 text-center">
            No candidates yet.
          </div>
        )}
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
          {ranked.map(({ c, stats }, idx) => (
            <CandidateCard key={c.slug} candidate={c} stats={stats} rank={idx + 1} />
          ))}
        </div>
      </section>
    </div>
  );
}
