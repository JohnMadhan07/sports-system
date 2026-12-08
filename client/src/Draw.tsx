import { useState, type FormEvent } from "react";
import { api, ApiError, type Team } from "./api.ts";
import { ErrorText, btnSecondary, input } from "./ui.tsx";

export type DrawMatch = {
  id: string;
  stage: "group" | "main" | "plate";
  groupLabel: string | null;
  round: number;
  position: number;
  team1Id: string | null;
  team2Id: string | null;
  result: { games: [number, number][]; outcome: "completed" | "retired" | "walkover"; winner: 1 | 2; version: number } | null;
};

export type DrawCategory = {
  categoryId: string;
  name: string;
  kind: string;
  groups: { label: string; rows: { teamId: string; played: number; won: number; lost: number; gamesFor: number; gamesAgainst: number; pointsFor: number; pointsAgainst: number }[] }[];
  rounds: { main: number; plate: number };
  matches: DrawMatch[];
};

export function roundName(round: number, rounds: number) {
  const left = rounds - round;
  return left === 0 ? "Final" : left === 1 ? "Semi-finals" : left === 2 ? "Quarter-finals" : `Round ${round}`;
}

/** "21-15, 19-21 21-18" -> [[21,15],[19,21],[21,18]] */
export function parseGames(text: string): [number, number][] | null {
  const parts = text.split(/[,\s]+/).filter(Boolean);
  const games: [number, number][] = [];
  for (const p of parts) {
    const m = /^(\d{1,2})[-–:](\d{1,2})$/.exec(p);
    if (!m) return null;
    games.push([Number(m[1]), Number(m[2])]);
  }
  return games;
}

const formatGames = (g: [number, number][]) => g.map(([a, b]) => `${a}–${b}`).join(", ");

type Names = Map<string, string>;

export function teamNames(teams: Team[]): Names {
  return new Map(teams.map((t) => [t.id, t.players.map((p) => p.name.split(" ")[0]).join(" / ")]));
}

function ScoreForm({ m, names, onSaved }: { m: DrawMatch; names: Names; onSaved: () => void }) {
  const [text, setText] = useState(m.result && m.result.outcome !== "walkover" ? m.result.games.map(([a, b]) => `${a}-${b}`).join(" ") : "");
  const [outcome, setOutcome] = useState<"completed" | "retired" | "walkover">(m.result?.outcome ?? "completed");
  const [winner, setWinner] = useState<"" | "1" | "2">(m.result ? (String(m.result.winner) as "1" | "2") : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const games = outcome === "walkover" ? [] : parseGames(text);
    if (!games) return setError("Write scores like 21-15 19-21 21-18 (first number is the first team).");
    setBusy(true);
    setError("");
    try {
      await api(`/admin/matches/${m.id}/result`, { body: { games, outcome, ...(winner ? { winner: Number(winner) } : {}) } });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="mt-2 flex flex-wrap items-center gap-2">
      {outcome !== "walkover" && (
        <input className={`${input} min-h-10 max-w-[200px] py-2 font-mono text-sm`} placeholder="21-15 21-17" value={text} onChange={(e) => setText(e.target.value)} aria-label="Game scores" />
      )}
      <select className={`${input} min-h-10 w-auto py-2 text-sm`} value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} aria-label="Outcome">
        <option value="completed">Played</option>
        <option value="retired">Retired</option>
        <option value="walkover">Walkover</option>
      </select>
      {outcome !== "completed" && (
        <select className={`${input} min-h-10 w-auto py-2 text-sm`} value={winner} onChange={(e) => setWinner(e.target.value as typeof winner)} aria-label="Winner" required>
          <option value="">Winner…</option>
          <option value="1">{names.get(m.team1Id!)}</option>
          <option value="2">{names.get(m.team2Id!)}</option>
        </select>
      )}
      <button type="submit" className={`${btnSecondary} min-h-10 px-4 py-2 text-sm`} disabled={busy}>
        {m.result ? "Correct" : "Save"}
      </button>
      {error && <div className="w-full"><ErrorText>{error}</ErrorText></div>}
    </form>
  );
}

