import { useQuery } from "@tanstack/react-query";
import type { MonthRow, SizeRow } from "@/lib/fundraisingCharts";
import { supabase } from "@/integrations/supabase/client";
import { useRaceConfig, useStateConfig } from "@/states/StateContext";
import { withWinnerStatus } from "@/states/results";
import type { RaceConfig, StateConfig } from "@/states/registry";
import * as lptReads from "@/integrations/lpt/reads";
import { raceScope } from "@/integrations/lpt/reads";
import { donorKey, hasSplitName, normalizeNamePart } from "@/lib/donorNames";

// Every hook dispatches on the active state's data source: "lpt" reads the
// Local Politics Tracker project through src/integrations/lpt/reads.ts,
// "tracker" keeps the cf_* queries below. Query keys carry the source so a
// flipped state never serves the other database's cache.

/**
 * Restrict a cf_candidates query (or a query joined to it via `prefix`) to
 * the race: state + office, plus district for a legislative seat. Statewide
 * races carry no district filter — their rows have district null and are
 * the only rows for that office.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function scopeToRace<Q extends { eq: (col: string, v: any) => Q }>(
  q: Q,
  state: StateConfig,
  race: RaceConfig,
  prefix = "",
): Q {
  let out = q.eq(`${prefix}state`, state.code).eq(`${prefix}office`, race.office);
  if (race.district) out = out.eq(`${prefix}district`, race.district);
  return out;
}

export type TxCandidate = {
  id: string;
  slug: string;
  name: string;
  party: string | null;
  is_incumbent?: boolean;
  title: string | null;
  bio: string | null;
  photo_url: string | null;
  photo_url_medium: string | null;
  photo_url_large: string | null;
  photo_url_thumb: string | null;
  website: string | null;
  state: string;
  committee_name: string | null;
  filer_refs?: unknown;
  office: string;
  /** District number for legislative seats; null for statewide offices. */
  district?: string | null;
  status: string | null;
  featured: boolean;
  /** Bare social handles (no "@"); only the profile query selects them. */
  twitter_user?: string | null;
  instagram_user?: string | null;
  facebook_user?: string | null;
  youtube_user?: string | null;
};

export type TxContributionSummary = {
  candidate_id: string;
  slug: string;
  name: string;
  filer_ident: string | null;
  cycle: string;
  individual_donor_count: number | null;
  individual_contributions: number | null;
  entity_contributions: number | null;
  small_dollar_contributions: number | null;
  small_dollar_count: number | null;
  total_raised: number | null;
  as_of: string | null;
};

export type TxIeByCandidate = {
  candidate_id: string;
  slug: string;
  name: string;
  cycle: string;
  total_supporting: number | null;
  total_opposing: number | null;
  supporting_count: number | null;
  opposing_count: number | null;
  committee_count: number | null;
  as_of: string | null;
};

export type TxContribution = {
  id: string;
  candidate_id: string | null;
  contributor_type: string | null;
  contributor_last_name: string | null;
  contributor_first_name: string | null;
  employer: string | null;
  occupation: string | null;
  amount: number;
  contribution_date: string | null;
  city: string | null;
  state: string | null;
  cycle: string | null;
};

export type TxAggregatedDonor = {
  candidate_id: string;
  contributor_last_name: string | null;
  contributor_first_name: string | null;
  contributor_type: string | null;
  employer: string | null;
  occupation: string | null;
  city: string | null;
  state: string | null;
  contribution_count: number;
  total_amount: number;
  last_contribution_date: string | null;
};

export type TxLoan = {
  contributor_last_name: string | null;
  contributor_first_name: string | null;
  contributor_type: string | null;
  employer: string | null;
  occupation: string | null;
  total_amount: number;
  contribution_count: number;
  last_date: string | null;
  source: "loan" | "self";
};

export type TxExpenditureTotals = {
  totalSpent: number;
  cashOnHandEstimate: number;
};

export type TxIeRow = {
  id: string;
  ie_filer_ident: string | null;
  target_candidate_id: string | null;
  support_oppose: string | null;
  amount: number;
  expenditure_date: string | null;
  description: string | null;
  cycle: string | null;
  committee_name?: string | null;
};

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------

/**
 * Every candidate across a chamber's districts (the /state-senate overview),
 * ordered by district then name. Not race-scoped: the overview renders
 * outside any RaceProvider.
 */
export function useChamberCandidates(office: string) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_chamber_candidates", stateCfg.source, stateCfg.code, office],
    queryFn: async (): Promise<TxCandidate[]> => {
      if (stateCfg.source === "lpt") return (await lptReads.fetchChamberCandidates(stateCfg.code, office)).map(withWinnerStatus);
      const { data, error } = await (supabase as any)
        .from("cf_candidates")
        .select("id,slug,name,party,photo_url_thumb,state,office,district,status,featured")
        .eq("state", stateCfg.code)
        .eq("office", office)
        .order("name");
      if (error) throw error;
      return ((data ?? []) as TxCandidate[]).map(withWinnerStatus);
    },
  });
}

export function useCandidates() {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_candidates", stateCfg.source, stateCfg.code, race.office, race.district ?? null],
    queryFn: async (): Promise<TxCandidate[]> => {
      if (stateCfg.source === "lpt") return (await lptReads.fetchCandidates(raceScope(stateCfg, race))).map(withWinnerStatus);
      const { data, error } = await scopeToRace(
        (supabase as any)
          .from("cf_candidates")
          .select(
            "id,slug,name,party,title,bio,photo_url,photo_url_medium,photo_url_large,photo_url_thumb,website,state,committee_name,filer_refs,office,district,status,featured",
          ),
        stateCfg,
        race,
      ).order("name");
      if (error) throw error;
      return ((data ?? []) as TxCandidate[]).map(withWinnerStatus);
    },
  });
}

