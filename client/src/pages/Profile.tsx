import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { api, ApiError, type PlayerRating, type PublicPlayer } from "../api.ts";
import { useSession } from "../session.tsx";
import { Shell, btnSecondary } from "../ui.tsx";

const KIND_LABEL = { doubles: "Doubles", mixed: "Mixed doubles" } as const;

function RatingCard({ r }: { r: PlayerRating }) {
  return (
    <div className="rounded-[14px] border border-line bg-surface p-6">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs uppercase text-ink-label">{KIND_LABEL[r.kind]}</span>
        {r.provisional && (
          <span className="rounded-[3px] border border-ink-faint px-2 py-1 font-mono text-[11px] uppercase text-ink-soft">Provisional</span>
        )}
      </div>
      <div className="mt-5 font-display text-[5rem] leading-none text-volt text-glow-sm">{r.grade}</div>
      <div className="mt-2 font-mono text-2xl text-ink">{r.rating}</div>
      <div className="mt-4 font-mono text-xs text-ink-label">
        {r.eventsPlayed === 0 ? "No ranked events yet" : `${r.eventsPlayed} ranked event${r.eventsPlayed === 1 ? "" : "s"}`}
        {r.peakGrade !== r.grade && ` · Peak ${r.peakGrade}`}
      </div>
    </div>
  );
}

function PlayerView({ player, own }: { player: Pick<PublicPlayer, "name" | "ratings">; own?: boolean }) {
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
    </>
  );
}

export function MyProfile() {
  const { me, loading } = useSession();
  if (loading) return null;
  if (!me) return <Navigate to="/login" replace />;
  if (!me.onboarded) return <Navigate to="/welcome" replace />;
  return (
    <Shell>
      <PlayerView player={{ name: me.name ?? "", ratings: me.ratings }} own />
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
    api<PublicPlayer>(`/players/${id}`)
      .then(setPlayer)
      .catch((err) => setError(err instanceof ApiError && err.status !== 500 ? "Player not found." : "Couldn't load this player."));
  }, [id]);

  return <Shell>{error ? <p className="text-ink-muted">{error}</p> : player ? <PlayerView player={player} /> : null}</Shell>;
}
