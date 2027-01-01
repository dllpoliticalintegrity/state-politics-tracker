// Who won a decided race, above its dashboard, with the state's own results linked.
import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import type { TxCandidate } from "@/hooks/useCandidates";
import { partyLabel } from "@/lib/finance";
import { useRaceBase } from "@/states/StateContext";
import type { RaceResult } from "@/states/results";

export default function RaceResultBanner({ result, candidates }: { result: RaceResult; candidates: TxCandidate[] }) {
  const base = useRaceBase();
  const winner = candidates.find((c) => c.slug === result.winner);
  if (!winner) return null;
  const runnerUp = candidates
    .filter((c) => c.slug !== result.winner && c.slug in result.shares)
    .sort((a, b) => result.shares[b.slug] - result.shares[a.slug])[0];

  return (
    <section aria-label="Election result" className="rounded-lg border bg-card p-4 md:p-5 space-y-1">
      <p className="font-display text-xl md:text-2xl font-semibold text-balance">
        <Link to={`${base}/candidates/${winner.slug}`} className="hover:underline">{winner.name}</Link> won
      </p>
      <p className="text-sm text-muted-foreground">
        {partyLabel(winner.party)}, with <span className="font-semibold text-foreground tabular-nums">{result.shares[winner.slug].toFixed(1)}%</span> of the vote
        {runnerUp && (
          <> to {runnerUp.name}’s <span className="tabular-nums">{result.shares[runnerUp.slug].toFixed(1)}%</span></>
        )}
      </p>
      <a
        href={result.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
      >
        Certified results: {result.sourceName} <ExternalLink aria-hidden="true" className="h-3 w-3" />
      </a>
    </section>
  );
}