export function useCandidate(slug: string | undefined) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_candidate", stateCfg.source, stateCfg.code, slug],
    enabled: !!slug,
    queryFn: async (): Promise<TxCandidate | null> => {
      if (stateCfg.source === "lpt") return lptReads.fetchCandidateBySlug(stateCfg.code, slug!);
      // cf_candidates, not tx_candidates: a leftover from the TX port meant
      // this 400'd (tx_candidates has no `state`) and every candidate profile
      // bounced back to the candidates list.
      // select("*") rather than a column list so the social-handle columns
      // (20261007150000_texas_into_cf.sql) are picked up without breaking
      // profiles on a database that does not have them yet.
      const { data, error } = await (supabase as any)
        .from("cf_candidates")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw error;
      return data ? withWinnerStatus(data as TxCandidate) : null;
    },
  });
}

// ---------------------------------------------------------------------------
// Finance rollup per candidate (view)
// ---------------------------------------------------------------------------

export function useContributionsSummary(candidateId: string | undefined) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_contributions_summary", stateCfg.source, candidateId],
    enabled: !!candidateId,
    queryFn: async (): Promise<TxContributionSummary[]> => {
      if (stateCfg.source === "lpt") return (await lptReads.fetchCandidateFinance(candidateId!)).summaries;
      const { data, error } = await (supabase as any)
        .from("cf_contributions_summary")
        .select("*")
        .eq("candidate_id", candidateId);
      if (error) throw error;
      return (data ?? []) as TxContributionSummary[];
    },
  });
}

export function useAllSummaries() {
  return useQuery({
    queryKey: ["cf_contributions_summary", "all"],
    queryFn: async (): Promise<TxContributionSummary[]> => {
      const { data, error } = await (supabase as any)
        .from("cf_contributions_summary")
        .select("*");
      if (error) throw error;
      return (data ?? []) as TxContributionSummary[];
    },
  });
}

// ---------------------------------------------------------------------------
// Top donors for a candidate
// ---------------------------------------------------------------------------

export type DonorKind = "all" | "individual" | "pac";

// TEC splits contributors into INDIVIDUAL vs ENTITY; every institutional
// donor (PACs, firms, partnerships — corporations can't give to TX candidates)
// lands in ENTITY.
const PAC_TYPES = ["ENTITY"];

/**
 * The name the importers give a lump sum of small gifts reported without
 * donors (Arizona's "In-State Contributions $100 or Less", California's
 * Schedule A unitemized line). cf_top_donors groups it as one "donor"; the
 * donor rankings leave it out (it is in every total), so that a candidate's
 * top donor is a real one. At most one such row per candidate.
 */
export const UNITEMIZED_LABEL = "Unitemized (small-dollar) contributions";
const isNamedDonor = (d: { contributor_last_name: string | null }) =>
  d.contributor_last_name !== UNITEMIZED_LABEL;

export function useTopDonors(
  candidateId: string | undefined,
  limit = 10,
  kind: DonorKind = "all",
) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_top_donors", stateCfg.source, candidateId, limit, kind],
    enabled: !!candidateId,
    queryFn: async (): Promise<TxAggregatedDonor[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchTopDonors(candidateId!, limit, kind);
      // Reads from the tx_top_donors view which groups contributions by
      // (candidate_id, normalized name) so self-funders like Tom Steyer show
      // up as one row with their cumulative total, not N separate rows.
      let q = (supabase as any)
        .from("cf_top_donors")
        .select(
          "candidate_id,contributor_last_name,contributor_first_name,contributor_type,employer,occupation,city,state,contribution_count,total_amount,last_contribution_date",
        )
        .eq("candidate_id", candidateId)
        .order("total_amount", { ascending: false })
        .limit(limit + 1); // + the unitemized row, which is dropped below
      if (kind === "individual") q = q.eq("contributor_type", "INDIVIDUAL");
      else if (kind === "pac") q = q.in("contributor_type", PAC_TYPES);
      const { data, error } = await q;
      if (error) throw error;
      return ((data ?? []) as TxAggregatedDonor[]).filter(isNamedDonor).slice(0, limit);
    },
  });
}

// ---------------------------------------------------------------------------
// Top donors aggregated across ALL candidates (cross-candidate view)
// ---------------------------------------------------------------------------

export type TxCrossCandidateDonorSplit = {
  candidate_id: string;
  contribution_count: number;
  total_amount: number;
  last_contribution_date: string | null;
};

export type TxCrossCandidateDonor = {
  key: string;
  display_name: string;
  /** Aggregation-time only: the display name is the split ("COX, MICHAEL") form. */
  has_split_name?: boolean;
  contributor_type: string | null;
  employer: string | null;
  occupation: string | null;
  city: string | null;
  state: string | null;
  contribution_count: number;
  total_amount: number;
  last_contribution_date: string | null;
  splits: TxCrossCandidateDonorSplit[];
};

/** The tracker's per-candidate top-donor rows for a race (cf_top_donors). */
async function fetchTrackerRaceTopDonors(
  stateCfg: StateConfig,
  race: RaceConfig,
  kind: DonorKind,
): Promise<TxAggregatedDonor[]> {
  // The view spans every race we track; scope to this race's candidates.
  const { data: cands, error: candErr } = await scopeToRace(
    (supabase as any).from("cf_candidates").select("id"),
    stateCfg,
    race,
  );
  if (candErr) throw candErr;
  const ids = ((cands ?? []) as { id: string }[]).map((c) => c.id);
  if (!ids.length) return [];
  // Pull the top per-candidate rows from the cf_top_donors matview and
  // re-aggregate client-side across candidates so the same donor giving
  // to multiple campaigns collapses into one row with a per-candidate
  // breakdown. 4,000 per-candidate rows is far more than the top-50
  // cross-candidate list needs and keeps the payload ~130 KB.
  let q = (supabase as any)
    .from("cf_top_donors")
    .select(
      "candidate_id,contributor_last_name,contributor_first_name,contributor_type,employer,occupation,city,state,contribution_count,total_amount,last_contribution_date",
    )
    .in("candidate_id", ids)
    .order("total_amount", { ascending: false })
    // PostgREST caps a response at 1,000 rows whatever the limit; `rn`
    // breaks ties at that edge so the same rows come back every time.
    .order("rn")
    .limit(4000);
  if (kind === "individual") q = q.eq("contributor_type", "INDIVIDUAL");
  else if (kind === "pac") q = q.in("contributor_type", PAC_TYPES);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as TxAggregatedDonor[]).filter(isNamedDonor);
}

