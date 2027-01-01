// Certified general-election results, shown on race pages, candidate cards,
// chamber pages and the state overview. They live in code rather than in
// cf_candidates.status because the nightly importers own that column, and
// Oregon reads another database; merging a change here is also the review step
// before it is public.
//
// To add a statewide race: key it "<state>/<office>" and copy the figures from
// the state's certified canvass. Shares are percentages of all votes cast for
// the office, write-ins included, and are keyed by candidate slug; leave out
// anyone we hold no candidate record for. Legislative districts are in
// legislativeResults.ts. Never add a race before its state has certified it.
import { isOffBallot } from "@/lib/candidateStatus";
import { LEGISLATIVE_RESULTS } from "./legislativeResults";

interface Source {
  url: string;
  name: string;
}

export interface RaceResult {
  /** Slugs of the winners: one, or more where the race fills several seats. */
  winners: string[];
  /** Slugs of everyone else on the decided ballot that we hold a record for. */
  losers: string[];
  /** Percent of the vote by slug, to one decimal. Empty for legislative districts. */
  shares: Record<string, number>;
  /** Winners we hold no candidate record for, so there is no profile to link. */
  unlisted: { name: string; party: string }[];
  /** What a reader needs to know to read the result, where it isn't obvious. */
  note?: string;
  /** The state's own published results. */
  sourceUrl: string;
  sourceName: string;
}

interface StatewideResult {
  winners: string[];
  shares?: Record<string, number>;
  /** Only where there are no shares to take them from. */
  losers?: string[];
  note?: string;
  /** Where the state's general source below doesn't cover this office. */
  source?: string;
}

const SOURCES: Record<string, Source> = {
  ak: { name: "Alaska Division of Elections", url: "https://www.elections.alaska.gov/enr/26GENR/results/ElectionSummaryReportRPT.pdf" },
  az: { name: "Arizona Secretary of State", url: "https://apps.azsos.gov/election/2026/canvass/2026-GE-Canvass-Signed.pdf" },
  ca: { name: "California Secretary of State", url: "https://elections.cdn.sos.ca.gov/statewide-elections/2026-general/sov/06-sov-summary.pdf" },
  fl: { name: "Florida Division of Elections", url: "https://floridaelectionwatch.gov/StateOffices" },
  ga: { name: "Georgia Secretary of State", url: "https://results.sos.ga.gov/results/public/Georgia/11032026GeneralAndSpecialElection" },
  ia: { name: "Iowa Secretary of State", url: "https://sos.iowa.gov/sites/default/files/2026-12/1.%20Canvass%20Summary.pdf" },
  mi: { name: "Michigan Department of State", url: "https://mvic.sos.state.mi.us/votehistory/Index?type=C&electionDate=11-3-2026" },
  oh: { name: "Ohio Secretary of State", url: "https://www.ohiosos.gov/assets/2026-11-03-certified-election-results.pdf" },
  or: { name: "Oregon Secretary of State", url: "https://sos.oregon.gov/elections/Documents/statistics/2026-November-General-Election-Official-Results.pdf" },
  tx: { name: "Texas Secretary of State", url: "https://www.sos.texas.gov/sites/default/files/form-library/documents/county-by-county-canvass-report-nov-3-2026-general-elec.pdf" },
  wi: { name: "Wisconsin Elections Commission", url: "https://elections.wi.gov/election-result/november-3-2026-general-election-results" },
};

/** Chambers whose results the state publishes apart from its statewide offices. */
const CHAMBER_SOURCES: Record<string, string> = {
  "fl/state-senate": "https://floridaelectionwatch.gov/DistrictOffices/StateSenator",
  "fl/state-house": "https://floridaelectionwatch.gov/DistrictOffices/StateRepresentative",
};

