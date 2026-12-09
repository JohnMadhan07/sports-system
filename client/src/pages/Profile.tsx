import { useEffect, useMemo, useState } from "react";
import type { RatingKind } from "../../../shared/rating.ts";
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
const KINDS = ["doubles", "mixed"] as const satisfies readonly RatingKind[];
const TAB_LABEL = { doubles: "Doubles", mixed: "Mixed" } as const;

type ProfilePlayer = Pick<PublicPlayer, "id" | "name" | "ratings"> & {
  gender?: PublicPlayer["gender"] | null;
  photoUrl?: string | null;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

function Avatar({ name, photoUrl }: { name: string; photoUrl?: string | null }) {
  const cls = "size-32 rounded-full shadow-glow-card sm:size-36";
  if (photoUrl) return <img src={photoUrl} alt="" className={`${cls} object-cover`} />;
  return (
    <span aria-hidden className={`${cls} inline-flex items-center justify-center bg-volt font-display text-5xl text-on-volt sm:text-6xl`}>
      {initials(name)}
    </span>
  );
}

function GenderIcon({ gender }: { gender: "male" | "female" }) {
  return (
    <span
      role="img"
      aria-label={gender === "male" ? "Men's player" : "Women's player"}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] border border-line-strong bg-surface-raised text-volt"
    >
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {gender === "male" ? (
          <>
            <circle cx="10" cy="14" r="5.5" />
            <path d="M14 10l6-6M15 4h5v5" />
          </>
        ) : (
          <>
            <circle cx="12" cy="9" r="5.5" />
            <path d="M12 14.5V21M9 18h6" />
          </>
        )}
      </svg>
    </span>
  );
}

/** Hexagon grade badge: volt letter when graded, a faint "?" when not. */
function GradeBadge({ grade }: { grade: string | null }) {
  return (
    <span className="relative inline-flex size-14 items-center justify-center" aria-label={grade ? `Grade ${grade}` : "Unrated"}>
      <svg viewBox="0 0 56 56" className="absolute inset-0 size-full" aria-hidden>
        <polygon
          points="28,3 50,15.5 50,40.5 28,53 6,40.5 6,15.5"
          fill={grade ? "rgba(255,229,0,0.08)" : "none"}
          stroke={grade ? "var(--color-volt)" : "var(--color-ink-faint)"}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      <span className={`relative font-display text-2xl leading-none ${grade ? "text-volt text-glow-sm" : "text-ink-faint"}`}>{grade ?? "?"}</span>
    </span>
  );
}

type KindStats = { matches: number; wins: number };

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center justify-center border-l border-line px-1 text-center">
      <span className="font-mono text-xl text-ink sm:text-[1.75rem]">{value}</span>
      <span className="mt-1 text-[13px] text-ink-label sm:text-sm">{label}</span>
    </div>
  );
}