/**
 * Collapse per-candidate donor rows into one row per donor (with a
 * per-candidate breakdown), ranked by total given, top `limit`.
 */
export function aggregateCrossCandidateDonors(rows: TxAggregatedDonor[], limit: number): TxCrossCandidateDonor[] {
  const map = new Map<string, TxCrossCandidateDonor>();
  for (const r of rows) {
    // Mirrors cf_top_donors' grouping (cf_donor_key): a person's name
    // words sorted, whichever field they sat in, so "MICHAEL COX" (a
    // loan) and "COX, MICHAEL" (a gift) are one donor; an organisation
    // keeps its word order.
    const nameKey = donorKey(r.contributor_type, r.contributor_last_name, r.contributor_first_name);
    if (!nameKey) continue;
    const key = `${r.contributor_type ?? ""}|${nameKey}`;
    const displayName = donorDisplayName(r);
    const split: TxCrossCandidateDonorSplit = {
      candidate_id: r.candidate_id,
      contribution_count: Number(r.contribution_count ?? 0),
      total_amount: Number(r.total_amount ?? 0),
      last_contribution_date: r.last_contribution_date,
    };
    const existing = map.get(key);
    if (existing) {
      existing.contribution_count += split.contribution_count;
      existing.total_amount += split.total_amount;
      if (
        split.last_contribution_date &&
        (!existing.last_contribution_date ||
          split.last_contribution_date > existing.last_contribution_date)
      ) {
        existing.last_contribution_date = split.last_contribution_date;
      }
      existing.splits.push(split);
      // Show the split form of the name ("COX, MICHAEL") over a whole
      // name a lender was filed under ("MICHAEL COX").
      if (!existing.has_split_name && hasSplitName(r)) {
        existing.display_name = displayName;
        existing.has_split_name = true;
      }
      // Prefer the most recent non-null employer/occupation/city/state.
      if (!existing.employer && r.employer) existing.employer = r.employer;
      if (!existing.occupation && r.occupation) existing.occupation = r.occupation;
      if (!existing.city && r.city) existing.city = r.city;
      if (!existing.state && r.state) existing.state = r.state;
    } else {
      map.set(key, {
        key,
        display_name: displayName,
        has_split_name: hasSplitName(r),
        contributor_type: r.contributor_type,
        employer: r.employer,
        occupation: r.occupation,
        city: r.city,
        state: r.state,
        contribution_count: split.contribution_count,
        total_amount: split.total_amount,
        last_contribution_date: split.last_contribution_date,
        splits: [split],
      });
    }
  }
  return [...map.values()]
    .map(({ has_split_name: _split, ...d }) => ({
      ...d,
      splits: d.splits.sort((a, b) => b.total_amount - a.total_amount),
    }))
    .sort((a, b) => b.total_amount - a.total_amount)
    .slice(0, limit);
}

/** "First Last" as filed, or whatever part the row has. */
function donorDisplayName(r: { contributor_last_name: string | null; contributor_first_name: string | null }): string {
  return (
    [r.contributor_first_name, r.contributor_last_name]
      .filter((s) => !!(s ?? "").trim())
      .join(" ")
      .trim() || normalizeNamePart(r.contributor_last_name) || normalizeNamePart(r.contributor_first_name)
  );
}

export function useTopAggregatedDonors(limit = 50, kind: DonorKind = "all") {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_top_aggregated_donors", stateCfg.source, stateCfg.code, race.office, race.district ?? null, limit, kind],
    queryFn: async (): Promise<TxCrossCandidateDonor[]> => {
      const rows = await (stateCfg.source === "lpt"
        ? lptReads.fetchRaceTopDonors(raceScope(stateCfg, race), kind)
        : fetchTrackerRaceTopDonors(stateCfg, race, kind));
      return aggregateCrossCandidateDonors(rows, limit);
    },
  });
}

/**
 * A state's top donors across its statewide races (the ones on its home
 * page), for the home page's treemap: each race's top per-candidate rows,
 * fetched as the race's own Top Donors page fetches them, collapsed into
 * one ranking. Legislative districts are left out — a chamber is hundreds
 * of candidates, and this is the statewide picture.
 */
export function useStateTopDonors(limit = 100, kind: DonorKind = "all") {
  const stateCfg = useStateConfig();
  const races = stateCfg.races ?? [];
  return useQuery({
    queryKey: ["cf_state_top_donors", stateCfg.source, stateCfg.code, limit, kind],
    enabled: races.length > 0,
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<TxCrossCandidateDonor[]> => {
      const perRace = await Promise.all(
        races.map((race) =>
          stateCfg.source === "lpt"
            ? lptReads.fetchRaceTopDonors(raceScope(stateCfg, race), kind)
            : fetchTrackerRaceTopDonors(stateCfg, race, kind),
        ),
      );
      return aggregateCrossCandidateDonors(perRace.flat(), limit);
    },
  });
}

// ---------------------------------------------------------------------------
// Top donors to IE committees (who funds the PACs), aggregated across
// committees by normalized donor name. Cycle-scoped at the ingest layer.
// ---------------------------------------------------------------------------