const STATEWIDE: Record<string, StatewideResult> = {
  // No ranked-choice rounds: Kreiss-Tomkins had a majority of first choices.
  "ak/governor": {
    winners: ["jonathan-kreiss-tomkins"],
    shares: { "jonathan-kreiss-tomkins": 51.1, "bernadette-wilson": 27.9, "dave-bronson": 13.6, "treg-taylor": 7.2 },
  },
  "az/governor": {
    winners: ["katie-hobbs"],
    shares: { "katie-hobbs": 55.7, "andy-biggs": 42.5, "risa-lombardo-az": 1.0, "teri-hourihan-az": 0.9 },
  },
  "az/attorney-general": {
    winners: ["kris-mayes"],
    shares: { "kris-mayes": 55.5, "warren-petersen": 44.5 },
  },
  "az/secretary-of-state": {
    winners: ["adrian-fontes"],
    shares: { "adrian-fontes": 54.9, "alexander-kolodin": 43.6, "duwayne-collier-az": 1.5 },
  },
  "az/treasurer": {
    winners: ["nick-mansour-az"],
    shares: { "nick-mansour-az": 53.9, "elijah-norton-az": 46.1 },
  },
  "az/superintendent-of-education": {
    winners: ["teresa-ruiz-az"],
    shares: { "teresa-ruiz-az": 53.3, "kimberly-yee-az": 46.7 },
  },
  "az/corporation-commissioner": {
    winners: ["clara-pratte-az", "jonathon-hill-az"],
    shares: { "clara-pratte-az": 27.2, "jonathon-hill-az": 26.1, "kevin-thompson-az": 23.3, "ralph-heap-az": 21.8, "michael-cease-az": 1.5 },
    note: "Two seats were filled and each voter could choose two candidates, so shares are of all votes cast.",
  },
  "az/mine-inspector": {
    winners: ["brian-matlock-az"],
    shares: { "brian-matlock-az": 52.8, "les-presmyk-az": 47.2 },
  },
  "ca/governor": {
    winners: ["xavier-becerra"],
    shares: { "xavier-becerra": 65.7, "steve-hilton": 34.3 },
  },
  "fl/governor": {
    winners: ["byron-donalds"],
    shares: { "byron-donalds": 50.0, "david-jolly": 48.7, "scott-jewett-fl": 0.5, "frank-russo-fl": 0.3, "charles-burkett-fl": 0.2, "dean-abrams-fl": 0.2, "jeffrey-datto-fl": 0.1, "moliere-dimanche-fl": 0.1 },
    source: "https://floridaelectionwatch.gov/StateOffices/Governor",
  },
  "fl/attorney-general": {
    winners: ["james-uthmeier"],
    shares: { "james-uthmeier": 50.9, "jose-javier-rodriguez": 49.1 },
  },
  "fl/cfo": {
    winners: ["blaise-ingoglia"],
    shares: { "blaise-ingoglia": 50.9, "annette-taddeo": 49.1 },
  },
  "fl/agriculture-commissioner": {
    winners: ["wilton-simpson"],
    shares: { "wilton-simpson": 51.1, "joey-mendoza-atkins": 48.9 },
  },
  "ga/governor": {
    winners: ["keisha-lance-bottoms"],
    shares: { "keisha-lance-bottoms": 54.3, "rick-jackson": 45.7 },
  },
  "ga/lt-governor": {
    winners: ["josh-mclaurin"],
    shares: { "josh-mclaurin": 56.0, "greg-dolezal": 44.0 },
  },
  "ga/attorney-general": {
    winners: ["tanya-miller"],
    shares: { "tanya-miller": 55.6, "brian-strickland": 44.4 },
  },
  "ga/secretary-of-state": {
    winners: ["penny-brown-reynolds"],
    shares: { "penny-brown-reynolds": 55.7, "tim-fleming": 44.3 },
  },
  "ga/superintendent-of-education": {
    winners: ["lydia-powell-ga"],
    shares: { "lydia-powell-ga": 54.6, "richard-woods-ga": 45.4 },
  },
  "ga/insurance-commissioner": {
    winners: ["keisha-waites-ga"],
    shares: { "keisha-waites-ga": 54.3, "john-king-ga": 45.7 },
  },
  "ga/agriculture-commissioner": {
    winners: ["katherine-juhan-arnold-ga"],
    shares: { "katherine-juhan-arnold-ga": 53.9, "tyler-harper-ga": 46.1 },
  },
  "ga/labor-commissioner": {
    winners: ["nichole-porcher-ga"],
    shares: { "nichole-porcher-ga": 54.6, "barbara-holmes-ga": 45.4 },
  },
  "ga/public-service-commissioner": {
    winners: ["peter-hubbard-ga", "shelia-edwards-ga"],
    losers: ["joshua-tolbert-ga"],
    note: "Two separate contests: Hubbard won District 3 with 56.4% of its vote, and Edwards won District 5 with 55.3%.",
  },
  "ia/governor": {
    winners: ["rob-sand"],
    shares: { "rob-sand": 55.5, "zach-lahn": 44.4 },
  },
  "ia/attorney-general": {
    winners: ["nathan-willems-ia"],
    shares: { "nathan-willems-ia": 50.9, "brenna-bird-ia": 49.0 },
  },
  "ia/secretary-of-state": {
    winners: ["paul-pate-ia"],
    shares: { "paul-pate-ia": 53.1, "ryan-peterman-ia": 46.8 },
  },
  "ia/treasurer": {
    winners: ["roby-smith-ia"],
    shares: { "roby-smith-ia": 50.2, "john-norwood-ia": 49.7 },
  },
  "ia/auditor": {
    winners: ["taylor-wettach-ia"],
    shares: { "taylor-wettach-ia": 50.2, "chris-cournoyer-ia": 49.7 },
  },
  "ia/agriculture-commissioner": {
    winners: ["mike-naig-ia"],
    shares: { "mike-naig-ia": 52.6, "chris-jones-ia": 47.3 },
  },
  "mi/governor": {
    winners: ["jocelyn-benson"],
    shares: { "jocelyn-benson": 54.6, "john-james": 43.7 },
  },
  "mi/attorney-general": {
    winners: ["eli-savit"],
    shares: { "eli-savit": 52.5, "doug-lloyd": 44.7 },
  },
  "mi/secretary-of-state": {
    winners: ["garlin-gilchrist"],
    shares: { "garlin-gilchrist": 53.8, "anthony-forlini": 43.5 },
  },
  "oh/governor": {
    winners: ["amy-acton"],
    shares: { "amy-acton": 52.6, "vivek-ramaswamy": 44.1, "don-kissick": 3.3 },
  },
  "oh/attorney-general": {
    winners: ["john-kulewicz"],
    shares: { "john-kulewicz": 50.6, "keith-faber": 49.4 },
  },
  "oh/secretary-of-state": {
    winners: ["catherine-russo"],
    shares: { "catherine-russo": 50.5, "robert-sprague": 46.5, "tom-pruss": 3.0 },
  },
  "oh/auditor": {
    winners: ["frank-larose"],
    shares: { "frank-larose": 50.5, "annette-blackwell": 49.5 },
  },
  "oh/treasurer": {
    winners: ["seth-walsh"],
    shares: { "seth-walsh": 50.8, "jay-edwards": 49.2 },
  },
  "or/governor": {
    winners: ["tina-kotek"],
    shares: { "tina-kotek": 53.3, "christine-drazan": 43.6, "brett-smith": 2.9 },
  },
  "tx/governor": {
    winners: ["gina-hinojosa"],
    shares: { "gina-hinojosa": 52.8, "greg-abbott": 45.6 },
    source: "https://www.sos.texas.gov/sites/default/files/form-library/documents/governor-statement-of-canvass-nov-3-2026-general-elec.pdf",
  },
  "tx/lt-governor": {
    winners: ["vikki-goodwin"],
    shares: { "vikki-goodwin": 51.7, "dan-patrick": 45.6 },
  },
  "tx/attorney-general": {
    winners: ["nathan-johnson"],
    shares: { "nathan-johnson": 52.4, "mayes-middleton": 45.9 },
  },
  "tx/comptroller": {
    winners: ["sarah-eckhardt-tx"],
    shares: { "sarah-eckhardt-tx": 51.3, "donald-huffines-tx": 46.2, "victor-echavarria-tx": 1.9, "shehla-faizi-tx": 0.7 },
  },
  "tx/railroad-commissioner": {
    winners: ["jon-rosenthal-tx"],
    shares: { "jon-rosenthal-tx": 52.5, "bo-french-tx": 45.6, "arthur-dibianca-tx": 1.9 },
  },
  "tx/agriculture-commissioner": {
    winners: ["clayton-tucker-tx"],
    shares: { "clayton-tucker-tx": 51.3, "nathan-sheets-tx": 46.6, "austin-kelly-tx": 2.0 },
  },
  "tx/land-commissioner": {
    winners: ["benjamin-flores-tx"],
    shares: { "benjamin-flores-tx": 51.5, "dawn-buckingham-tx": 47.0, "neill-snider-tx": 1.6 },
  },
  "wi/governor": {
    winners: ["david-crowley"],
    shares: { "david-crowley": 53.9, "tom-tiffany": 45.9 },
  },
  "wi/lt-governor": {
    winners: ["sarah-godlewski-wi"],
    shares: { "sarah-godlewski-wi": 53.9, "david-varnam-wi": 45.9 },
    note: "Elected on one ticket with the governor.",
  },
  "wi/attorney-general": {
    winners: ["joshua-kaul-wi"],
    shares: { "joshua-kaul-wi": 54.6, "eric-toney-wi": 45.3 },
  },
  "wi/secretary-of-state": {
    winners: ["jocasta-zamarripa-wi"],
    shares: { "jocasta-zamarripa-wi": 50.6, "jay-schroeder-wi": 45.6, "pete-karas-wi": 3.8 },
  },
  "wi/treasurer": {
    winners: ["yee-xiong-wi"],
    shares: { "yee-xiong-wi": 51.7, "john-leiber-wi": 48.2 },
  },
};

