import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { CandidateSummary } from "@/components/RaceSummary";

type Totals = { raised: number; spent: number; cash?: number };

const figures = (totals: Totals | undefined) => {
  const { container } = render(<CandidateSummary candidateId="a" totals={totals} funding={[]} />);
  return [...container.querySelectorAll("dd")].map((d) => d.textContent);
};

describe("a candidate's raised, spent and cash figures", () => {
  it("says there is no data instead of $0 when nothing is on record", () => {
    expect(figures({ raised: 0, spent: 0 })).toEqual(["No data yet", "No data yet", "No data yet"]);
  });

  it("keeps a zero that is measured against money raised", () => {
    expect(figures({ raised: 500, spent: 0 })).toEqual(["$500", "$0", "$500"]);
  });

  it("does not claim a candidate who spent money raised nothing", () => {
    expect(figures({ raised: 0, spent: 200 })).toEqual(["No data yet", "$200", "No data yet"]);
  });

  it("shows neither while loading", () => {
    expect(figures(undefined)).toEqual(["…", "…", "…"]);
  });
});
