import { useParams, Link, Navigate } from "react-router-dom";
import { ballotLabel, inactiveLabel } from "@/lib/candidateStatus";
import { outcomeLabel, raceResult } from "@/states/results";
import { useRaceBase, useRaceConfig, useStateConfig } from "@/states/StateContext";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronRight, ExternalLink } from "lucide-react";
import {
  useCandidate,
  useContributionsSummary,
  useTopDonors,
  useTopIndustries,
  useExpenditureTotals,
  useIEForCandidate,
  useIEByCandidate,
  useCandidateLoans,
  useFundingSources,
} from "@/hooks/useCandidates";
import { FUNDING_CATEGORIES } from "@/lib/raceSummary";
import { useRacePolling, readCandidatePct } from "@/hooks/usePolling";
import CandidatePollingChart from "@/components/CandidatePollingChart";
import { candidateSocialLinks } from "@/lib/socialLinks";
import { donorKey } from "@/lib/donorNames";
import { pollingSourceLabel } from "@/states/registry";
import {
  formatCurrency,
  formatCurrencyFull,
  partyColor,
  partyLabel,
  contributorTypeLabel,
  isPartyCommittee,
} from "@/lib/finance";

export default function CandidateDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { data: candidate, isLoading: candLoading, error: candError } = useCandidate(slug);
  const { data: summaries, isLoading: summariesLoading } = useContributionsSummary(candidate?.id);
  const stateCfg = useStateConfig();
  // Top 10, plus everyone at or above the state's floor (individualDonorFloor).
  const donorFloor = stateCfg.individualDonorFloor;
  const { data: topIndividualDonors } = useTopDonors(candidate?.id, donorFloor ? 500 : 10, "individual");
  const [indPage, setIndPage] = useState(0);
  const { data: topPacDonors } = useTopDonors(candidate?.id, 500, "pac");
  const [pacPage, setPacPage] = useState(0);
  const PAC_PAGE_SIZE = 10;
  const { data: topIndustries } = useTopIndustries(candidate?.id, 10);
  const { data: loans } = useCandidateLoans(candidate?.id, candidate?.name, 10);
  const { data: expn } = useExpenditureTotals(candidate?.id);
  const { data: ieRows } = useIEForCandidate(candidate?.id, 10);
  const { data: ieByCand } = useIEByCandidate();
  const { data: polling } = useRacePolling();
  const { data: funding } = useFundingSources();
  const race = useRaceConfig();
  const raceBase = useRaceBase();

  if (candLoading) {
    return (
      <div className="container py-20 text-sm text-muted-foreground text-center">
        Loading candidate…
      </div>
    );
  }
  if (candError || !candidate) return <Navigate to=".." replace />;

  const socialLinks = candidateSocialLinks(candidate);
  const result = raceResult(stateCfg.code, race);
  const outcome = inactiveLabel(candidate.status) ? null : outcomeLabel(result, candidate.slug);
  const share = result?.shares[candidate.slug];

  // Aggregate across cycles
  const totals = (summaries ?? []).reduce(
    (acc, s) => {
      acc.totalRaised += Number(s.total_raised ?? 0);
      acc.individual += Number(s.individual_contributions ?? 0);
      acc.pac += Number(s.entity_contributions ?? 0);
      acc.smallDollar += Number(s.small_dollar_contributions ?? 0);
      acc.smallDollarCount += Number(s.small_dollar_count ?? 0);
      acc.individualCount += Number(s.individual_donor_count ?? 0);
      acc.asOf = [acc.asOf, s.as_of].sort().reverse()[0] ?? null;
      return acc;
    },
    {
      totalRaised: 0,
      individual: 0,
      pac: 0,
      smallDollar: 0,
      smallDollarCount: 0,
      individualCount: 0,
      asOf: null as string | null,
    },
  );

  const totalSpent = expn?.totalSpent ?? 0;
  const ieForThis = (ieByCand ?? []).find((r) => r.candidate_id === candidate.id);
  const ieSupporting = Number(ieForThis?.total_supporting ?? 0);
  const ieOpposing = Number(ieForThis?.total_opposing ?? 0);

  const hasFinanceData = totals.totalRaised > 0 || totalSpent > 0;

  // Names that appear in loans — filtered out of the individual donors list
  // so that loans (Schedule B) and outright gifts (Schedule A) don't
  // double-count for self-funders / lenders.
  // Keyed by donorKey so a lender filed as "MICHAEL COX" also drops the
  // donor row the gifts are split under ("COX", "MICHAEL").
  const loanNameKeys = new Set(
    (loans ?? []).map((l) => donorKey(l.contributor_type, l.contributor_last_name, l.contributor_first_name)),
  );
  const individualDonorsFiltered = (topIndividualDonors ?? [])
    .filter((d) => !loanNameKeys.has(donorKey(d.contributor_type, d.contributor_last_name, d.contributor_first_name)))
    .filter((d, i) => i < PAC_PAGE_SIZE || (donorFloor != null && Number(d.total_amount) >= donorFloor));
  const totalLoans = (loans ?? []).reduce((s, l) => s + l.total_amount, 0);

  // Self-funded portion (excludes Schedule B "loan" rows so we don't subtract
  // loan principal from the individual-donor bar — loans aren't in the
  // individual_contributions sum to begin with).
  const selfFundedFromIndividuals = (loans ?? [])
    .filter((l) => l.source === "self")
    .reduce((s, l) => s + l.total_amount, 0);

  // Strip self-funding out of "individual contributions" so the bar reflects
  // money raised from other people.
  const individualExSelf = Math.max(0, totals.individual - selfFundedFromIndividuals);

  // Loan principal is not in totalRaised (cf_contributions_summary sums
  // contributions only; loans live in cf_loans), so the three bars share a
  // base of contributions plus loans. Dividing by totalRaised alone put a
  // self-lender far over 100% (Zach Lahn: $2.5M of loans on $1.2M raised).
  const loansOnly = (loans ?? [])
    .filter((l) => l.source === "loan")
    .reduce((s, l) => s + l.total_amount, 0);
  const sourcesBase = totals.totalRaised + loansOnly;
  const shareOf = (v: number) => (sourcesBase > 0 ? Math.round((v / sourcesBase) * 100) : 0);
  // Public financing (Clean Elections, matching funds) and party money are
  // filed as organisations' contributions, so both sit inside
  // entity_contributions. Each gets its own bar, as on the race overview's
  // Funding Sources chart, and comes out of the entity bar so nothing is
  // counted twice (Tom Tiffany: $34.6M of his $35.1M "entity" money is from
  // party committees). The race-level funding rows are the overview's own
  // query (cached); null for LPT states. Clamped so the three never exceed
  // entity_contributions if the two views were refreshed at different times.
  const fundingFor = (category: string) =>
    (funding ?? [])
      .filter((r) => r.candidate_id === candidate.id && r.category === category)
      .reduce((s, r) => s + Number(r.amount ?? 0), 0);
  const publicFinancing = Math.max(0, Math.min(totals.pac, fundingFor("public")));
  // LPT states have no funding breakdown (funding is null): their party money
  // is the party committees among the organisation donors (isPartyCommittee).
  const partyFromDonors = (topPacDonors ?? [])
    .filter((d) => isPartyCommittee(d.contributor_last_name))
    .reduce((s, d) => s + Number(d.total_amount ?? 0), 0);
  const partyMoney = Math.max(
    0,
    Math.min(totals.pac - publicFinancing, funding ? fundingFor("party") : partyFromDonors),
  );
  const entityExPublic = Math.max(0, totals.pac - publicFinancing - partyMoney);
  const indPct = shareOf(individualExSelf);
  const pacPct = shareOf(entityExPublic);
  const smallDollarPct =
    totals.totalRaised > 0
      ? Math.round((totals.smallDollar / totals.totalRaised) * 100)
      : 0;

  return (
    <div className="min-h-[80vh]">
      <div className="container py-8 space-y-6">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          <Link to={`${raceBase}/candidates`} className="hover:text-foreground">
            Candidates
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-foreground">{candidate.name}</span>
        </nav>

        {/* Header card */}
        <Card className="p-6">
          <div className="flex flex-col md:flex-row md:items-start gap-6">
            {candidate.photo_url ? (
              <img
                src={candidate.photo_url_large ?? candidate.photo_url}
                alt={candidate.name}
                className="w-28 h-28 md:w-32 md:h-32 rounded-full object-cover shrink-0 border-[3px]"
                style={{ borderColor: partyColor(candidate.party) }}
              />
            ) : (
              <div
                className="w-28 h-28 md:w-32 md:h-32 rounded-full flex items-center justify-center font-display text-3xl shrink-0 border-[3px] bg-muted"
                style={{ borderColor: partyColor(candidate.party) }}
              >
                {candidate.name
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean)
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="text-[11px] font-semibold px-1.5 py-0.5 rounded-sm"
                  style={{ backgroundColor: partyColor(candidate.party), color: "white" }}
                >
                  {candidate.party ?? "—"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {partyLabel(candidate.party)}
                </span>
                {inactiveLabel(candidate.status) && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-muted text-muted-foreground border">
                    {inactiveLabel(candidate.status)}
                  </span>
                )}
                {outcome && (
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-sm border font-semibold ${
                      outcome === "Won"
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {outcome}
                    {share !== undefined && <> · <span className="tabular-nums">{share.toFixed(1)}%</span> of the vote</>}
                  </span>
                )}
                {!outcome && ballotLabel(candidate.status) && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-primary/10 text-primary border border-primary/30 font-semibold">
                    {ballotLabel(candidate.status)}
                  </span>
                )}
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
                {candidate.name}
              </h1>
              {candidate.title && (
                <p className="text-sm text-muted-foreground">{candidate.title}</p>
              )}
              {candidate.committee_name && (
                <p className="text-xs text-muted-foreground">
                  Committee: {candidate.committee_name}
                </p>
              )}
              {candidate.bio && (
                <p className="text-sm text-muted-foreground max-w-2xl pt-2">{candidate.bio}</p>
              )}
              {socialLinks.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs">
                  {socialLinks.map((l) => (
                    <li key={l.key}>
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full flex-wrap items-center gap-1 text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
                      >
                        <span className="font-semibold">{l.label}</span>
                        <span className="font-mono">{l.handle}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-wrap gap-4 md:gap-6">
              {(() => {
                const pct = readCandidatePct(polling?.average, candidate.name, candidate.id);
                return <Stat label="Poll average" value={pct !== null ? `${pct}%` : "—"} />;
              })()}
              <Stat
                label="Raised"
                value={summariesLoading ? "…" : totals.totalRaised > 0 ? formatCurrency(totals.totalRaised) : "No data yet"}
              />
            </div>
          </div>
          {totals.asOf && (
            <div className="text-xs text-muted-foreground mt-4">
              Data as of {new Date(totals.asOf).toLocaleDateString()}
            </div>
          )}
        </Card>

        {/* Per-candidate polling trajectory (polled races only). This used to
            test candidate.office === "GOVERNOR" — a Texas-site leftover that
            never matches the hub's lowercase offices, so it never rendered. */}
        {!!race.pollingSourceUrl && (
        <Card className="p-6">
          <div className="flex items-baseline justify-between mb-4 flex-wrap gap-2">
            <h2 className="font-display text-xl font-semibold">Polling history</h2>
            <span className="text-xs text-muted-foreground">Source: {pollingSourceLabel(race)} average</span>
          </div>
          <CandidatePollingChart
            candidate={{ id: candidate.id, slug: candidate.slug, name: candidate.name, party: candidate.party }}
          />
        </Card>
        )}

        {!hasFinanceData && (
          <Card className="p-8 border-dashed">
            <p className="text-sm text-muted-foreground text-center">
              No filings yet for this candidate. Data will appear after the next sync.
            </p>
          </Card>
        )}

        {hasFinanceData && (
          <>
            {/* Finance overview */}
            <div className="grid grid-cols-2 gap-3">
              <FinanceStat label="Total raised" value={formatCurrency(totals.totalRaised)} />
              <FinanceStat
                label="Small donors"
                value={`${smallDollarPct}%`}
                sub={`${totals.smallDollarCount.toLocaleString()} gifts under $200`}
              />
            </div>

            {/* Funding source breakdown */}
            <Card className="p-6 space-y-4">
              <h2 className="font-display text-xl font-semibold">Where the money comes from</h2>
              <div className="space-y-3">
                <SourceBar
                  label="Individual contributions"
                  value={individualExSelf}
                  pct={indPct}
                  color="hsl(var(--chart-5))"
                />
                {publicFinancing > 0 && (
                  <SourceBar
                    label="Public financing"
                    value={publicFinancing}
                    pct={shareOf(publicFinancing)}
                    color={PUBLIC_FINANCING_COLOR}
                  />
                )}
                {partyMoney > 0 && (
                  <SourceBar
                    label="Party committees"
                    value={partyMoney}
                    pct={shareOf(partyMoney)}
                    color={PARTY_MONEY_COLOR}
                  />
                )}
                <SourceBar
                  label="Entity contributions (PACs, firms)"
                  value={entityExPublic}
                  pct={pacPct}
                  color="hsl(var(--chart-3))"
                />
                {totalLoans > 0 && (
                  <SourceBar
                    label="Self-funded & loans"
                    value={totalLoans}
                    pct={shareOf(totalLoans)}
                    color="hsl(var(--chart-2))"
                  />
                )}
              </div>
            </Card>
          </>
        )}

        {/* Outside spending banner */}
        {(ieSupporting > 0 || ieOpposing > 0) && (
          <Card className="p-6">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold">Outside spending</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  Independent expenditures by committees targeting this candidate.
                </p>
              </div>
              <div className="flex flex-wrap gap-6">
                <div className="text-right">
                  <div className="font-mono font-semibold text-xl tabular-nums text-success">
                    {formatCurrency(ieSupporting)}
                  </div>
                  <div className="text-xs text-muted-foreground">Supporting</div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-semibold text-xl tabular-nums text-destructive">
                    {formatCurrency(ieOpposing)}
                  </div>
                  <div className="text-xs text-muted-foreground">Opposing</div>
                </div>
              </div>
            </div>
            <div className="mt-4">
              <Link
                to={`${raceBase}/money/outside-spending`}
                className="text-sm text-primary hover:underline"
              >
                All outside spending in the race →
              </Link>
            </div>
          </Card>
        )}

        {/* Top donors / PACs / employers */}
        {hasFinanceData && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 [&>*]:min-w-0">
            <Card className="p-4 md:p-6">
              <h2 className="font-display text-lg font-semibold mb-4">Top individual donors</h2>
              <div className="space-y-2">
                {individualDonorsFiltered.length === 0 && (
                  <div className="text-sm text-muted-foreground">
                    No individual donor data yet.
                  </div>
                )}
                {individualDonorsFiltered
                  .slice(indPage * PAC_PAGE_SIZE, (indPage + 1) * PAC_PAGE_SIZE)
                  .map((d, i) => (
                  <div
                    key={`ind-${d.contributor_last_name ?? ""}|${d.contributor_first_name ?? ""}|${i}`}
                    className="flex items-center justify-between text-sm border-b border-border/60 pb-2 last:border-0 gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">
                        {[d.contributor_first_name, d.contributor_last_name]
                          .filter(Boolean)
                          .join(" ") || "—"}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {d.employer ?? d.occupation ?? "—"}
                        {d.contribution_count > 1 ? ` · ${d.contribution_count} gifts` : ""}
                      </div>
                    </div>
                    <div className="font-mono font-semibold shrink-0 text-xs md:text-sm tabular-nums">
                      {formatCurrencyFull(Number(d.total_amount))}
                    </div>
                  </div>
                ))}
                {loans && loans.length > 0 && (
                  <div className="text-xs text-muted-foreground pt-1">
                    Loans listed separately →
                  </div>
                )}
              </div>
              <DonorPager page={indPage} total={individualDonorsFiltered.length} pageSize={PAC_PAGE_SIZE} setPage={setIndPage} />
            </Card>
            <Card className="p-4 md:p-6">
              <h2 className="font-display text-lg font-semibold mb-4 flex items-baseline">
                Top PAC & committee donors
                <span className="ml-auto text-xs font-sans font-normal text-muted-foreground tabular-nums">
                  {(topPacDonors ?? []).length} total
                </span>
              </h2>
              <div className="space-y-2">
                {(topPacDonors ?? []).length === 0 && (
                  <div className="text-sm text-muted-foreground">No PAC contributions yet.</div>
                )}
                {(topPacDonors ?? [])
                  .slice(pacPage * PAC_PAGE_SIZE, (pacPage + 1) * PAC_PAGE_SIZE)
                  .map((d, i) => (
                  <div
                    key={`pac-${d.contributor_last_name ?? ""}|${d.contributor_first_name ?? ""}|${i}`}
                    className="flex items-center justify-between text-sm border-b border-border/60 pb-2 last:border-0 gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">
                        {[d.contributor_first_name, d.contributor_last_name]
                          .filter(Boolean)
                          .join(" ") || "—"}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {d.contributor_type === "ENTITY" && isPartyCommittee(d.contributor_last_name)
                          ? "Party committee"
                          : contributorTypeLabel(d.contributor_type)}
                        {d.contribution_count > 1 ? ` · ${d.contribution_count} gifts` : ""}
                      </div>
                    </div>
                    <div className="font-mono font-semibold shrink-0 text-xs md:text-sm tabular-nums">
                      {formatCurrencyFull(Number(d.total_amount))}
                    </div>
                  </div>
                ))}
              </div>
              <DonorPager page={pacPage} total={(topPacDonors ?? []).length} pageSize={PAC_PAGE_SIZE} setPage={setPacPage} />
            </Card>
            <Card className="p-4 md:p-6">
              <h2 className="font-display text-lg font-semibold mb-4">Top employers</h2>
              <div className="space-y-2">
                {(topIndustries ?? []).length === 0 && (
                  <div className="text-sm text-muted-foreground">No employer data yet.</div>
                )}
                {(topIndustries ?? []).map((d, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between text-sm border-b border-border/60 pb-2 last:border-0 gap-2"
                  >
                    <div className="font-medium truncate">{d.name}</div>
                    <div className="font-mono font-semibold shrink-0 text-xs md:text-sm tabular-nums">
                      {formatCurrency(d.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            {loans && loans.length > 0 && (
              <Card className="p-4 md:p-6">
                <h2 className="font-display text-lg font-semibold mb-4 flex flex-wrap items-baseline gap-2">
                  Self-funding & loans
                  <span className="ml-auto text-xs font-sans font-normal text-muted-foreground tabular-nums">
                    {formatCurrencyFull(totalLoans)}
                  </span>
                </h2>
                <div className="space-y-2">
                  {loans.map((l, i) => (
                    <div
                      key={`loan-${l.contributor_last_name ?? ""}|${l.contributor_first_name ?? ""}|${i}`}
                      className="flex items-center justify-between text-sm border-b border-border/60 pb-2 last:border-0 gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">
                          {[l.contributor_first_name, l.contributor_last_name]
                            .filter(Boolean)
                            .join(" ") || "—"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {l.source === "loan" ? "Loan" : "Self-funded"}
                          {l.contribution_count > 1
                            ? ` · ${l.contribution_count} ${l.source === "loan" ? "loans" : "gifts"}`
                            : ""}
                        </div>
                      </div>
                      <div className="font-mono font-semibold shrink-0 text-xs md:text-sm tabular-nums">
                        {formatCurrencyFull(Number(l.total_amount))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="text-xs text-muted-foreground mt-3 pt-2 border-t border-border/60">
                  Schedule B loans plus candidate self-contributions
                </div>
              </Card>
            )}
          </div>
        )}

        {/* Recent IE transactions */}
        {ieRows && ieRows.length > 0 && (
          <Card className="p-6">
            <h2 className="font-display text-lg font-semibold mb-4">
              Recent outside spending
            </h2>
            <div className="space-y-2">
              {ieRows.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between text-sm border-b border-border/60 pb-2 last:border-0 gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate">{r.committee_name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {r.expenditure_date ? new Date(r.expenditure_date).toLocaleDateString() : "—"}
                      {r.description ? ` · ${r.description}` : ""}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div
                      className={`font-mono font-semibold tabular-nums ${
                        r.support_oppose === "S" ? "text-success" : "text-destructive"
                      }`}
                    >
                      {r.support_oppose === "S" ? "+" : "−"}
                      {formatCurrencyFull(r.amount)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {r.support_oppose === "S" ? "Support" : "Oppose"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        <p className="text-xs text-muted-foreground text-center pt-2">
          Source: {stateCfg.agency?.name}, updated nightly.
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center">
      <div className="font-display font-semibold text-2xl">{value}</div>
      <div className="text-xs text-muted-foreground mt-0.5">{label}</div>
    </div>
  );
}

function FinanceStat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <Card className="p-4">
      <div className="font-mono font-semibold text-xl tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground mt-0.5">{label}</div>
      {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
    </Card>
  );
}

/** Previous / Page n of m / Next under a donor list; nothing when it fits one page. */
function DonorPager({
  page,
  total,
  pageSize,
  setPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  setPage: (update: (p: number) => number) => void;
}) {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  return (
    <div className="flex items-center justify-between mt-4 pt-3 border-t border-border/60">
      <Button
        variant="ghost"
        size="sm"
        className="text-xs h-7"
        disabled={page === 0}
        onClick={() => setPage((p) => Math.max(0, p - 1))}
      >
        ← Previous
      </Button>
      <div className="text-xs text-muted-foreground tabular-nums">
        Page {page + 1} of {pages}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="text-xs h-7"
        disabled={page + 1 >= pages}
        onClick={() => setPage((p) => p + 1)}
      >
        Next →
      </Button>
    </div>
  );
}

// The overview's Funding Sources colours, so the two charts match.
const PUBLIC_FINANCING_COLOR =
  FUNDING_CATEGORIES.find((c) => c.key === "public")?.color ?? "hsl(var(--chart-4))";
const PARTY_MONEY_COLOR =
  FUNDING_CATEGORIES.find((c) => c.key === "party")?.color ?? "hsl(var(--chart-1))";

function SourceBar({
  label,
  value,
  pct,
  color,
}: {
  label: string;
  value: number;
  pct: number;
  color: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <span>{label}</span>
        <span className="font-mono tabular-nums">
          <span className="font-semibold">{formatCurrency(value)}</span>
          <span className="text-muted-foreground ml-2">{pct}%</span>
        </span>
      </div>
      <div className="h-2 bg-muted rounded-sm overflow-hidden">
        <div className="h-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}
