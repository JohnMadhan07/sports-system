// Organiser court controls for event day: put the next match on a free court, keep the running
// score with big +/- buttons, then finish (saves the result) or take it off court.
import { useState } from "react";
import { api, ApiError, type GameScore, type LiveData, type LiveMatch } from "../api.ts";
import { btnPrimary, btnSecondary, ErrorText, input } from "../ui.tsx";
import { useLive } from "../useLive.ts";
import { matchTag, timeline } from "../live.ts";
import { describeFormat, gameCap, gameOver, matchWinner } from "../../../shared/scoring.ts";


/** base: "/admin" for organisers, "/score" for scorers (who can't take a match off court). */
function LiveControl({ m, teams, onChange, base = "/admin" }: { m: LiveMatch; teams: LiveData["teams"]; onChange: () => void; base?: "/admin" | "/score" }) {
  const [games, setGames] = useState<GameScore[]>(m.liveGames?.length ? m.liveGames : [[0, 0]]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Another organiser's taps arrive with the next refresh.
  const server = JSON.stringify(m.liveGames);
  const [seen, setSeen] = useState(server);
  if (server !== seen) {
    setSeen(server);
    if (m.liveGames?.length) setGames(m.liveGames);
  }

  const push = async (next: GameScore[]) => {
    setGames(next);
    setError("");
    try {
      await api(`${base}/matches/${m.id}/live`, { body: { games: next }, quiet: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't save the score. Check the connection.");
      onChange();
    }
  };
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };

  const cur = games[games.length - 1]!;
  const over = gameOver(cur, m.format);
  const winner = matchWinner(games, m.format);
  const bump = (side: 0 | 1, d: 1 | -1) => {
    if (d < 0 && cur[0] + cur[1] === 0 && games.length > 1) return void push(games.slice(0, -1));
    const g: GameScore = [...cur];
    g[side] = Math.min(gameCap(m.format), Math.max(0, g[side] + d));
    if (d > 0 && over) return;
    void push([...games.slice(0, -1), g]);
  };
  const finish = () =>
    act(() => api(`${base}/matches/${m.id}/result`, { body: { games: games.filter(([a, b]) => a + b > 0) } }));
  const stop = () => window.confirm("Take this match off court? Its running score is cleared.") && act(() => api(`/admin/matches/${m.id}/stop`, { body: {} }));

  const row = (side: 0 | 1) => (
    <div className="grid grid-cols-[1fr_auto] items-center gap-3">
      <span className="min-w-0">
        <span className="block truncate font-semibold">{teams[(side === 0 ? m.team1Id : m.team2Id)!]}</span>
        <span className="font-mono text-xs text-ink-label">{games.slice(0, -1).map((g) => g[side]).join("  ")}</span>
      </span>
      <span className="flex items-center gap-2">
        <button type="button" aria-label="Minus one" className="h-11 w-11 cursor-pointer rounded border border-line-strong bg-transparent font-mono text-xl text-ink-soft" onClick={() => bump(side, -1)}>−</button>
        <span className="w-10 text-center font-mono text-[28px] text-volt">{cur[side]}</span>
        <button type="button" aria-label="Plus one" disabled={over} className="h-11 w-14 cursor-pointer rounded border-0 bg-volt font-mono text-xl font-semibold text-on-volt disabled:opacity-40" onClick={() => bump(side, 1)}>+</button>
      </span>
    </div>
  );

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="font-mono text-[11px] uppercase text-ink-label">{m.categoryName} · {matchTag(m)} · game {games.length}</div>
      <div className="-mt-2 font-mono text-[11px] text-ink-faint">{describeFormat(m.format)}</div>
      {row(0)}
      {row(1)}
      <div className="flex flex-wrap gap-2">
        {winner ? (
          <button type="button" className={`${btnPrimary} min-h-10 px-4 py-2 text-sm`} disabled={busy} onClick={() => void finish()}>
            Finish · {teams[(winner === 1 ? m.team1Id : m.team2Id)!]} win
          </button>
        ) : (
          over && (
            <button type="button" className={`${btnPrimary} min-h-10 px-4 py-2 text-sm`} onClick={() => void push([...games, [0, 0]])}>
              Start game {games.length + 1}
            </button>
          )
        )}
        {base === "/admin" && (
          <button type="button" className={`${btnSecondary} min-h-10 px-4 py-2 text-sm`} disabled={busy} onClick={() => void stop()}>Off court</button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function StartControl({ court, ready, suggested, teams, onChange }: {
  court: string; ready: LiveMatch[]; suggested: LiveMatch | undefined; teams: LiveData["teams"]; onChange: () => void;
}) {
  const [pick, setPick] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = pick && ready.some((m) => m.id === pick) ? pick : (suggested?.id ?? ready[0]?.id ?? "");
  if (!ready.length) return <p className="m-0 mt-3 text-sm text-ink-label">No match is ready to start.</p>;
  const label = (m: LiveMatch) => `${teams[m.team1Id!]} v ${teams[m.team2Id!]} · ${m.categoryName} ${matchTag(m)}`;
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/matches/${id}/start`, { body: { court } });
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 flex flex-col gap-2">
      <select className={`${input} min-h-11 py-2 text-sm`} value={id} onChange={(e) => setPick(e.target.value)} aria-label={`Match for court ${court}`}>
        {ready.map((m) => (
          <option key={m.id} value={m.id}>{m.id === suggested?.id ? "★ " : ""}{label(m)}</option>
        ))}
      </select>
      <button type="button" className={`${btnPrimary} min-h-11 py-2 text-sm`} disabled={busy || !id} onClick={() => void start()}>
        Start on court {court}
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** onResult: a match finished here, so the page's group tables and draw must refresh too. */
export function AdminCourts({ slug, onResult }: { slug: string; onResult?: () => void }) {
  const { data, reload } = useLive(slug, { quiet: true, admin: true });
  if (!data) return <p className="mt-3 text-sm text-ink-label">Loading courts…</p>;
  const all = data.categories.flatMap((c) => c.matches);
  const ready = timeline(all.filter((m) => m.status === "upcoming" && m.team1Id && m.team2Id));
  if (!all.length) return <p className="mt-3 text-sm text-ink-label">Make the group draw first; matches can then go on court.</p>;
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      {data.courts.map((c) => (
        <div key={c.court} className={`rounded-[12px] border bg-surface p-4 ${c.live ? "border-[#4a4720]" : "border-line"}`}>
          <div className="flex justify-between font-mono text-xs uppercase">
            <span>Court {c.court}</span>
            <span className={c.live ? "text-volt" : "text-ink-label"}>{c.live ? "● Live" : "Free"}</span>
          </div>
          {c.live ? (
            <LiveControl key={c.live.id} m={c.live} teams={data.teams} onChange={() => (reload(), onResult?.())} />
          ) : (
            <StartControl court={c.court} ready={ready} suggested={c.next[0]} teams={data.teams} onChange={reload} />
          )}
        </div>
      ))}
    </div>
  );
}

/** Scorer view: only the matches already on court, each with the score keeper. */
export function ScorerCourts({ slug }: { slug: string }) {
  const { data, error, reload } = useLive(slug, { scorer: true });
  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return null;
  const live = data.courts.filter((c) => c.live);
  if (data.event.status !== "in_progress") return <p className="mt-4 text-ink-label">This event isn't running yet. Matches show here once the organiser starts the day.</p>;
  if (!live.length) return <p className="mt-4 text-ink-label">No match is on court. When the organiser puts one on, it shows here and you can keep the score.</p>;
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      {live.map((c) => (
        <div key={c.court} className="rounded-[12px] border border-[#4a4720] bg-surface p-4">
          <div className="flex justify-between font-mono text-xs uppercase">
            <span>Court {c.court}</span>
            <span className="text-volt">● Live</span>
          </div>
          <LiveControl key={c.live!.id} m={c.live!} teams={data.teams} onChange={reload} base="/score" />
        </div>
      ))}
    </div>
  );
}
