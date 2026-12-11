// Public live event page (/t/:slug): no sign-in, made for phones at the venue.
// Top: every court with the match on it (live score) and the next two. Below: group tabs with
// the table and the fixtures in time order (done, live, upcoming with an estimated start).
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { formatDate, venueTime, type GameScore, type LiveData, type LiveMatch } from "../api.ts";
import { matchTag, timeline } from "../live.ts";
import { describeFormat } from "../../../shared/scoring.ts";
import { Shell } from "../ui.tsx";
import { useLive, useNow } from "../useLive.ts";

type Teams = LiveData["teams"];


const name = (teams: Teams, id: string | null) => (id ? (teams[id] ?? "?") : "To be decided");

function LiveDot() {
  return <span className="live-dot text-volt" aria-hidden="true">●</span>;
}

/** Big current-game score with earlier games beside it. */
function LiveScoreRows({ m, teams }: { m: LiveMatch; teams: Teams }) {
  const games: GameScore[] = m.liveGames?.length ? m.liveGames : [[0, 0]];
  const cur = games[games.length - 1]!;
  const done = games.slice(0, -1);
  const row = (side: 0 | 1) => {
    const leading = cur[side] > cur[1 - side]!;
    return (
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-3">
        <span className={`min-w-0 truncate text-[17px] font-semibold ${leading ? "text-ink" : "text-ink-soft"}`}>
          {name(teams, side === 0 ? m.team1Id : m.team2Id)}
        </span>
        <span className="flex gap-2 font-mono text-sm text-ink-label">
          {done.map((g, i) => (
            <span key={i} className={g[side] > g[1 - side]! ? "text-ink" : ""}>{g[side]}</span>
          ))}
        </span>
        <span
          className={`flex h-11 w-12 items-center justify-center rounded-md border-t border-line-digit bg-surface-raised font-mono text-[26px] font-medium ${
            leading ? "text-volt [text-shadow:0_0_12px_rgba(255,229,0,0.6)]" : "text-ink"
          }`}
        >
          {cur[side]}
        </span>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-2" aria-label={`Game ${games.length}: ${cur[0]} to ${cur[1]}`}>
      {row(0)}
      {row(1)}
    </div>
  );
}

function CourtCard({ c, teams }: { c: LiveData["courts"][number]; teams: Teams }) {
  return (
    <div className={`flex flex-col rounded-[12px] border bg-surface p-4 ${c.live ? "border-[#4a4720] shadow-glow-card" : "border-line"}`}>
      <div className="flex items-center justify-between font-mono text-xs uppercase">
        <span className="text-ink">Court {c.court}</span>
        {c.live ? (
          <span className="text-volt"><LiveDot /> Live · Game {c.live.liveGames?.length ?? 1}</span>
        ) : (
          <span className="text-ink-label">{c.next.length ? "Free" : "No match"}</span>
        )}
      </div>
      {c.live ? (
        <div className="mt-3">
          <div className="mb-2 font-mono text-[11px] uppercase text-ink-label">
            {c.live.categoryName} · {matchTag(c.live)}
          </div>
          <LiveScoreRows m={c.live} teams={teams} />
        </div>
      ) : (
        <p className="m-0 mt-3 text-sm text-ink-label">{c.next.length ? "Next match is called to this court." : "Nothing waiting for this court."}</p>
      )}
      {c.next.length > 0 && (
        <ol className="m-0 mt-4 flex list-none flex-col gap-2.5 border-t border-line p-0 pt-3">
          {c.next.map((m, i) => (
            <li key={m.id} className="grid grid-cols-[64px_1fr] gap-x-3 text-sm">
              <span className="font-mono text-[11px] uppercase leading-5 text-ink-label">
                {i === 0 ? "Up next" : "Then"}
                <br />
                <span className="text-ink-soft">{venueTime(m.estimate!.at)}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-ink">{name(teams, m.team1Id)}</span>
                <span className="block truncate text-ink">{name(teams, m.team2Id)}</span>
                <span className="block font-mono text-[11px] uppercase text-ink-faint">{m.categoryName} · {matchTag(m)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}


function FixtureRow({ m, teams, tag }: { m: LiveMatch; teams: Teams; tag?: string }) {
  const winner = m.result?.winner;
  const games = m.result ? (m.result.outcome === "walkover" ? null : m.result.games) : m.status === "live" ? m.liveGames : null;
  const side = (id: string | null, n: 1 | 2) => (
    <>
      <span className={`min-w-0 truncate ${winner === n ? "font-semibold text-ink" : winner ? "text-ink-muted" : "text-ink"}`}>{name(teams, id)}</span>
      <span className={`flex justify-end gap-2.5 font-mono text-sm ${m.status === "live" ? "text-volt" : "text-ink-soft"}`}>
        {games?.map((g, i) => (
          <span key={i} className={`w-5 text-right ${m.status !== "live" && g[n - 1]! > g[2 - n]! ? "text-ink" : ""}`}>{g[n - 1]}</span>
        ))}
        {m.result?.outcome === "walkover" && n === winner && <span className="text-ink-label">W/O</span>}
        {m.result?.outcome === "retired" && n !== winner && <span className="text-ink-label">ret.</span>}
      </span>
    </>
  );
  return (
    <li className={`grid grid-cols-[76px_1fr] items-center gap-x-3 border-b border-line px-1 py-3 ${m.status === "live" ? "bg-[#16160f]" : ""}`}>
      <span className="font-mono text-[11px] uppercase leading-5">
        {m.status === "done" && <span className="text-ink-faint">{m.finishedAt ? venueTime(m.finishedAt) : "Done"}</span>}
        {m.status === "live" && (
          <span className="text-volt">
            <LiveDot /> Live
            <br />
            Court {m.court}
          </span>
        )}
        {m.status === "upcoming" &&
          (m.estimate ? (
            <span className="text-ink-soft">
              {venueTime(m.estimate.at)}
              <br />
              <span className="text-ink-faint">Est · Ct {m.estimate.court}</span>
            </span>
          ) : (
            <span className="text-ink-faint">Later</span>
          ))}
      </span>
      <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-[15px]">
        {side(m.team1Id, 1)}
        {side(m.team2Id, 2)}
        {tag && <span className="col-span-2 font-mono text-[11px] uppercase text-ink-faint">{tag}</span>}
      </span>
    </li>
  );
}

function StandingsTable({ rows, teams }: { rows: LiveData["categories"][number]["groups"][number]["rows"]; teams: Teams }) {
  return (
    <table className="w-full border-collapse text-sm">
      <thead className="font-mono text-[11px] uppercase text-ink-label">
        <tr>
          <th className="w-6 py-2 text-left font-normal">#</th>
          <th className="py-2 text-left font-normal">Team</th>
          <th className="w-8 py-2 font-normal">P</th>
          <th className="w-8 py-2 font-normal">W</th>
          <th className="w-8 py-2 font-normal">L</th>
          <th className="w-14 py-2 font-normal">Games</th>
          <th className="hidden w-14 py-2 font-normal min-[400px]:table-cell">Pts +/-</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const diff = r.pointsFor - r.pointsAgainst;
          return (
            <tr key={r.teamId} className={`border-t border-line ${i < 2 ? "text-ink" : "text-ink-muted"}`}>
              <td className={`py-2.5 font-mono ${i < 2 ? "text-volt" : ""}`}>{i + 1}</td>
              <td className="max-w-0 truncate py-2.5 pr-2">{name(teams, r.teamId)}</td>
              <td className="py-2.5 text-center font-mono">{r.played}</td>
              <td className="py-2.5 text-center font-mono">{r.won}</td>
              <td className="py-2.5 text-center font-mono">{r.lost}</td>
              <td className="py-2.5 text-center font-mono">{r.gamesFor}–{r.gamesAgainst}</td>
              <td className="hidden py-2.5 text-center font-mono min-[400px]:table-cell">{diff > 0 ? `+${diff}` : diff}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function tabClass(on: boolean) {
  return `min-h-10 cursor-pointer whitespace-nowrap rounded-full border px-4 font-mono text-xs uppercase ${
    on ? "border-volt bg-volt text-on-volt" : "border-line-strong bg-transparent text-ink-soft hover:border-ink-faint"
  }`;
}

function Groups({ data }: { data: LiveData }) {
  const [params, setParams] = useSearchParams();
  const cats = data.categories.filter((c) => c.matches.length);
  const cat = cats.find((c) => c.id === params.get("c")) ?? cats[0];
  if (!cat) return <p className="mt-3 text-ink-label">The draw isn't out yet. Groups and fixtures show here once it's made.</p>;
  const hasKo = cat.matches.some((m) => m.stage !== "group");
  const tabs = [...cat.groups.map((g) => g.label), ...(hasKo ? ["KO"] : [])];
  const tab = tabs.includes(params.get("g") ?? "") ? params.get("g")! : tabs[0]!;
  const set = (next: { c: string; g: string }) =>
    setParams(next.g ? next : { c: next.c }, { replace: true, preventScrollReset: true });
  const group = cat.groups.find((g) => g.label === tab);
  const fixtures = timeline(tab === "KO" ? cat.matches.filter((m) => m.stage !== "group") : cat.matches.filter((m) => m.groupLabel === tab && m.stage === "group"));

  return (
    <div>
      {cats.length > 1 && (
        <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Category">
          {cats.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={c.id === cat.id} className={tabClass(c.id === cat.id)} onClick={() => set({ c: c.id, g: "" })}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Group">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={t === tab} className={tabClass(t === tab)} onClick={() => set({ c: cat.id, g: t })}>
            {t === "KO" ? "Knockouts" : `Group ${t}`}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" role="tabpanel">
        {group && (
          <div className="rounded-[12px] border border-line bg-surface p-4">
            <h3 className="m-0 font-mono text-xs uppercase text-ink-label">Group {group.label} · table</h3>
            <div className="mt-2">
              <StandingsTable rows={group.rows} teams={data.teams} />
            </div>
            <p className="m-0 mt-3 font-mono text-[11px] text-ink-faint">Top 2 go to the Main draw.</p>
          </div>
        )}
        <div className={group ? "" : "md:col-span-2"}>
          <h3 className="m-0 font-mono text-xs uppercase text-ink-label">{tab === "KO" ? "Knockout matches" : `Group ${tab} · matches`}</h3>
          <p className="m-0 mt-1 font-mono text-[11px] text-ink-faint">{describeFormat(tab === "KO" ? cat.scoring.knockout : cat.scoring.group)}</p>
          <ul className="m-0 mt-2 list-none border-t border-line p-0">
            {fixtures.map((m) => (
              <FixtureRow key={m.id} m={m} teams={data.teams} tag={tab === "KO" ? matchTag(m, cat.rounds) : undefined} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href.split("?")[0]!;
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" onClick={() => void share()} className="min-h-10 cursor-pointer rounded border-[1.5px] border-line-strong bg-transparent px-4 font-mono text-xs uppercase text-ink hover:border-ink-faint">
      {copied ? "Link copied" : "Share"}
    </button>
  );
}

export default function LivePage() {
  const { slug } = useParams();
  const { data, error, updatedAt } = useLive(slug);
  const now = useNow();

  if (error && !data) return <Shell><p className="text-ink-muted">{error.status === 404 ? "Event not found." : error.message}</p></Shell>;
  if (!data) return <Shell>{null}</Shell>;

  const { event } = data;
  const running = event.status === "in_progress";
  const liveCount = data.courts.filter((c) => c.live).length;
  const ago = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 1000)) : 0;
  const finished = ["completed", "rated"].includes(event.status);

  return (
    <Shell>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="font-mono text-xs uppercase text-ink-label">
            {running ? (
              liveCount ? <span className="text-volt"><LiveDot /> Live now · {liveCount} {liveCount === 1 ? "court" : "courts"}</span> : "Event day"
            ) : finished ? "Finished" : "Live page"}
          </div>
          <h1 className="m-0 mt-2 font-display text-[2rem] font-normal leading-[1.05] sm:text-[2.5rem]">{event.name}</h1>
          <p className="m-0 mt-2 text-sm text-ink-label">
            {formatDate(event.startsOn, { weekday: "short", day: "numeric", month: "short" })}
            {event.venue ? ` · ${event.venue}` : ""}
            {event.startTime && !finished ? ` · first match ${event.startTime}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <ShareButton title={event.name} />
        </div>
      </div>

      {running && (
        <section className="mt-8" aria-labelledby="courts-h">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="courts-h" className="m-0 font-display text-2xl font-normal">Courts</h2>
            <span className="font-mono text-[11px] text-ink-faint" aria-live="polite">
              {error ? "Offline · retrying" : `Updated ${ago < 5 ? "just now" : `${ago}s ago`}`}
            </span>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.courts.map((c) => <CourtCard key={c.court} c={c} teams={data.teams} />)}
          </div>
        </section>
      )}

      {!running && !finished && (
        <p className="mt-8 rounded-[12px] border border-line bg-surface p-4 text-sm text-ink-soft">
          Courts and live scores show here once the event starts. Groups and fixtures appear when the draw is made.
        </p>
      )}

      <section className="mt-12" aria-labelledby="groups-h">
        <h2 id="groups-h" className="m-0 font-display text-2xl font-normal">{finished ? "Results" : "Groups and timeline"}</h2>
        <Groups data={data} />
      </section>

      {running && (
        <p className="mt-8 font-mono text-[11px] leading-5 text-ink-faint">
          Upcoming times are estimates from how long matches are taking today
          {data.timedMatches ? ` (about ${Math.round(data.matchMinutes)} min a match)` : ""}, and move as the day runs. Listen for your
          call at the desk.
        </p>
      )}
      <p className="mt-4 font-mono text-xs">
        <Link to={`/events/${event.slug}`} className="text-ink-label">Event details and entries</Link>
      </p>
    </Shell>
  );
}