function MatchLine({ m, names, editable, onSaved }: { m: DrawMatch; names: Names; editable?: boolean; onSaved?: () => void }) {
  const [editing, setEditing] = useState(false);
  const side = (id: string | null, n: 1 | 2) => (
    <span className={m.result?.winner === n ? "font-semibold text-ink" : "text-ink-muted"}>{id ? names.get(id) ?? "?" : "To be decided"}</span>
  );
  return (
    <li className="border-b border-line px-2 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex-[1_1_240px]">
          {side(m.team1Id, 1)} <span className="text-ink-faint">v</span> {side(m.team2Id, 2)}
        </span>
        <span className="font-mono text-sm text-ink-soft">
          {m.result ? (m.result.outcome === "walkover" ? "Walkover" : `${formatGames(m.result.games)}${m.result.outcome === "retired" ? " (ret.)" : ""}`) : ""}
        </span>
        {editable && m.team1Id && m.team2Id && (
          <button type="button" className="cursor-pointer border-0 bg-transparent font-mono text-xs uppercase text-volt" onClick={() => setEditing(!editing)}>
            {editing ? "Close" : m.result ? "Edit" : "Enter score"}
          </button>
        )}
      </div>
      {editing && <ScoreForm m={m} names={names} onSaved={() => (setEditing(false), onSaved?.())} />}
    </li>
  );
}

export function CategoryDraw({ draw, names, editable, onSaved }: { draw: DrawCategory; names: Names; editable?: boolean; onSaved?: () => void }) {
  const group = draw.matches.filter((m) => m.stage === "group");
  if (!group.length) return <p className="mt-2 text-sm text-ink-label">The draw isn't made yet.</p>;
  return (
    <div className="mt-4 flex flex-col gap-8">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-6">
        {draw.groups.map((g) => (
          <div key={g.label} className="rounded-[10px] border border-line bg-surface p-4">
            <h4 className="m-0 font-mono text-xs uppercase text-ink-label">Group {g.label}</h4>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead className="font-mono text-[11px] uppercase text-ink-label">
                <tr>
                  <th className="py-1 text-left font-normal">Team</th>
                  <th className="py-1 font-normal">W</th>
                  <th className="py-1 font-normal">L</th>
                  <th className="py-1 font-normal">Games</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r, i) => (
                  <tr key={r.teamId} className={i < 2 ? "text-ink" : "text-ink-muted"}>
                    <td className="py-1.5">{names.get(r.teamId)}</td>
                    <td className="py-1.5 text-center font-mono">{r.won}</td>
                    <td className="py-1.5 text-center font-mono">{r.lost}</td>
                    <td className="py-1.5 text-center font-mono">{r.gamesFor}–{r.gamesAgainst}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="m-0 mt-3 list-none border-t border-line p-0">
              {group
                .filter((m) => m.groupLabel === g.label)
                .map((m) => <MatchLine key={m.id} m={m} names={names} editable={editable} onSaved={onSaved} />)}
            </ul>
          </div>
        ))}
      </div>
      {(["main", "plate"] as const).map((stage) => {
        const ms = draw.matches.filter((m) => m.stage === stage);
        if (!ms.length) return null;
        const rounds = draw.rounds[stage];
        return (
          <div key={stage}>
            <h4 className="m-0 text-lg font-semibold">{stage === "main" ? "Main draw" : "Plate"}</h4>
            {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => {
              const inRound = ms.filter((m) => m.round === r);
              if (!inRound.length) return null;
              return (
                <div key={r} className="mt-3">
                  <div className="font-mono text-xs uppercase text-ink-label">{roundName(r, rounds)}</div>
                  <ul className="m-0 mt-1 list-none border-t border-line p-0">
                    {inRound.map((m) => <MatchLine key={m.id} m={m} names={names} editable={editable} onSaved={onSaved} />)}
                  </ul>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
