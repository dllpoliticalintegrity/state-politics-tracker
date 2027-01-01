/** The 2026 midterms: the default election for pages without one of their own. */
export const MIDTERMS = "2026-11-03";

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m - 1, d];
}

/** Time remaining until an election date (ISO) at midnight in the reader's time zone. */
export function timeUntilMidterms(now = new Date(), date = MIDTERMS) {
  const secondsLeft = Math.max(0, Math.floor((new Date(...parts(date)).getTime() - now.getTime()) / 1_000));
  return {
    days: Math.floor(secondsLeft / 86_400),
    hours: Math.floor((secondsLeft % 86_400) / 3_600),
    minutes: Math.floor((secondsLeft % 3_600) / 60),
    seconds: secondsLeft % 60,
  };
}

export function midtermsStatus(now = new Date(), date = MIDTERMS): "upcoming" | "today" | "past" {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const electionDay = Date.UTC(...parts(date));
  return today < electionDay ? "upcoming" : today === electionDay ? "today" : "past";
}
