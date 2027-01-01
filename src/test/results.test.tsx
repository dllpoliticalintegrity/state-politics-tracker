import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RaceResultBanner from "@/components/RaceResultBanner";
import type { TxCandidate } from "@/hooks/useCandidates";
import { comparisonDefaults } from "@/lib/headToHead";
import { RaceProvider, StateProvider } from "@/states/StateContext";
import { chamberDistricts, districtRace, getState, liveStates, type RaceConfig } from "@/states/registry";
import { outcomeLabel, raceResult, resultKeys, resultRank, withWinnerStatus } from "@/states/results";

const governor = { office: "governor" };

describe("election results", () => {
  it("has a result for every live state's November 2026 governor race", () => {
    const decided = liveStates().filter((s) => s.races!.some((r) => r.office === "governor" && r.generalDate === "2026-11-03"));
    expect(decided.length).toBeGreaterThanOrEqual(11);
    for (const s of decided) expect(raceResult(s.code, governor), s.code).not.toBeNull();
  });

  it("has a result for every statewide office and every seat up on November 3, 2026", () => {
    const missing: string[] = [];
    for (const s of liveStates()) {
      for (const r of s.races!) {
        if (r.generalDate === "2026-11-03" && !raceResult(s.code, r)) missing.push(`${s.code}/${r.office}`);
      }
      for (const ch of s.chambers ?? []) {
        if (ch.generalDate !== "2026-11-03") continue;
        for (const district of chamberDistricts(ch)) {
          const r = raceResult(s.code, { office: ch.office, district });
          const seats = s.code === "az" && ch.office === "state-house" ? 2 : 1;
          if ((r?.winners.length ?? 0) + (r?.unlisted.length ?? 0) !== seats) missing.push(`${s.code}/${ch.office}/${district}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("gives winners the largest shares, a total within 100% and an https source", () => {
    for (const key of resultKeys()) {
      const [state, office, district] = key.split("/");
      const r = raceResult(state, { office, district })!;
      const shares = Object.values(r.shares);
      const all = [...r.winners, ...r.losers];
      expect(new Set(all).size, key).toBe(all.length);
      if (shares.length) {
        expect(Object.keys(r.shares).sort(), key).toEqual([...all].sort());
        const top = shares.sort((a, b) => b - a).slice(0, r.winners.length);
        expect(r.winners.map((w) => r.shares[w]).sort((a, b) => b - a), key).toEqual(top);
        expect(shares.reduce((a, b) => a + b, 0), key).toBeLessThanOrEqual(100.2); // rounding
      }
      expect(r.sourceUrl, key).toMatch(/^https:\/\//);
    }
  });

  it("shows nothing for a race without a certified result", () => {
    expect(raceResult("mi", { office: "state-board" })).toBeNull();
    expect(raceResult("mi", { office: "governor", district: "1" })).toBeNull();
    expect(raceResult("fl", { office: "state-senate", district: "1" })).toBeNull(); // not up in 2026
    expect(outcomeLabel(null, "jocelyn-benson")).toBeNull();
  });

  it("keeps a winner on the ballot when the candidate list missed them", () => {
    const row = { slug: "trenton-ashby-tx-sd3", status: "not_on_ballot", state: "tx", office: "state-senate", district: "3" };
    expect(withWinnerStatus(row).status).toBe("nominee");
    expect(withWinnerStatus({ ...row, slug: "someone-else" }).status).toBe("not_on_ballot");
  });

  it("labels only the candidates on the decided ballot", () => {
    const r = raceResult("tx", governor);
    expect(outcomeLabel(r, "gina-hinojosa")).toBe("Won");
    expect(outcomeLabel(r, "greg-abbott")).toBe("Lost");
    expect(outcomeLabel(r, "andrew-white")).toBeNull();
  });

  it("pairs the winner with the runner-up, whoever led the polls", () => {
    const result = raceResult("ak", governor);
    const c = (slug: string, party: string) => ({ id: slug, slug, name: slug, party, status: "won_primary" });
    const pair = comparisonDefaults(
      [c("treg-taylor", "Republican"), c("dave-bronson", "Republican"), c("bernadette-wilson", "Republican"), c("jonathan-kreiss-tomkins", "Democrat")],
      () => 0, (x) => (x.slug === "treg-taylor" ? 60 : 1), (x) => resultRank(result, x.slug),
    );
    expect(pair.map((x) => x.slug)).toEqual(["jonathan-kreiss-tomkins", "bernadette-wilson"]);
  });

  it("says who won, by how much, and links the state's results", () => {
    const tx = getState("tx")!;
    const result = raceResult("tx", governor)!;
    const c = (slug: string, name: string, party: string) => ({ slug, name, party }) as TxCandidate;
    render(
      <MemoryRouter>
        <StateProvider config={tx}>
          <RaceProvider race={tx.races!.find((r) => r.office === "governor")!}>
            <RaceResultBanner result={result} candidates={[c("greg-abbott", "Greg Abbott", "Republican"), c("gina-hinojosa", "Gina Hinojosa", "Democrat")]} />
          </RaceProvider>
        </StateProvider>
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Election result")).toHaveTextContent("Gina Hinojosa wonDemocrat, with 52.8% of the vote to Greg Abbott’s 45.6%");
    expect(screen.getByRole("link", { name: /Texas Secretary of State/ })).toHaveAttribute("href", result.sourceUrl);
  });

  const banner = (state: string, race: RaceConfig, candidates: TxCandidate[]) => render(
    <MemoryRouter>
      <StateProvider config={getState(state)!}>
        <RaceProvider race={race}>
          <RaceResultBanner result={raceResult(state, race)!} candidates={candidates} />
        </RaceProvider>
      </StateProvider>
    </MemoryRouter>,
  );
  const chamber = (state: string, office: string) => getState(state)!.chambers!.find((c) => c.office === office)!;
  const row = (slug: string, name: string, party: string) => ({ slug, name, party }) as TxCandidate;

  it("names both winners of a two-seat race", () => {
    banner("az", getState("az")!.races!.find((r) => r.office === "corporation-commissioner")!,
      [row("clara-pratte-az", "Clara Pratte", "Democrat"), row("jonathon-hill-az", "Jonathon Hill", "Democrat")]);
    expect(screen.getByLabelText("Election result")).toHaveTextContent("Clara Pratte and Jonathon Hill wonClara Pratte: Democrat, 27.2%");
  });

  it("names a legislative winner without shares, and one we hold no record for", () => {
    const { unmount } = banner("ak", districtRace(getState("ak")!, chamber("ak", "state-house"), "1"),
      [row("jeremy-bynum-ak-hd1", "Jeremy Bynum", "Republican"), row("grant-echohawk-ak-hd1", "Grant EchoHawk", "Independent")]);
    expect(screen.getByLabelText("Election result")).toHaveTextContent("Jeremy Bynum wonRepublican, over Grant EchoHawk");
    unmount();
    banner("tx", districtRace(getState("tx")!, chamber("tx", "state-house"), "47"), []);
    expect(screen.getByLabelText("Election result")).toHaveTextContent("Pooja Sethi wonDemocrat");
    expect(screen.queryByRole("link", { name: "Pooja Sethi" })).toBeNull();
  });
});