export type TxIeCommittee = {
  filer_ident: string;
  name: string;
};

export type TxIeAggregatedDonorRow = {
  ie_filer_ident: string;
  contributor_last_name: string | null;
  contributor_first_name: string | null;
  contributor_type: string | null;
  employer: string | null;
  occupation: string | null;
  city: string | null;
  state: string | null;
  contribution_count: number;
  total_amount: number;
  last_contribution_date: string | null;
};

export type TxIeDonorSplit = {
  ie_filer_ident: string;
  committee_name: string;
  contribution_count: number;
  total_amount: number;
  last_contribution_date: string | null;
};

export type TxIeCrossCommitteeDonor = {
  key: string;
  display_name: string;
  contributor_type: string | null;
  employer: string | null;
  occupation: string | null;
  city: string | null;
  state: string | null;
  contribution_count: number;
  total_amount: number;
  last_contribution_date: string | null;
  splits: TxIeDonorSplit[];
};

export function useTopIeAggregatedDonors(limit = 50, kind: DonorKind = "all") {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_top_ie_donors_aggregated", stateCfg.source, stateCfg.code, race.office, race.district ?? null, limit, kind],
    queryFn: async (): Promise<TxIeCrossCommitteeDonor[]> => {
      const { rows, committeeName } =
        stateCfg.source === "lpt"
          ? await lptReads.fetchRaceIeDonors(raceScope(stateCfg, race), kind)
          : await fetchTrackerRaceIeDonors(stateCfg, race, kind);
      return aggregateIeDonors(rows, committeeName, limit);
    },
  });
}

/** The tracker's donors to the committees active in a race (cf_top_ie_donors). */
async function fetchTrackerRaceIeDonors(
  stateCfg: StateConfig,
  race: RaceConfig,
  kind: DonorKind,
): Promise<{ rows: TxIeAggregatedDonorRow[]; committeeName: Map<string, string> }> {
  {
      // Committees are shared across races; keep only those with independent
      // expenditures benefiting this office's candidates.
      const { data: ieRows, error: ieErr } = await scopeToRace(
        (supabase as any)
          .from("cf_independent_expenditures")
          .select("ie_filer_ident,cf_candidates!inner(office,state,district)"),
        stateCfg,
        race,
        "cf_candidates.",
      );
      if (ieErr) throw ieErr;
      const idents = [...new Set(((ieRows ?? []) as any[]).map((r) => r.ie_filer_ident))];
      if (!idents.length) return { rows: [], committeeName: new Map() };
      const [donorsRes, committeesRes] = await Promise.all([
        (() => {
          let q = (supabase as any)
            .from("cf_top_ie_donors")
            .select(
              "ie_filer_ident,contributor_last_name,contributor_first_name,contributor_type,employer,occupation,city,state,contribution_count,total_amount,last_contribution_date",
            )
            .in("ie_filer_ident", idents)
            .order("total_amount", { ascending: false })
            .limit(10000);
          if (kind === "individual") q = q.eq("contributor_type", "INDIVIDUAL");
          else if (kind === "pac") q = q.in("contributor_type", PAC_TYPES);
          return q;
        })(),
        (supabase as any).from("cf_ie_committees").select("filer_ident,name"),
      ]);
      if (donorsRes.error) throw donorsRes.error;
      if (committeesRes.error) throw committeesRes.error;

      const committeeName = new Map<string, string>();
      for (const c of (committeesRes.data ?? []) as { filer_ident: string; name: string }[]) {
        committeeName.set(c.filer_ident, c.name ?? `Filer ${c.filer_ident}`);
      }
      return { rows: (donorsRes.data ?? []) as TxIeAggregatedDonorRow[], committeeName };
  }
}

/** Collapse per-committee donor rows into one row per donor with a per-committee breakdown. */
function aggregateIeDonors(
  rows: TxIeAggregatedDonorRow[],
  committeeName: Map<string, string>,
  limit: number,
): TxIeCrossCommitteeDonor[] {
      const map = new Map<string, TxIeCrossCommitteeDonor>();
      for (const r of rows) {
        const nameKey = donorKey(r.contributor_type, r.contributor_last_name, r.contributor_first_name);
        if (!nameKey) continue;
        const key = `${r.contributor_type ?? ""}|${nameKey}`;
        const displayName = donorDisplayName(r);
        const split: TxIeDonorSplit = {
          ie_filer_ident: r.ie_filer_ident,
          committee_name:
            committeeName.get(r.ie_filer_ident) ??
            `Filer ${r.ie_filer_ident}`,
          contribution_count: Number(r.contribution_count ?? 0),
          total_amount: Number(r.total_amount ?? 0),
          last_contribution_date: r.last_contribution_date,
        };
        const existing = map.get(key);
        if (existing) {
          existing.contribution_count += split.contribution_count;
          existing.total_amount += split.total_amount;
          if (
            split.last_contribution_date &&
            (!existing.last_contribution_date ||
              split.last_contribution_date > existing.last_contribution_date)
          ) {
            existing.last_contribution_date = split.last_contribution_date;
          }
          existing.splits.push(split);
          if (!existing.employer && r.employer) existing.employer = r.employer;
          if (!existing.occupation && r.occupation) existing.occupation = r.occupation;
          if (!existing.city && r.city) existing.city = r.city;
          if (!existing.state && r.state) existing.state = r.state;
        } else {
          map.set(key, {
            key,
            display_name: displayName,
            contributor_type: r.contributor_type,
            employer: r.employer,
            occupation: r.occupation,
            city: r.city,
            state: r.state,
            contribution_count: split.contribution_count,
            total_amount: split.total_amount,
            last_contribution_date: split.last_contribution_date,
            splits: [split],
          });
        }
      }
      return [...map.values()]
        .map((d) => ({
          ...d,
          splits: d.splits.sort((a, b) => b.total_amount - a.total_amount),
        }))
        .sort((a, b) => b.total_amount - a.total_amount)
        .slice(0, limit);
}