function StatsCard({ ratings, stats }: { ratings: PlayerRating[]; stats: Record<RatingKind, KindStats> | null }) {
  return (
    <div className="mx-auto mt-8 w-full max-w-[720px] rounded-[20px] border border-line bg-surface px-4 sm:px-8">
      {KINDS.map((kind, i) => {
        const r = ratings.find((x) => x.kind === kind);
        const s = stats?.[kind];
        return (
          <div key={kind} className={`grid grid-cols-[76px_repeat(3,minmax(0,1fr))] items-center py-6 sm:grid-cols-[120px_repeat(3,minmax(0,1fr))] ${i ? "border-t border-line" : ""}`}>
            <div className="flex flex-col items-center gap-2 pr-2">
              <span className="text-sm text-ink sm:text-base">{TAB_LABEL[kind]}</span>
              <GradeBadge grade={r?.grade ?? null} />
              {r?.provisional && <span className="font-mono text-[10px] uppercase tracking-wide text-ink-label">Provisional</span>}
            </div>
            <Stat value={r ? String(r.rating) : "—"} label="rating" />
            {s ? (
              <>
                <Stat value={String(s.matches)} label="matches" />
                <Stat value={s.matches ? `${Math.round((s.wins / s.matches) * 100)}%` : "—"} label="win rate" />
              </>
            ) : (
              <>
                <div className="flex justify-center border-l border-line"><span className="rz-skel h-7 w-10 rounded" /></div>
                <div className="flex justify-center border-l border-line"><span className="rz-skel h-7 w-14 rounded" /></div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function KindToggle({ value, onChange }: { value: RatingKind; onChange: (k: RatingKind) => void }) {
  return (
    <div role="group" aria-label="Match type" className="inline-flex rounded-full border border-line-strong bg-surface p-1">
      {KINDS.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={`cursor-pointer rounded-full border-0 px-5 py-2 text-[15px] font-semibold transition-colors ${
            value === k ? "bg-volt text-on-volt" : "bg-transparent text-ink-soft hover:text-ink"
          }`}
        >
          {TAB_LABEL[k]}
        </button>
      ))}
    </div>
  );
}

function MatchHistory({ matches }: { matches: PlayerMatch[] }) {
  const [kind, setKind] = useState<RatingKind>(() =>
    matches.filter((m) => m.kind === "mixed").length > matches.filter((m) => m.kind === "doubles").length ? "mixed" : "doubles",
  );
  const shown = matches.filter((m) => m.kind === kind);
  const byEvent = new Map<string, PlayerMatch[]>();
  for (const m of shown) byEvent.set(m.event.slug, [...(byEvent.get(m.event.slug) ?? []), m]);
  return (
    <section className="mx-auto mt-14 w-full max-w-[720px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="m-0 font-display text-2xl font-normal">Recent matches</h2>
        <KindToggle value={kind} onChange={setKind} />
      </div>
      {!shown.length && <p className="mt-6 text-ink-muted">No rated {TAB_LABEL[kind].toLowerCase()} matches yet.</p>}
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
          <ul className="m-0 mt-2 list-none overflow-hidden rounded-[14px] border border-line bg-surface p-0">
            {ms.map((m) => (
              <li key={m.matchId} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-3 last:border-b-0">
                <span
                  className={`inline-flex size-7 items-center justify-center rounded-full font-mono text-xs ${
                    m.won ? "bg-volt text-on-volt" : "border border-line-strong text-ink-label"
                  }`}
                >
                  {m.won ? "W" : "L"}
                </span>
                <span className="flex-[1_1_240px] text-[15px]">
                  with <Link to={`/p/${m.partner.id}`} className="text-ink no-underline hover:text-volt">{m.partner.name}</Link>{" "}
                  <span className="text-ink-label">v</span>{" "}
                  {m.opponents.map((o, i) => (
                    <span key={o.id}>
                      {i > 0 && " / "}
                      <Link to={`/p/${o.id}`} className="text-ink no-underline hover:text-volt">{o.name}</Link>
                    </span>
                  ))}
                  <span className="ml-2 whitespace-nowrap font-mono text-xs text-ink-label">{m.stage === "group" ? `Group ${m.groupLabel}` : STAGE[m.stage]}</span>
                </span>
                <span className="ml-11 font-mono text-sm text-ink-soft sm:ml-0">
                  {m.outcome === "walkover" ? "W/O" : m.games.map(([a, b]) => `${a}–${b}`).join(", ")}
                  {m.outcome === "retired" ? " ret." : ""}
                </span>
                <span className={`w-12 text-right font-mono text-sm ${m.delta > 0 ? "text-volt" : "text-ink-soft"}`}>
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

function PlayerView({ player, own }: { player: ProfilePlayer; own?: boolean }) {
  const { signOut } = useSession();
  const navigate = useNavigate();
  const { data: matches } = useApi<PlayerMatch[]>(`/players/${player.id}/matches`, { quiet: true });
  const stats = useMemo(() => {
    if (!matches) return null;
    const out: Record<RatingKind, KindStats> = { doubles: { matches: 0, wins: 0 }, mixed: { matches: 0, wins: 0 } };
    for (const m of matches) {
      out[m.kind].matches++;
      if (m.won) out[m.kind].wins++;
    }
    return out;
  }, [matches]);

  return (
    <>
      <div className="flex flex-col items-center pt-4 text-center">
        <Avatar name={player.name} photoUrl={player.photoUrl} />
        <div className="mt-6 flex max-w-full items-center justify-center gap-3">
          {player.gender && <GenderIcon gender={player.gender} />}
          <h1 className="m-0 min-w-0 break-words font-display text-[2rem] font-normal leading-[1.1] sm:text-[2.5rem]">{player.name}</h1>
        </div>
        {own && (
          <div className="mt-5 flex gap-3">
            <Link to="/welcome" className={btnSecondary}>Edit</Link>
            <button type="button" className={btnSecondary} onClick={() => void signOut().then(() => navigate("/"))}>
              Sign out
            </button>
          </div>
        )}
      </div>
      <StatsCard ratings={player.ratings} stats={stats} />
      <p className="mx-auto mt-5 max-w-[720px] text-center text-sm leading-relaxed text-ink-label">
        Ratings change only after ranked events, from verified results. A rating stays provisional for the first 3 events.
      </p>
      <div className="mx-auto max-w-[720px]">
        <ShareCardButton name={player.name} playerId={player.id} ratings={player.ratings} />
      </div>
      {matches && <MatchHistory matches={matches} />}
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
      <PlayerView player={{ id: me.id, name: me.name ?? "", gender: me.gender, photoUrl: me.photoUrl, ratings: me.ratings }} own />
      <p className="mt-10 text-center font-mono text-xs text-ink-label">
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
