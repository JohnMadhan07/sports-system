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
  const cls = "size-24 rounded-full shadow-glow-card sm:size-36";
  if (photoUrl) return <img src={photoUrl} alt="" className={`${cls} object-cover`} />;
  return (
    <span aria-hidden className={`${cls} inline-flex items-center justify-center bg-volt font-display text-4xl text-on-volt sm:text-6xl`}>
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
    <span className="relative inline-flex size-11 items-center justify-center sm:size-14" aria-label={grade ? `Grade ${grade}` : "Unrated"}>
      <svg viewBox="0 0 56 56" className="absolute inset-0 size-full" aria-hidden>
        <polygon
          points="28,3 50,15.5 50,40.5 28,53 6,40.5 6,15.5"
          fill={grade ? "rgba(255,229,0,0.08)" : "none"}
          stroke={grade ? "var(--color-volt)" : "var(--color-ink-faint)"}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      <span className={`relative font-display text-xl leading-none sm:text-2xl ${grade ? "text-volt text-glow-sm" : "text-ink-faint"}`}>{grade ?? "?"}</span>
    </span>
  );
}

type KindStats = { matches: number; wins: number };

function Stat({ value, label, short, first }: { value: string; label: string; short?: string; first?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col items-center justify-center px-1 text-center ${first ? "sm:border-l sm:border-line" : "border-l border-line"}`}>
      <span className="font-mono text-[1.35rem] leading-none text-ink sm:text-[1.75rem]">{value}</span>
      <span className="mt-2 whitespace-nowrap text-xs text-ink-label sm:text-sm">
        {short ? (
          <>
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          label
        )}
      </span>
    </div>
  );
}

function SkelStat() {
  return (
    <div className="flex flex-col items-center justify-center border-l border-line">
      <span className="rz-skel h-6 w-12 rounded sm:h-7" />
      <span className="mt-2 h-4" />
    </div>
  );
}

function StatsCard({ ratings, stats }: { ratings: PlayerRating[]; stats: Record<RatingKind, KindStats> | null }) {
  return (
    <div className="mx-auto mt-6 w-full max-w-[720px] rounded-[20px] sm:mt-8 border border-line bg-surface px-4 sm:px-8">
      {KINDS.map((kind, i) => {
        const r = ratings.find((x) => x.kind === kind);
        const s = stats?.[kind];
        return (
          <div
            key={kind}
            className={`py-5 sm:grid sm:grid-cols-[120px_repeat(3,minmax(0,1fr))] sm:items-center sm:py-6 ${i ? "border-t border-line" : ""}`}
          >
            {/* Mobile: badge + label header row. Desktop: a left column. */}
            <div className="flex items-center gap-3 sm:flex-col sm:gap-2 sm:pr-2">
              <span className="order-2 text-base font-semibold text-ink sm:order-1 sm:font-normal">{TAB_LABEL[kind]}</span>
              <span className="order-1 sm:order-2"><GradeBadge grade={r?.grade ?? null} /></span>
              {r?.provisional && (
                <span className="order-3 ml-auto rounded-[3px] border border-line-strong px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-label sm:ml-0 sm:border-0 sm:p-0">
                  Provisional
                </span>
              )}
            </div>
            <div className="mt-4 grid grid-cols-3 sm:col-span-3 sm:mt-0 sm:grid-cols-subgrid">
              <Stat value={r ? String(r.rating) : "—"} label="rating" first />
              {s ? (
                <>
                  <Stat value={String(s.matches)} label="matches" />
                  <Stat value={s.matches ? `${Math.round((s.wins / s.matches) * 100)}%` : "—"} label="win rate" short="win %" />
                </>
              ) : (
                <>
                  <SkelStat />
                  <SkelStat />
                </>
              )}
            </div>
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
          className={`cursor-pointer rounded-full border-0 px-4 py-1.5 text-sm font-semibold sm:px-5 sm:py-2 sm:text-[15px] transition-colors ${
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
    <section className="mx-auto mt-12 w-full max-w-[720px] sm:mt-14">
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
              <li key={m.matchId} className="flex items-start gap-3 border-b border-line px-3 py-3 last:border-b-0 sm:items-center sm:gap-4 sm:px-4">
                <span
                  className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs ${
                    m.won ? "bg-volt text-on-volt" : "border border-line-strong text-ink-label"
                  }`}
                >
                  {m.won ? "W" : "L"}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                  <span className="min-w-0 flex-1 text-[15px] leading-snug">
                    with <Link to={`/p/${m.partner.id}`} className="text-ink no-underline hover:text-volt">{m.partner.name}</Link>{" "}
                    <span className="text-ink-label">v</span>{" "}
                    {m.opponents.map((o, i) => (
                      <span key={o.id}>
                        {i > 0 && " / "}
                        <Link to={`/p/${o.id}`} className="text-ink no-underline hover:text-volt">{o.name}</Link>
                      </span>
                    ))}
                  </span>
                  <span className="flex items-center gap-3 font-mono text-[13px] sm:text-sm">
                    <span className="whitespace-nowrap text-xs text-ink-label">{m.stage === "group" ? `Group ${m.groupLabel}` : STAGE[m.stage]}</span>
                    <span className="whitespace-nowrap text-ink-soft">
                      {m.outcome === "walkover" ? "W/O" : m.games.map(([a, b]) => `${a}–${b}`).join(", ")}
                      {m.outcome === "retired" ? " ret." : ""}
                    </span>
                    <span className={`ml-auto w-10 text-right ${m.delta > 0 ? "text-volt" : "text-ink-soft"}`}>
                      {m.delta > 0 ? "+" : m.delta < 0 ? "−" : "±"}
                      {Math.abs(m.delta)}
                    </span>
                  </span>
                </div>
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
      <div className="flex flex-col items-center pt-2 text-center sm:pt-4">
        <Avatar name={player.name} photoUrl={player.photoUrl} />
        <h1 className="m-0 mt-5 max-w-full break-words font-display text-[1.75rem] font-normal leading-[1.15] text-balance sm:mt-6 sm:text-[2.5rem]">
          {player.gender && (
            <span className="mr-3 inline-flex align-middle">
              <GenderIcon gender={player.gender} />
            </span>
          )}
          {player.name}
        </h1>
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
      <p className="mx-auto mt-4 max-w-[720px] text-center text-[13px] leading-relaxed text-ink-label sm:mt-5 sm:text-sm">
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