export function useTopIndustries(candidateId: string | undefined, limit = 10) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_contributions_industries", stateCfg.source, candidateId, limit],
    enabled: !!candidateId,
    queryFn: async (): Promise<{ name: string; amount: number }[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchTopEmployers(stateCfg.code, candidateId!, limit);
      // Group client-side — no RPC yet. Cap at 5000 rows to stay snappy.
      const { data, error } = await (supabase as any)
        .from("cf_contributions")
        .select("employer,amount")
        .eq("candidate_id", candidateId)
        .not("employer", "is", null)
        .order("amount", { ascending: false })
        .limit(5000);
      if (error) throw error;
      const totals = new Map<string, number>();
      for (const row of (data ?? []) as { employer: string | null; amount: number }[]) {
        const key = (row.employer ?? "").trim();
        if (!key) continue;
        totals.set(key, (totals.get(key) ?? 0) + Number(row.amount ?? 0));
      }
      return [...totals.entries()]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, limit);
    },
  });
}

// ---------------------------------------------------------------------------
// Self-funding & loans for a candidate.
//   - "loan": TEC Schedule E loans, exposed by tx_contributions_deduped with
//     source_form_type = 'B-LOAN' (so the LIKE 'B%' split below keeps working).
//   - "self": Individual contributions where the contributor's first AND last
//     name fuzzily match the candidate's. Last-name match is exact (case-
//     insensitive); first-name match accepts common nicknames (Tom/Thomas,
//     Bill/William, etc.), single-initial matches, or names within edit
//     distance 1 (handles Tony/Toni, Kathy/Cathy). This avoids bucketing
//     unrelated namesakes (e.g., a donor named "Smith" giving to a Smith
//     candidate) while still catching self-contributions.
// Aggregated client-side by contributor name.
// ---------------------------------------------------------------------------

// Common English nickname ↔ formal-name pairs. Bidirectional.
const NICKNAMES: Record<string, string[]> = {
  thomas: ["tom", "tommy"],
  william: ["will", "bill", "billy", "willy"],
  robert: ["rob", "bob", "bobby", "robbie"],
  richard: ["rick", "ricky", "dick"],
  james: ["jim", "jimmy", "jamie"],
  john: ["johnny", "jack"],
  joseph: ["joe", "joey"],
  michael: ["mike", "mikey"],
  charles: ["chuck", "charlie", "chas"],
  edward: ["ed", "eddie", "ted", "teddy"],
  daniel: ["dan", "danny"],
  david: ["dave", "davy"],
  matthew: ["matt", "matty"],
  anthony: ["tony", "ant"],
  christopher: ["chris", "topher"],
  nicholas: ["nick", "nicky"],
  alexander: ["alex", "al", "lex", "xander"],
  benjamin: ["ben", "benji"],
  samuel: ["sam", "sammy"],
  andrew: ["andy", "drew"],
  jonathan: ["jon", "jonny"],
  zachary: ["zach", "zack"],
  patrick: ["pat", "paddy"],
  steven: ["steve", "stevie"],
  stephen: ["steve", "stevie"],
  timothy: ["tim", "timmy"],
  gregory: ["greg"],
  ronald: ["ron", "ronnie"],
  donald: ["don", "donnie"],
  kenneth: ["ken", "kenny"],
  raymond: ["ray"],
  lawrence: ["larry", "lars"],
  frederick: ["fred", "freddy", "rick"],
  francis: ["frank", "frankie"],
  vincent: ["vince", "vinny"],
  peter: ["pete"],
  henry: ["hank", "harry"],
  eugene: ["gene"],
  martin: ["marty"],
  philip: ["phil"],
  phillip: ["phil"],
  douglas: ["doug"],
  rodney: ["rod"],
  // women
  elizabeth: ["liz", "beth", "betsy", "betty", "eliza", "lizzy"],
  katherine: ["kate", "katie", "kathy", "kat", "kitty"],
  catherine: ["cate", "katie", "kathy", "cathy", "cat"],
  margaret: ["maggie", "meg", "peggy", "marge"],
  patricia: ["pat", "patty", "tricia", "trish"],
  jennifer: ["jen", "jenny"],
  jessica: ["jess", "jessie"],
  rebecca: ["becca", "becky"],
  deborah: ["deb", "debbie"],
  barbara: ["barb", "babs"],
  susan: ["sue", "susie", "suzie"],
  nancy: ["nan"],
  victoria: ["vicky", "tori"],
  alexandra: ["alex", "allie", "sasha"],
  samantha: ["sam", "sammy"],
  michelle: ["mich", "shelly"],
  christina: ["chris", "tina"],
  christine: ["chris", "chrissy"],
  amanda: ["mandy"],
  cynthia: ["cindy"],
};

// Build the symmetric closure once.
const FIRST_NAME_GROUPS: string[][] = (() => {
  const groups: string[][] = [];
  for (const [formal, nicks] of Object.entries(NICKNAMES)) {
    groups.push([formal, ...nicks]);
  }
  return groups;
})();

function nicknameMatch(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return FIRST_NAME_GROUPS.some((g) => g.includes(x) && g.includes(y));
}

function levenshtein1(a: string, b: string): boolean {
  // Returns true if Levenshtein distance ≤ 1 (and length ≥ 3 to avoid
  // matching arbitrary 2-letter strings).
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length < 3 || b.length < 3) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length === b.length) {
      i++;
      j++;
    } else if (a.length > b.length) {
      i++;
    } else {
      j++;
    }
  }
  return true;
}

