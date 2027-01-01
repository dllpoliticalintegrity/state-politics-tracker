import { NEWSLETTER_SIGNUP_URL } from "@/lib/links";
import { Link } from "react-router-dom";
import { useActiveState, useStateBase } from "@/states/StateContext";
import { ALL_STATES_URL, SITE_STATE, isSingleStateSite } from "@/states/site";
import { useSiteConfig } from "@/hooks/useSiteConfig";
import { liveElectionYears, stateElectionYear, statePollingLabel, stateRacesLabel } from "@/states/registry";

export function Footer() {
  const activeState = useActiveState();
  const stateBase = useStateBase();
  const chrome = useSiteConfig(isSingleStateSite ? SITE_STATE : null);
  const navRaces = isSingleStateSite ? chrome.races : activeState?.races ?? [];

  // Same fixed site menu as the header: the state's races, then About.
  const links = activeState
    ? [
        ...navRaces.map((r) => ({ to: `${stateBase}/${r.office}`, label: r.title })),
        ...(activeState.chambers ?? []).map((c) => ({ to: `${stateBase}/${c.office}`, label: c.title })),
        { to: `${stateBase}/about`, label: "About & methodology" },
      ]
    : [];

  return (
    <footer className="border-t mt-16">
      <div className="container py-10 space-y-8">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-8">
          <div className="max-w-sm space-y-2">
            <div className="font-display text-lg font-bold">{chrome.siteName}</div>
            <p className="text-sm text-muted-foreground">
              {chrome.tagline ??
                (SITE_STATE
                ? `A public-interest dashboard following the money and polling in ${SITE_STATE.name}'s ${stateElectionYear(SITE_STATE)} ${stateRacesLabel(SITE_STATE)}, from the Political Integrity Project.`
                : `A public-interest dashboard following the money and polling in ${liveElectionYears()} state races across the country, from the Political Integrity Project.`)}
            </p>
            <p className="text-sm text-muted-foreground">
              <a
                href={NEWSLETTER_SIGNUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Get updates by email →
              </a>
            </p>
          </div>
          <nav aria-label="Footer" className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-sm break-words md:gap-x-10">
            {links.map(({ to, label }) => (
              <Link key={to} to={to} className="text-muted-foreground hover:text-foreground">
                {label}
              </Link>
            ))}
            {ALL_STATES_URL &&
              (isSingleStateSite ? (
                <a href={ALL_STATES_URL} className="text-muted-foreground hover:text-foreground">
                  All states
                </a>
              ) : (
                <Link to={ALL_STATES_URL} className="text-muted-foreground hover:text-foreground">
                  All states
                </Link>
              ))}
            <a
              href="mailto:team@politicalintegrity.us"
              className="text-muted-foreground hover:text-foreground"
            >
              Contact us
            </a>
          </nav>
        </div>
        <div className="pt-6 border-t text-xs text-muted-foreground space-y-1">
          <p>
            {activeState?.agency
              ? `Updated nightly from the ${activeState.agency.name}${
                  statePollingLabel(activeState) ? ` and ${statePollingLabel(activeState)}` : ""
                }. `
              : "Updated nightly from each state's disclosure agency and FiftyPlusOne. "}
            Data is presented as filed; corrections and amendments appear after the next sync.
          </p>
          {chrome.creditsText && <p className="mt-1">{chrome.creditsText}</p>}
          <p>© 2026 Political Integrity Project</p>
        </div>
      </div>
    </footer>
  );
}
