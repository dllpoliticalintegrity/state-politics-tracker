import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { STATES, liveElectionYears, liveStates, type StateConfig } from "@/states/registry";
import CandidateSearch from "@/components/CandidateSearch";
import MidtermsCountdown from "@/components/MidtermsCountdown";
import CongressLookup from "@/components/CongressLookup";
import PoweredBy from "@/components/PoweredBy";

// Candidate search covers the live states whose pages read the tracker
// database (Oregon still reads the Local Politics Tracker).
const SEARCH_STATES = liveStates().filter((s) => s.source === "tracker").map((s) => s.code);
import { usePublishedSites } from "@/hooks/usePublishedSites";

const STATUS_LABEL: Record<StateConfig["status"], string> = {
  live: "Dashboard live",
  external: "Separate site",
  ready: "Pipeline ready",
  planned: "Not yet covered",
};

const DOT_CLASS: Record<StateConfig["status"], string> = {
  live: "bg-primary",
  external: "border-2 border-primary bg-transparent",
  ready: "bg-warning",
  planned: "bg-border",
};

export default function StatePicker() {
  const sites = usePublishedSites();
  return (
    <div className="min-h-[80vh]">
      <section className="container pt-3 md:pt-4 pb-8 max-w-3xl text-center space-y-4">
        <PoweredBy />
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {liveElectionYears()} state races
        </p>
        <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">
          Who's winning your state — and who's paying for it
        </h1>
        <p className="text-base text-muted-foreground max-w-xl mx-auto">
          State-level polling averages, campaign spending, and Super PAC spending — synced from each state's disclosure agency and FiftyPlusOne.
        </p>
        <CandidateSearch states={SEARCH_STATES} placeholder="Search any candidate by name" mobilePlaceholder="Search candidates" className="pt-2" />
        <MidtermsCountdown />
        <CongressLookup />
      </section>

      <section className="container pb-4">
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
          {(["live", "external", "ready", "planned"] as const)
            .filter((status) => STATES.some((s) => s.status === status))
            .map((status) => (
              <span key={status} className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${DOT_CLASS[status]}`} />
                {status === "external" ? "Tracked on a separate site" : STATUS_LABEL[status]}
              </span>
            ))}
        </div>
      </section>

      <section className="container pb-16 pt-6">
        <div className="grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
          {STATES.map((s) => (
            <StateTile key={s.code} state={s} ownSite={sites[s.code]} />
          ))}
        </div>
      </section>
    </div>
  );
}

function StateTile({ state, ownSite }: { state: StateConfig; ownSite?: string }) {
  const inner = (
    <>
      <div className="font-mono text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
        {state.code}
      </div>
      <div className="font-display text-base font-semibold mb-1.5">{state.name}</div>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={`h-2 w-2 rounded-full shrink-0 ${DOT_CLASS[state.status]}`} />
        {STATUS_LABEL[state.status]}
        {state.status === "external" && <ExternalLink className="h-3 w-3" />}
      </div>
    </>
  );

  const base = "block rounded-md border bg-card p-3 text-left";

  switch (state.status) {
    case "live": {
      const tileClass = `${base} border-primary shadow-[0_1px_0_hsl(var(--primary))] hover:bg-accent`;
      // A state with a dedicated site (michiganpoliticstracker.com) opens
      // that site by default; the hub's own /:state page stays one small
      // link away.
      return ownSite ? (
        <div className="relative">
          <a href={ownSite} className={tileClass} title={`Open ${state.name}'s own site`}>
            {inner}
          </a>
          <Link
            to={`/${state.code}`}
            className="absolute top-2 right-2 inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
            title={`View ${state.name} on this site`}
          >
            View here
          </Link>
        </div>
      ) : (
        <Link to={`/${state.code}`} className={tileClass}>
          {inner}
        </Link>
      );
    }
    case "external":
      return (
        <a
          href={state.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${base} border-dashed border-primary hover:bg-accent`}
        >
          {inner}
        </a>
      );
    case "ready":
      return (
        <Link to={`/${state.code}`} className={`${base} hover:bg-accent`}>
          {inner}
        </Link>
      );
    default:
      return <div className={`${base} opacity-55`}>{inner}</div>;
  }
}