function firstNameMatches(candidateFirst: string, contributorFirst: string): boolean {
  const c = candidateFirst.trim().toLowerCase().replace(/\.$/, "");
  const d = contributorFirst.trim().toLowerCase().replace(/\.$/, "");
  if (!c || !d) return false;
  if (c === d) return true;
  // Single-initial match (e.g. "T" vs "Tom").
  if (c.length === 1 && d.startsWith(c)) return true;
  if (d.length === 1 && c.startsWith(d)) return true;
  // One name is a prefix of the other (e.g. "Antonio" vs "Anton").
  if (c.length >= 3 && d.length >= 3 && (c.startsWith(d) || d.startsWith(c))) return true;
  if (nicknameMatch(c, d)) return true;
  if (levenshtein1(c, d)) return true;
  return false;
}

export function useCandidateLoans(
  candidateId: string | undefined,
  candidateName: string | undefined,
  limit = 10,
) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_candidate_loans", stateCfg.source, candidateId, candidateName, limit],
    enabled: !!candidateId && !!candidateName,
    queryFn: async (): Promise<TxLoan[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchLoans(stateCfg.code, candidateId!, limit);
      // Strip middle initials / suffixes ("Jr.", "Sr.", "II", "III").
      const SUFFIXES = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv"]);
      const parts = (candidateName ?? "")
        .trim()
        .split(/\s+/)
        .filter((p) => !SUFFIXES.has(p.toLowerCase()))
        .filter((p) => !/^[A-Z]\.?$/.test(p)); // drop bare initials like "T."
      const candidateFirst = parts[0] ?? "";
      const candidateLast = parts[parts.length - 1] ?? "";
      // Server-side: pull loans plus any INDIVIDUAL contribution where
      // the contributor's last name equals the candidate's. We then apply the
      // fuzzy first-name check client-side.
      const { data, error } = await (supabase as any)
        .from("cf_contributions_deduped")
        .select(
          "contributor_last_name,contributor_first_name,contributor_type,employer,occupation,amount,contribution_date,source_form_type",
        )
        .eq("candidate_id", candidateId)
        .or(
          `source_form_type.like.B%,and(contributor_type.eq.INDIVIDUAL,contributor_last_name.ilike.${candidateLast})`,
        )
        .limit(5000);
      if (error) throw error;
      const map = new Map<string, TxLoan>();
      for (const r of (data ?? []) as any[]) {
        const isLoan = (r.source_form_type ?? "").startsWith("B");
        if (!isLoan) {
          // Self-funding requires BOTH last-name (already filtered) AND a
          // fuzzy first-name match — otherwise it's a namesake donor and
          // should stay in the regular individual donors list.
          const lastOk =
            (r.contributor_last_name ?? "").trim().toLowerCase() ===
            candidateLast.toLowerCase();
          const firstOk = firstNameMatches(candidateFirst, r.contributor_first_name ?? "");
          if (!lastOk || !firstOk) continue;
        }
        const source: "loan" | "self" = isLoan ? "loan" : "self";
        // One row per lender however the name was filed (see donorKey).
        const key = `${source}|${donorKey(r.contributor_type, r.contributor_last_name, r.contributor_first_name)}`;
        const existing = map.get(key);
        const amt = Number(r.amount ?? 0);
        if (existing) {
          existing.total_amount += amt;
          existing.contribution_count += 1;
          if (!hasSplitName(existing) && hasSplitName(r)) {
            existing.contributor_last_name = r.contributor_last_name;
            existing.contributor_first_name = r.contributor_first_name;
          }
          if (!existing.employer && r.employer) existing.employer = r.employer;
          if (!existing.occupation && r.occupation) existing.occupation = r.occupation;
          if (
            r.contribution_date &&
            (!existing.last_date || r.contribution_date > existing.last_date)
          ) {
            existing.last_date = r.contribution_date;
          }
        } else {
          map.set(key, {
            contributor_last_name: r.contributor_last_name,
            contributor_first_name: r.contributor_first_name,
            contributor_type: r.contributor_type,
            employer: r.employer,
            occupation: r.occupation,
            total_amount: amt,
            contribution_count: 1,
            last_date: r.contribution_date,
            source,
          });
        }
      }
      return [...map.values()]
        .sort((a, b) => b.total_amount - a.total_amount)
        .slice(0, limit);
    },
  });
}

// ---------------------------------------------------------------------------
// Expenditures totals for a candidate (so we can derive cash-on-hand / burn)
// ---------------------------------------------------------------------------

export type CandidateTotals = { raised: number; spent: number; cash: number };

/**
 * One-shot: raised + spent + cash-estimate per candidate, keyed by candidate_id.
 * Pulls tx_contributions_summary and tx_expenditures (candidate_id,amount only).
 */
/**
 * Every row of a PostgREST query, paging past Supabase's 1,000-row cap
 * (`limit` alone is capped; Range paging is not).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAll<T>(build: () => any, page = 1000): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += page) {
    const { data, error } = await build().range(start, start + page - 1);
    if (error) throw error;
    const chunk = (data ?? []) as T[];
    rows.push(...chunk);
    if (chunk.length < page) return rows;
  }
}

/**
 * Raised / spent / cash per candidate for the current race's office —
 * from the cf_contributions_summary and cf_expenditures_summary matviews,
 * scoped to (state, office) so a chamber with 900 candidates and a
 * statewide race both stay small. Used inside a RaceProvider (a chamber
 * overview provides a chamber-level pseudo race).
 */
