import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { MIDTERMS, timeUntilMidterms, midtermsStatus } from "@/lib/midterms";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Counts down to the 2026 midterms, or to `date` (ISO) for a state that votes in another year. */
export default function MidtermsCountdown({ date = MIDTERMS }: { date?: string }) {
  const midterms = date === MIDTERMS;
  const [year, month, day] = date.split("-").map(Number);
  const monthName = MONTHS[month - 1];
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = timeUntilMidterms(now, date);
  const status = midtermsStatus(now, date);

  return (
    <div className="mx-auto flex w-fit max-w-full items-center gap-2 whitespace-nowrap border-y border-primary/25 px-1 py-3 text-xs sm:gap-3 sm:px-3 sm:text-sm">
      <p className="flex shrink-0 items-center gap-1 sm:gap-2 text-foreground">
        <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" />
        <span className="hidden sm:inline">{midterms ? "Countdown to the midterms" : "Countdown to Election Day"}</span>
        <span className="sm:hidden">{midterms ? "Midterms" : "Election"}</span>
      </p>
      <div className="text-foreground" role="timer" aria-live="off">
        {status === "upcoming" ? (
          <div className="flex items-center gap-1.5 sm:gap-3" aria-label={`${remaining.days} days, ${remaining.hours} hours, ${remaining.minutes} minutes, ${remaining.seconds} seconds`}>
            {Object.entries(remaining).map(([unit, value]) => (
              <div key={unit} className="flex items-baseline gap-0.5 sm:gap-1">
                <strong className="font-mono text-sm sm:text-base font-semibold tabular-nums text-primary">{String(value).padStart(2, "0")}</strong>
                <span className="text-[11px] text-muted-foreground"><span className="hidden sm:inline">{unit}</span><span className="sm:hidden">{unit === "minutes" ? "m" : unit.charAt(0)}</span></span>
              </div>
            ))}
          </div>
        ) : status === "today" ? (
          <strong className="text-primary">Today is Election Day</strong>
        ) : (
          <strong>{midterms ? "2026 midterms complete" : `${year} election complete`}</strong>
        )}
      </div>
      <time dateTime={date} className="text-[11px] sm:text-xs text-muted-foreground"><span className="hidden sm:inline">{`${monthName} ${day}, ${year}`}</span><span className="sm:hidden">{`${monthName.slice(0, 3)} ${day}`}</span></time>
    </div>
  );
}