export const resultKeys = () => [
  ...Object.keys(STATEWIDE),
  ...Object.entries(LEGISLATIVE_RESULTS).flatMap(([chamber, districts]) => Object.keys(districts).map((d) => `${chamber}/${d}`)),
];

/** Where a state published a chamber's results, or null while none are in. */
export function chamberSource(state: string, office: string): Source | null {
  const key = `${state}/${office}`;
  if (!LEGISLATIVE_RESULTS[key]) return null;
  return { name: SOURCES[state].name, url: CHAMBER_SOURCES[key] ?? SOURCES[state].url };
}

/** The certified result of a race, or null while there is none to show. */
export function raceResult(state: string, race: { office: string; district?: string | null }): RaceResult | null {
  const key = `${state}/${race.office}`;
  if (race.district) {
    const district = LEGISLATIVE_RESULTS[key]?.[race.district];
    const source = chamberSource(state, race.office);
    if (!district || !source) return null;
    const [winners, losers, unlisted = []] = district;
    return {
      winners, losers, shares: {},
      unlisted: unlisted.map(([name, party]) => ({ name, party })),
      note: winners.length + unlisted.length > 1 ? "This district elects two members." : undefined,
      sourceUrl: source.url, sourceName: source.name,
    };
  }
  const entry = STATEWIDE[key];
  if (!entry) return null;
  const { winners, shares = {}, note } = entry;
  return {
    winners, shares, note, unlisted: [],
    losers: entry.losers ?? Object.keys(shares).filter((slug) => !winners.includes(slug)),
    sourceUrl: entry.source ?? SOURCES[state].url, sourceName: SOURCES[state].name,
  };
}

/** "Won" or "Lost" for a candidate who was on the decided ballot, else null. */
export function outcomeLabel(result: RaceResult | null, slug: string): "Won" | "Lost" | null {
  if (result?.winners.includes(slug)) return "Won";
  return result?.losers.includes(slug) ? "Lost" : null;
}

/** Sort key, highest first: winners, then the rest by votes. Null for anyone not on the decided ballot. */
export function resultRank(result: RaceResult | null, slug: string): number | null {
  const outcome = outcomeLabel(result, slug);
  if (!outcome) return null;
  return (outcome === "Won" ? 1000 : 0) + (result!.shares[slug] ?? 0);
}

/**
 * A winner was on the ballot, whatever the candidate list says: a few rows
 * still read "not on ballot" because the importer missed a name on the state's
 * list, and would otherwise be greyed out or hidden. Applied where rows are read.
 */
export function withWinnerStatus<T extends { slug: string; status: string | null; state?: string | null; office?: string | null; district?: string | null }>(c: T): T {
  if (!isOffBallot(c.status) || !c.state || !c.office) return c;
  const won = raceResult(c.state, { office: c.office, district: c.district })?.winners.includes(c.slug);
  return won ? { ...c, status: "nominee" } : c;
}