export function useCandidateTotals() {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_candidate_totals", stateCfg.source, stateCfg.code, race.office, stateCfg.source === "lpt" ? race.district ?? null : null],
    queryFn: async (): Promise<Map<string, CandidateTotals>> => {
      if (stateCfg.source === "lpt") return lptReads.fetchRaceTotals(raceScope(stateCfg, race));
      const scope = (table: string, cols: string) =>
        (supabase as any)
          .from(table)
          .select(cols)
          .eq("race_state", stateCfg.code)
          .eq("office", race.office)
          .order("candidate_id");
      const [summaries, expn] = await Promise.all([
        fetchAll<{ candidate_id: string; total_raised: number | null }>(() =>
          scope("cf_contributions_summary", "candidate_id,total_raised"),
        ),
        fetchAll<{ candidate_id: string; total_spent: number | null }>(() =>
          scope("cf_expenditures_summary", "candidate_id,total_spent"),
        ),
      ]);
      const raised = new Map<string, number>();
      for (const r of summaries) {
        if (!r.candidate_id) continue;
        raised.set(r.candidate_id, (raised.get(r.candidate_id) ?? 0) + Number(r.total_raised ?? 0));
      }
      const spent = new Map<string, number>();
      for (const r of expn) {
        if (!r.candidate_id) continue;
        spent.set(r.candidate_id, (spent.get(r.candidate_id) ?? 0) + Number(r.total_spent ?? 0));
      }
      const out = new Map<string, CandidateTotals>();
      const keys = new Set<string>([...raised.keys(), ...spent.keys()]);
      for (const k of keys) {
        const r = raised.get(k) ?? 0;
        const s = spent.get(k) ?? 0;
        out.set(k, { raised: r, spent: s, cash: Math.max(0, r - s) });
      }
      return out;
    },
  });
}

/**
 * Funding sources for the active race's candidates (cf_funding_sources, one
 * row per candidate and category). Null for a state read from the Local
 * Politics Tracker, which has no such breakdown.
 */
export function useFundingSources() {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_funding_sources", stateCfg.source, stateCfg.code, race.office, race.district ?? null],
    queryFn: async (): Promise<{ candidate_id: string; category: string; amount: number }[] | null> => {
      if (stateCfg.source === "lpt") return null;
      return fetchAll<{ candidate_id: string; category: string; amount: number }>(() => {
        let q = (supabase as any)
          .from("cf_funding_sources")
          .select("candidate_id,category,amount")
          .eq("race_state", stateCfg.code)
          .eq("office", race.office);
        if (race.district) q = q.eq("district", race.district);
        return q.order("candidate_id").order("category");
      });
    },
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Money raised per candidate and month for the active race (the race
 * page's fundraising timeline): cf_contributions_monthly on the tracker,
 * hub_race_contribution_months on the Local Politics Tracker.
 */
export function useRaceContributionMonths() {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_contributions_monthly", stateCfg.source, stateCfg.code, race.office, race.district ?? null],
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<MonthRow[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchRaceContributionMonths(raceScope(stateCfg, race));
      const rows = await fetchAll<{ candidate_id: string; month: string; amount: number }>(() => {
        let q = (supabase as any)
          .from("cf_contributions_monthly")
          .select("candidate_id,month,amount")
          .eq("race_state", stateCfg.code)
          .eq("office", race.office);
        if (race.district) q = q.eq("district", race.district);
        return q.order("candidate_id").order("month");
      });
      return rows.map((r) => ({ candidate_id: r.candidate_id, month: r.month, amount: Number(r.amount ?? 0) }));
    },
  });
}

/** Dollars and gifts per candidate and donation-size bin for the active race (the size-mix chart). */
export function useRaceContributionSizes() {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_contribution_sizes", stateCfg.source, stateCfg.code, race.office, race.district ?? null],
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<SizeRow[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchRaceContributionSizes(raceScope(stateCfg, race));
      const rows = await fetchAll<SizeRow>(() => {
        let q = (supabase as any)
          .from("cf_contribution_sizes")
          .select("candidate_id,size_bin,amount,contribution_count")
          .eq("race_state", stateCfg.code)
          .eq("office", race.office);
        if (race.district) q = q.eq("district", race.district);
        return q.order("candidate_id").order("size_bin");
      });
      return rows.map((r) => ({ ...r, amount: Number(r.amount ?? 0), contribution_count: Number(r.contribution_count ?? 0) }));
    },
  });
}

export function useExpenditureTotals(candidateId: string | undefined) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_expenditures_totals", stateCfg.source, candidateId],
    enabled: !!candidateId,
    queryFn: async (): Promise<{ totalSpent: number }> => {
      if (stateCfg.source === "lpt") {
        return { totalSpent: (await lptReads.fetchCandidateFinance(candidateId!)).totalSpent };
      }
      // From the matview: selecting every expenditure row for a candidate was
      // capped at 1,000 rows, under-reporting anyone who spends a lot.
      const { data, error } = await (supabase as any)
        .from("cf_expenditures_summary")
        .select("total_spent")
        .eq("candidate_id", candidateId);
      if (error) throw error;
      const totalSpent = (data ?? []).reduce(
        (s: number, r: { total_spent: number }) => s + Number(r.total_spent ?? 0),
        0,
      );
      return { totalSpent };
    },
  });
}

// ---------------------------------------------------------------------------
// Independent expenditures
// ---------------------------------------------------------------------------

export function useIEByCandidate() {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_ie_by_candidate", stateCfg.source, stateCfg.code, race.office, race.district ?? null],
    queryFn: async (): Promise<TxIeByCandidate[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchIeByCandidate(raceScope(stateCfg, race));
      // The matview spans every race we track; scope to this race.
      const { data: cands, error: candErr } = await scopeToRace(
        (supabase as any).from("cf_candidates").select("id"),
        stateCfg,
        race,
      );
      if (candErr) throw candErr;
      const ids = ((cands ?? []) as { id: string }[]).map((c) => c.id);
      if (!ids.length) return [];
      const { data, error } = await (supabase as any)
        .from("cf_ie_by_candidate")
        .select("*")
        .in("candidate_id", ids);
      if (error) throw error;
      return (data ?? []) as TxIeByCandidate[];
    },
  });
}

