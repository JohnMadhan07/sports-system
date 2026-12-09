import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { api, ApiError, formatDate, type PlayerMatch, type PlayerRating, type PublicPlayer } from "../api.ts";
import { ShareCardButton } from "../ShareCard.tsx";
import { useApi } from "../useApi.ts";
import { useSession } from "../session.tsx";
import { Shell, btnSecondary } from "../ui.tsx";

const KIND_LABEL = { doubles: "Doubles", mixed: "Mixed doubles" } as const;

export function RatingCard({ r, rank }: { r: PlayerRating; rank?: { rank: number; of: number } | null }) {
  return (
    <div className="rounded-[14px] border border-line bg-surface p-6">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs uppercase text-ink-label">{KIND_LABEL[r.kind]}</span>
        {r.provisional && (
          <span className="rounded-[3px] border border-ink-faint px-2 py-1 font-mono text-[11px] uppercase text-ink-soft">Provisional</span>
        )}
      </div>
      <div className="mt-5 font-display text-[5rem] leading-none text-volt text-glow-sm">{r.grade}</div>
      <div className="mt-2 flex items-baseline gap-3">
        <span className="font-mono text-2xl text-ink">{r.rating}</span>
        {r.lastChange != null && (
          <span className={`font-mono text-sm ${r.lastChange > 0 ? "text-volt" : "text-ink-soft"}`}>
            {r.lastChange > 0 ? "+" : r.lastChange < 0 ? "−" : "±"}
            {Math.abs(r.lastChange)} last event
          </span>
        )}
      </div>
      <div className="mt-4 font-mono text-xs text-ink-label">
        {r.eventsPlayed === 0 ? "No ranked events yet" : `${r.eventsPlayed} ranked event${r.eventsPlayed === 1 ? "" : "s"}`}
        {r.peakGrade !== r.grade && ` · Peak ${r.peakGrade}`}
      </div>
      {rank !== undefined && (
        <div className="mt-4 border-t border-line pt-4 font-mono text-xs uppercase text-ink-label">
          {rank ? (
            <Link to="/leaderboard" className="text-ink no-underline hover:text-volt">
              <span className="text-volt">#{rank.rank}</span> of {rank.of} on the leaderboard →
            </Link>
          ) : (
            "On the leaderboard after your first ranked event"
          )}
        </div>
      )}
    </div>
  );
}

const STAGE = { group: "Group", main: "Main", plate: "Plate" } as const;

function MatchHistory({ playerId }: { playerId: string }) {
  const { data } = useApi<PlayerMatch[]>(`/players/${playerId}/matches`);
  if (!data?.length) return null;
  const byEvent = new Map<string, PlayerMatch[]>();
  for (const m of data) byEvent.set(m.event.slug, [...(byEvent.get(m.event.slug) ?? []), m]);
  return (
    <section className="mt-12">
      <h2 className="m-0 font-display text-2xl font-normal">Rated matches</h2>
      {[...byEvent.values()].map((ms) => (
        <div key={ms[0]!.event.slug} className="mt-6">
          <div className="flex flex-wrap items-baseline gap-3">
            <Link to={`/events/${ms[0]!.event.slug}`} className="text-lg font-semibold text-ink no-underline hover:text-volt">
              {ms[0]!.event.name}
            </Link>
            <span className="font-mono text-xs text-ink-label">
              {formatDate(ms[0]!.event.date)} · {ms[0]!.category}
            </span>
          </div>
          <ul className="m-0 mt-2 list-none border-t border-line p-0">
            {ms.map((m) => (
              <li key={m.matchId} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-2 py-3">
                <span className={`w-6 font-mono text-sm ${m.won ? "text-volt" : "text-ink-label"}`}>{m.won ? "W" : "L"}</span>
                <span className="flex-[1_1_260px] text-[15px]">
                  with <Link to={`/p/${m.partner.id}`} className="text-ink no-underline hover:text-volt">{m.partner.name}</Link>{" "}
                  <span className="text-ink-label">v</span> {m.opponents.map((o) => o.name).join(" / ")}
                  <span className="ml-2 font-mono text-xs text-ink-label">{m.stage === "group" ? `Group ${m.groupLabel}` : STAGE[m.stage]}</span>
                </span>
                <span className="font-mono text-sm text-ink-soft">
                  {m.outcome === "walkover" ? "W/O" : m.games.map(([a, b]) => `${a}–${b}`).join(", ")}
                  {m.outcome === "retired" ? " ret." : ""}
                </span>
                <span className={`w-14 text-right font-mono text-sm ${m.delta > 0 ? "text-volt" : "text-ink-soft"}`}>
                  {m.delta > 0 ? "+" : m.delta < 0 ? "−" : "±"}
                  {Math.abs(m.delta)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function PlayerView({ player, own }: { player: Pick<PublicPlayer, "id" | "name" | "ratings">; own?: boolean }) {
  const { signOut } = useSession();
  const navigate = useNavigate();
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="m-0 font-display text-[2.5rem] font-normal leading-[1.05] sm:text-[3.5rem]">{player.name}</h1>
        {own && (
          <div className="flex gap-3">
            <Link to="/welcome" className={btnSecondary}>Edit</Link>
            <button type="button" className={btnSecondary} onClick={() => void signOut().then(() => navigate("/"))}>
              Sign out
            </button>
          </div>
        )}
      </div>
      {player.ratings.length ? (
        <div className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
          {player.ratings.map((r) => <RatingCard key={r.kind} r={r} />)}
        </div>
      ) : (
        <p className="mt-8 text-ink-muted">No rating yet.</p>
      )}
      <p className="mt-6 max-w-[620px] text-sm leading-relaxed text-ink-label">
        Ratings change only after ranked events, from verified results. A rating stays provisional for the first 3 events.
        Category entry uses the highest grade in the last 12 months.
      </p>
      <ShareCardButton name={player.name} playerId={player.id} ratings={player.ratings} />
      <MatchHistory playerId={player.id} />
    </>
  );
}

export function MyProfile() {
  const { me, loading } = useSession();
  if (loading) return <div className="min-h-screen bg-bg" />;
  if (!me) return <Navigate to="/login" replace />;
  if (!me.onboarded) return <Navigate to="/welcome" replace />;
  return (
    <Shell>
      <PlayerView player={{ id: me.id, name: me.name ?? "", ratings: me.ratings }} own />
      <p className="mt-6 font-mono text-xs text-ink-label">
        Public profile: <Link to={`/p/${me.id}`} className="text-ink-soft">{`${location.origin}/p/${me.id}`}</Link>
      </p>
    </Shell>
  );
}

export function PublicProfile() {
  const { id } = useParams();
  const [player, setPlayer] = useState<PublicPlayer | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setPlayer(null);
    setError("");
    api<PublicPlayer>(`/players/${id}`, { page: true })
      .then(setPlayer)
      .catch((err) => setError(err instanceof ApiError && err.status !== 500 ? "Player not found." : "Couldn't load this player."));
  }, [id]);

  return <Shell>{error ? <p className="text-ink-muted">{error}</p> : player ? <PlayerView player={player} /> : null}</Shell>;
}
