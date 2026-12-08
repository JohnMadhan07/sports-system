import { useEffect, useState } from "react";

const grades = [
  { letter: "A", range: "6.00+" },
  { letter: "B", range: "5.00 – 5.99" },
  { letter: "C", range: "4.00 – 4.99" },
  { letter: "D", range: "3.00 – 3.99" },
  { letter: "E", range: "below 3.00" },
];

type Health = { ok: boolean; db: string };

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => setHealth({ ok: false, db: "unreachable" }));
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-xl">
        <p className="text-sm font-medium uppercase tracking-widest text-teal-700 dark:text-teal-400">
          Chennai badminton · coming soon
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Ranked Doubles and Mixed</h1>
        <p className="mt-4 text-lg text-zinc-600 dark:text-zinc-400">
          A verified rating from every match you play in sanctioned events. Your grade and
          number, like <span className="font-mono font-semibold">C · 4.37</span>, move after
          each event.
        </p>

        <ul className="mt-10 grid grid-cols-5 gap-2 text-center">
          {grades.map((g) => (
            <li key={g.letter} className="rounded-lg border border-zinc-200 py-4 dark:border-zinc-800">
              <div className="text-2xl font-semibold">{g.letter}</div>
              <div className="mt-1 text-xs text-zinc-500">{g.range}</div>
            </li>
          ))}
        </ul>

        <p className="mt-10 text-sm text-zinc-500">First ranked event planned for early January 2027.</p>
        <p className="mt-2 text-xs text-zinc-400">
          API: {health === null ? "checking…" : health.ok ? `ok · database ${health.db}` : `database ${health.db}`}
        </p>
      </div>
    </main>
  );
}
