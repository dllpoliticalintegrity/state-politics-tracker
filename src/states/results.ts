// Certified general-election results, shown on race pages, candidate cards and
// the state overview. They live in code rather than in cf_candidates.status
// because the nightly importers own that column, and Oregon reads another
// database; merging a change here is also the review step before it is public.
//
// To add a race: key it "<state>/<office>", copy the figures from the state's
// certified canvass, and link that canvass. Shares are percentages of all votes
// cast for the office, write-ins included, and are keyed by candidate slug.
// Never add a race before its state has certified it.

export interface RaceResult {
  /** Slug of the winner; must also be in `shares`. */
  winner: string;
  /** Percent of the vote by candidate slug, to one decimal. */
  shares: Record<string, number>;
  /** The state's own published results. */
  sourceUrl: string;
  sourceName: string;
}

const RESULTS: Record<string, RaceResult> = {
  // No ranked-choice rounds: Kreiss-Tomkins had a majority of first choices.
  "ak/governor": {
    winner: "jonathan-kreiss-tomkins",
    shares: { "jonathan-kreiss-tomkins": 51.1, "bernadette-wilson": 27.9, "dave-bronson": 13.6, "treg-taylor": 7.2 },
    sourceUrl: "https://www.elections.alaska.gov/enr/26GENR/results/ElectionSummaryReportRPT.pdf",
    sourceName: "Alaska Division of Elections",
  },
  "az/governor": {
    winner: "katie-hobbs",
    shares: { "katie-hobbs": 55.7, "andy-biggs": 42.5, "risa-lombardo-az": 1.0, "teri-hourihan-az": 0.9 },
    sourceUrl: "https://apps.azsos.gov/election/2026/canvass/2026-GE-Canvass-Signed.pdf",
    sourceName: "Arizona Secretary of State",
  },
  "ca/governor": {
    winner: "xavier-becerra",
    shares: { "xavier-becerra": 65.7, "steve-hilton": 34.3 },
    sourceUrl: "https://elections.cdn.sos.ca.gov/statewide-elections/2026-general/sov/06-sov-summary.pdf",
    sourceName: "California Secretary of State",
  },
  "fl/governor": {
    winner: "byron-donalds",
    shares: {
      "byron-donalds": 50.0, "david-jolly": 48.7, "scott-jewett-fl": 0.5, "frank-russo-fl": 0.3,
      "charles-burkett-fl": 0.2, "dean-abrams-fl": 0.2, "jeffrey-datto-fl": 0.1, "moliere-dimanche-fl": 0.1,
    },
    sourceUrl: "https://floridaelectionwatch.gov/StateOffices/Governor",
    sourceName: "Florida Division of Elections",
  },
  "ga/governor": {
    winner: "keisha-lance-bottoms",
    shares: { "keisha-lance-bottoms": 54.3, "rick-jackson": 45.7 },
    sourceUrl: "https://results.sos.ga.gov/results/public/Georgia/11032026GeneralAndSpecialElection",
    sourceName: "Georgia Secretary of State",
  },
  "ia/governor": {
    winner: "rob-sand",
    shares: { "rob-sand": 55.5, "zach-lahn": 44.4 },
    sourceUrl: "https://sos.iowa.gov/sites/default/files/2026-12/1.%20Canvass%20Summary.pdf",
    sourceName: "Iowa Secretary of State",
  },
  "mi/governor": {
    winner: "jocelyn-benson",
    shares: { "jocelyn-benson": 54.6, "john-james": 43.7 },
    sourceUrl: "https://mvic.sos.state.mi.us/votehistory/Index?type=C&electionDate=11-3-2026",
    sourceName: "Michigan Department of State",
  },
  "oh/governor": {
    winner: "amy-acton",
    shares: { "amy-acton": 52.6, "vivek-ramaswamy": 44.1, "don-kissick": 3.3 },
    sourceUrl: "https://www.ohiosos.gov/assets/2026-11-03-certified-election-results.pdf",
    sourceName: "Ohio Secretary of State",
  },
  "or/governor": {
    winner: "tina-kotek",
    shares: { "tina-kotek": 53.3, "christine-drazan": 43.6, "brett-smith": 2.9 },
    sourceUrl: "https://sos.oregon.gov/elections/Documents/statistics/2026-November-General-Election-Official-Results.pdf",
    sourceName: "Oregon Secretary of State",
  },
  "tx/governor": {
    winner: "gina-hinojosa",
    shares: { "gina-hinojosa": 52.8, "greg-abbott": 45.6 },
    sourceUrl: "https://www.sos.texas.gov/sites/default/files/form-library/documents/governor-statement-of-canvass-nov-3-2026-general-elec.pdf",
    sourceName: "Texas Secretary of State",
  },
  "wi/governor": {
    winner: "david-crowley",
    shares: { "david-crowley": 53.9, "tom-tiffany": 45.9 },
    sourceUrl: "https://elections.wi.gov/election-result/november-3-2026-general-election-results",
    sourceName: "Wisconsin Elections Commission",
  },
};

export const resultKeys = () => Object.keys(RESULTS);

/** The certified result of a race, or null while there is none to show. */
export function raceResult(state: string, race: { office: string; district?: string | null }): RaceResult | null {
  return RESULTS[[state, race.office, race.district].filter(Boolean).join("/")] ?? null;
}

/** "Won" or "Lost" for a candidate who was on the decided ballot, else null. */
export function outcomeLabel(result: RaceResult | null, slug: string): "Won" | "Lost" | null {
  if (!result || !(slug in result.shares)) return null;
  return result.winner === slug ? "Won" : "Lost";
}
