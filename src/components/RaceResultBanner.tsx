// Who won a decided race, above its dashboard, with the state's own results linked.
import { Fragment } from "react";
import { Link } from "react-router-dom";
import ResultsSource from "@/components/ResultsSource";
import type { TxCandidate } from "@/hooks/useCandidates";
import { partyLabel } from "@/lib/finance";
import { useRaceBase } from "@/states/StateContext";
import type { RaceResult } from "@/states/results";

const listNames = (names: string[]) =>
  names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export default function RaceResultBanner({ result, candidates }: { result: RaceResult; candidates: TxCandidate[] }) {
  const base = useRaceBase();
  const find = (slugs: string[]) => slugs.flatMap((slug) => candidates.find((c) => c.slug === slug) ?? []);
  const winners: { name: string; party: string | null; slug?: string }[] = [...find(result.winners), ...result.unlisted];
  if (!winners.length) return null;
  const share = (slug?: string) => (slug === undefined ? undefined : result.shares[slug]);
  const losers = find(result.losers).sort((a, b) => (share(b.slug) ?? 0) - (share(a.slug) ?? 0));

  return (
    <section aria-label="Election result" className="rounded-lg border bg-card p-4 md:p-5 space-y-1">
      <p className="font-display text-xl md:text-2xl font-semibold text-balance">
        {winners.map((w, i) => (
          <Fragment key={w.name}>
            {i > 0 && (i === winners.length - 1 ? " and " : ", ")}
            {w.slug ? <Link to={`${base}/candidates/${w.slug}`} className="hover:underline">{w.name}</Link> : w.name}
          </Fragment>
        ))}{" "}
        won
      </p>
      {winners.length === 1 ? (
        <WinnerLine winner={winners[0]} share={share(winners[0].slug)} losers={losers} loserShare={share(losers[0]?.slug)} />
      ) : (
        winners.map((w) => (
          <p key={w.name} className="text-sm text-muted-foreground">
            {w.name}: {partyLabel(w.party)}
            {share(w.slug) !== undefined && <>, <span className="font-semibold text-foreground tabular-nums">{share(w.slug)!.toFixed(1)}%</span></>}
          </p>
        ))
      )}
      {result.note && <p className="text-sm text-muted-foreground">{result.note}</p>}
      <ResultsSource name={result.sourceName} url={result.sourceUrl} />
    </section>
  );
}

function WinnerLine({ winner, share, losers, loserShare }: {
  winner: { party: string | null }; share?: number; losers: TxCandidate[]; loserShare?: number;
}) {
  return (
    <p className="text-sm text-muted-foreground">
      {partyLabel(winner.party)}
      {share !== undefined ? (
        <>
          , with <span className="font-semibold text-foreground tabular-nums">{share.toFixed(1)}%</span> of the vote
          {losers[0] && loserShare !== undefined && (
            <> to {losers[0].name}’s <span className="tabular-nums">{loserShare.toFixed(1)}%</span></>
          )}
        </>
      ) : (
        losers.length > 0 && <>, over {listNames(losers.map((c) => c.name))}</>
      )}
    </p>
  );
}
