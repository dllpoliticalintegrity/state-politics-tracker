import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const cand = (id: string, district: string, party: string) => ({
  id, slug: `${id}-nj-hd${district}`, name: `Candidate ${id}`, party, district, status: "active", office: "state-house",
});
vi.mock("@/hooks/useCandidates", () => ({
  useChamberCandidates: () => ({
    data: [cand("A", "1", "Republican"), cand("B", "1", "Republican"), cand("C", "2", "Democrat"), cand("D", "2", "Republican")],
    isLoading: false, error: null,
  }),
  useCandidateTotals: () => ({ data: new Map([["C", { raised: 32000, spent: 0 }]]) }),
}));
vi.mock("@/components/DistrictMap", () => ({ default: () => null }));

import Chamber from "@/pages/Chamber";
import { StateProvider } from "@/states/StateContext";
import { getChamber, getState } from "@/states/registry";

describe("chamber overview with two seats per district", () => {
  it("shows running mates together, opponents as opponents, and no $0 for missing filings", () => {
    const nj = getState("nj")!;
    render(
      <MemoryRouter><StateProvider config={nj}><Chamber chamber={getChamber(nj, "state-house")!} /></StateProvider></MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /District 1 head to head: Candidate . and Candidate ./ })).toHaveTextContent("No data yet");
    const two = screen.getByRole("link", { name: /District 2 head to head: Candidate C versus Candidate D/ });
    expect(two).toHaveTextContent("$32K");
    expect(two).not.toHaveTextContent("$0");
    expect(screen.getByText(/Each district elects 2 members/)).toBeInTheDocument();
  });
});
