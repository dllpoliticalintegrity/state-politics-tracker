import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RaceResultBanner from "@/components/RaceResultBanner";
import type { TxCandidate } from "@/hooks/useCandidates";
import { comparisonDefaults } from "@/lib/headToHead";
import { RaceProvider, StateProvider } from "@/states/StateContext";
import { getState, liveStates } from "@/states/registry";
import { outcomeLabel, raceResult, resultKeys } from "@/states/results";

const governor = { office: "governor" };

describe("election results", () => {
  it("has a result for every live state's November 2026 governor race", () => {
    const decided = liveStates().filter((s) => s.races!.some((r) => r.office === "governor" && r.generalDate === "2026-11-03"));
    expect(decided.length).toBeGreaterThanOrEqual(11);
    for (const s of decided) expect(raceResult(s.code, governor), s.code).not.toBeNull();
  });

  it("names a winner with the largest share, a total within 100% and an https source", () => {
    for (const key of resultKeys()) {
      const [state, office] = key.split("/");
      const r = raceResult(state, { office })!;
      const shares = Object.values(r.shares);
      expect(r.shares[r.winner], key).toBe(Math.max(...shares));
      expect(shares.reduce((a, b) => a + b, 0), key).toBeLessThanOrEqual(100.2); // rounding
      expect(r.sourceUrl, key).toMatch(/^https:\/\//);
    }
  });

  it("shows nothing for a race without a certified result", () => {
    expect(raceResult("mi", { office: "attorney-general" })).toBeNull();
    expect(raceResult("mi", { office: "governor", district: "1" })).toBeNull();
    expect(outcomeLabel(null, "jocelyn-benson")).toBeNull();
  });

  it("labels only the candidates on the decided ballot", () => {
    const r = raceResult("tx", governor);
    expect(outcomeLabel(r, "gina-hinojosa")).toBe("Won");
    expect(outcomeLabel(r, "greg-abbott")).toBe("Lost");
    expect(outcomeLabel(r, "andrew-white")).toBeNull();
  });

  it("pairs the winner with the runner-up, whoever led the polls", () => {
    const shares = raceResult("ak", governor)!.shares;
    const c = (slug: string, party: string) => ({ id: slug, slug, name: slug, party, status: "won_primary" });
    const pair = comparisonDefaults(
      [c("treg-taylor", "Republican"), c("dave-bronson", "Republican"), c("bernadette-wilson", "Republican"), c("jonathan-kreiss-tomkins", "Democrat")],
      () => 0, (x) => (x.slug === "treg-taylor" ? 60 : 1), (x) => shares[x.slug] ?? null,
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
});
