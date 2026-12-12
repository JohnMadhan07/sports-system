// Scorer pages: /score lists the events the organiser made you a scorer for; /score/:slug shows
// the matches on court there with the score keeper. Nothing else of the event can be changed here.
import { Link, Navigate, useParams } from "react-router";
import { formatDate } from "../api.ts";
import { useSession } from "../session.tsx";
import { Pill, Shell } from "../ui.tsx";
import { ScorerCourts } from "./AdminCourts.tsx";

export function ScoreList() {
  const { me, loading } = useSession();
  if (loading) return <div className="min-h-screen bg-bg" />;
  if (!me) return <Navigate to="/login" replace />;
  const events = me.scoring ?? [];
  if (events.length === 1) return <Navigate to={`/score/${events[0]!.slug}`} replace />;
  return (
    <Shell>
      <h1 className="m-0 font-display text-[2.5rem] font-normal leading-none">Scoring</h1>
      {events.length ? (
        <ul className="m-0 mt-8 list-none border-t border-line p-0">
          {events.map((e) => (
            <li key={e.slug} className="border-b border-line">
              <Link to={`/score/${e.slug}`} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-2 py-4 text-ink no-underline hover:bg-surface-hover">
                <span className="w-[120px] font-mono text-sm text-ink-label">{formatDate(e.startsOn)}</span>
                <span className="flex-[1_1_200px] text-lg font-semibold">{e.name}</span>
                {e.status === "in_progress" && <Pill tone="volt">Live</Pill>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-ink-label">You aren't a scorer for any event. The organiser adds scorers by mobile number.</p>
      )}
    </Shell>
  );
}

export function ScoreEvent() {
  const { slug } = useParams();
  const { me, loading } = useSession();
  if (loading) return <div className="min-h-screen bg-bg" />;
  if (!me) return <Navigate to="/login" replace />;
  const ev = me.scoring?.find((e) => e.slug === slug);
  return (
    <Shell>
      {(me.scoring?.length ?? 0) > 1 && (
        <Link to="/score" className="font-mono text-xs uppercase text-ink-label no-underline hover:text-ink">← My events</Link>
      )}
      <h1 className="m-0 mt-4 font-display text-[2.25rem] font-normal leading-[1.05]">{ev?.name ?? "Scoring"}</h1>
      <p className="mt-3 text-sm text-ink-label">
        Tap + for each rally won. Finish saves the final score; the <Link to={`/t/${slug}`} className="text-ink-soft">live page</Link> updates for everyone.
      </p>
      <ScorerCourts slug={slug!} />
    </Shell>
  );
}
