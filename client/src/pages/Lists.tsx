import { Link } from "react-router";
import { formatDate, type EventSummary } from "../api.ts";
import { Leaderboard } from "../Leaderboard.tsx";
import { useApi } from "../useApi.ts";
import { Pill, Shell } from "../ui.tsx";
import { Loader } from "../Loader.tsx";

export function LeaderboardPage() {
  return (
    <Shell>
      <Leaderboard limit={500} full />
    </Shell>
  );
}

const STATUS: Record<EventSummary["status"], string> = {
  draft: "Draft",
  open: "Entries open",
  closed: "Entries closed",
  in_progress: "In progress",
  completed: "Completed",
  rated: "Results final",
};

function EventRows({ events }: { events: EventSummary[] }) {
  return (
    <ul className="m-0 mt-3 list-none border-t border-line p-0">
      {events.map((e) => (
        <li key={e.id} className="border-b border-line">
          <Link to={`/events/${e.slug}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-2 py-5 text-ink no-underline hover:bg-surface-hover">
            <span className="w-[120px] font-mono text-sm uppercase text-ink-label">{formatDate(e.startsOn)}</span>
            <span className="flex-[1_1_240px]">
              <span className="block text-xl font-semibold">{e.name}</span>
              <span className="mt-1 block text-sm text-ink-label">
                {e.entries} {e.entries === 1 ? "team" : "teams"}
                {e.venue ? ` · ${e.venue}` : ""}
              </span>
            </span>
            <Pill tone={e.registrationOpen ? "volt" : "muted"}>
              {e.registrationOpen ? `${e.spotsLeft} places left` : STATUS[e.status]}
            </Pill>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function EventsPage() {
  const { data: events } = useApi<EventSummary[]>("/events");
  const done = (e: EventSummary) => e.status === "completed" || e.status === "rated";
  const upcoming = events?.filter((e) => !done(e)) ?? [];
  const past = (events?.filter(done) ?? []).reverse();
  return (
    <Shell>
      <h1 className="m-0 font-display text-[2.5rem] font-normal leading-none sm:text-[3.5rem]">Events</h1>
      <h2 className="m-0 mt-10 font-display text-2xl font-normal">Upcoming</h2>
      {!events ? <Loader inline /> : !upcoming.length ? <p className="mt-3 text-ink-label">No upcoming events yet.</p> : <EventRows events={upcoming} />}
      {past.length > 0 && (
        <>
          <h2 className="m-0 mt-12 font-display text-2xl font-normal">Past results</h2>
          <EventRows events={past} />
        </>
      )}
    </Shell>
  );
}