export function useIEForCandidate(candidateId: string | undefined, limit = 50) {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_ie_for_candidate", stateCfg.source, candidateId, limit],
    enabled: !!candidateId,
    queryFn: async (): Promise<TxIeRow[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchIeForCandidate(stateCfg.code, candidateId!, limit);
      const { data, error } = await (supabase as any)
        .from("cf_independent_expenditures")
        .select(
          "id,ie_filer_ident,target_candidate_id,support_oppose,amount,expenditure_date,description,cycle,cf_ie_committees(name)",
        )
        .eq("target_candidate_id", candidateId)
        .order("expenditure_date", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return ((data ?? []) as any[]).map((r) => ({
        id: r.id,
        ie_filer_ident: r.ie_filer_ident,
        target_candidate_id: r.target_candidate_id,
        support_oppose: r.support_oppose,
        amount: Number(r.amount ?? 0),
        expenditure_date: r.expenditure_date,
        description: r.description,
        cycle: r.cycle,
        committee_name: r.cf_ie_committees?.name ?? null,
      }));
    },
  });
}

export function useTopIECommittees(limit = 15) {
  const stateCfg = useStateConfig();
  const race = useRaceConfig();
  return useQuery({
    queryKey: ["cf_ie_top_committees", stateCfg.source, stateCfg.code, race.office, stateCfg.source === "lpt" ? race.district ?? null : null, limit],
    queryFn: async (): Promise<
      {
        filer_id: string;
        name: string;
        total_amount: number;
        supporting: number;
        opposing: number;
        transaction_count: number;
      }[]
    > => {
      if (stateCfg.source === "lpt") return lptReads.fetchTopIeCommittees(raceScope(stateCfg, race), limit);
      const { data, error } = await (supabase as any)
        .from("cf_independent_expenditures")
        .select("ie_filer_ident,support_oppose,amount,cf_ie_committees(name),cf_candidates!inner(office,state)")
        .eq("cf_candidates.state", stateCfg.code)
        .eq("cf_candidates.office", race.office)
        .limit(10000);
      if (error) throw error;
      const totals = new Map<
        string,
        { name: string; total: number; sup: number; opp: number; count: number }
      >();
      for (const r of (data ?? []) as any[]) {
        const id = r.ie_filer_ident;
        if (id == null) continue;
        const name = r.cf_ie_committees?.name ?? `Filer ${id}`;
        const amount = Number(r.amount ?? 0);
        const existing = totals.get(id) ?? { name, total: 0, sup: 0, opp: 0, count: 0 };
        existing.total += amount;
        existing.count += 1;
        if ((r.support_oppose ?? "").toUpperCase() === "S") existing.sup += amount;
        if ((r.support_oppose ?? "").toUpperCase() === "O") existing.opp += amount;
        totals.set(id, existing);
      }
      return [...totals.entries()]
        .map(([filer_id, v]) => ({
          filer_id,
          name: v.name,
          total_amount: v.total,
          supporting: v.sup,
          opposing: v.opp,
          transaction_count: v.count,
        }))
        .sort((a, b) => b.total_amount - a.total_amount)
        .slice(0, limit);
    },
  });
}

// ---------------------------------------------------------------------------
// Committees & organizations (state-level /committees page)
// ---------------------------------------------------------------------------

export type CommitteeSplit = {
  candidate_id: string;
  contribution_count: number;
  total_amount: number;
  last_contribution_date: string | null;
};

/** One row of the cf_committee_donors matview: an organizational donor, state-wide. */
export type CommitteeDonor = {
  rn: number;
  state: string;
  norm_key: string;
  name: string;
  city: string | null;
  contributor_state: string | null;
  contribution_count: number;
  total_amount: number;
  candidate_count: number;
  first_contribution_date: string | null;
  last_contribution_date: string | null;
  splits: CommitteeSplit[];
};

/**
 * Every committee / PAC / organization that has given to any tracked
 * candidate in the state, with its per-candidate breakdown, biggest first.
 * From the cf_committee_donors matview (refreshed nightly with the other
 * finance views); a state has a few thousand rows at most, so the page
 * fetches them all and searches client-side.
 */
export function useCommitteeDonors() {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_committee_donors", stateCfg.source, stateCfg.code],
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<CommitteeDonor[]> => {
      if (stateCfg.source === "lpt") return lptReads.fetchCommitteeDonors(stateCfg.code);
      const rows = await fetchAll<CommitteeDonor>(() =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any)
          .from("cf_committee_donors")
          .select(
            "rn,state,norm_key,name,city,contributor_state,contribution_count,total_amount,candidate_count,first_contribution_date,last_contribution_date,splits",
          )
          .eq("state", stateCfg.code)
          .order("total_amount", { ascending: false })
          .order("rn"),
      );
      return rows.map((r) => ({
        ...r,
        total_amount: Number(r.total_amount ?? 0),
        splits: ((r.splits ?? []) as CommitteeSplit[]).map((s) => ({
          ...s,
          total_amount: Number(s.total_amount ?? 0),
        })),
      }));
    },
  });
}

/**
 * The state's whole roster (every office and district), for pages that
 * resolve candidate ids outside any one race — e.g. a committee's
 * per-candidate breakdown. Light columns only.
 */
export function useStateCandidates() {
  const stateCfg = useStateConfig();
  return useQuery({
    queryKey: ["cf_state_candidates", stateCfg.source, stateCfg.code],
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<TxCandidate[]> =>
      (await (stateCfg.source === "lpt"
        ? lptReads.fetchStateCandidates(stateCfg.code)
        : fetchAll<TxCandidate>(() =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any)
          .from("cf_candidates")
          .select("id,slug,name,party,photo_url_thumb,state,office,district,status,featured")
          .eq("state", stateCfg.code)
          .order("name"),
      ))).map(withWinnerStatus),
  });
}
