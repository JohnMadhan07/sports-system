import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { describeFormat } from "../../../shared/scoring.ts";
import { api, ApiError, categoryType, formatDate, type Category, type EventDetail, type Team } from "../api.ts";
import { useSession } from "../session.tsx";
import { CategoryDraw, teamNames, type DrawCategory } from "../Draw.tsx";
import { useApi } from "../useApi.ts";
import { ErrorText, Pill, Shell, btnPrimary, btnSecondary, input, label } from "../ui.tsx";

const STATUS_TEXT: Record<string, string> = {
  pending_payment: "Awaiting payment",
  confirmed: "Confirmed",
  withdrawn: "Withdrawn",
  removed: "Removed",
};

function gradeLimit(c: Category) {
  return c.maxGrade ? `Grade ${c.maxGrade} and below` : "Open to all grades";
}

function TeamLine({ t }: { t: Team }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-2 py-3">
      <span className="flex-[1_1_220px] font-semibold">
        {t.players.map((p, i) => (
          <span key={p.id}>
            {i > 0 && " / "}
            <Link to={`/p/${p.id}`} className="text-ink no-underline hover:text-volt">
              {p.name}
            </Link>
          </span>
        ))}
      </span>
      {t.teamRating != null && (
        <span className="font-mono text-sm text-ink-label">
          {t.teamGrade} · {t.teamRating}
        </span>
      )}
      {t.status !== "confirmed" && <Pill>{STATUS_TEXT[t.status]}</Pill>}
    </li>
  );
}

function RegisterForm({ event, onDone }: { event: EventDetail; onDone: () => void }) {
  const { me } = useSession();
  const enteredKinds = new Set(
    event.myTeams.map((t) => event.categories.find((c) => c.id === t.categoryId)?.kind).filter(Boolean),
  );
  const available = event.categories.filter((c) => !enteredKinds.has(c.kind));
  const [categoryId, setCategoryId] = useState(available[0]?.id ?? "");
  const [partnerPhone, setPartnerPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!me) {
    return (
      <p className="text-ink-muted">
        <Link to="/login" className="text-volt">Sign in</Link> to enter with your partner.
      </p>
    );
  }
  if (!me.onboarded) {
    return (
      <p className="text-ink-muted">
        <Link to="/welcome" className="text-volt">Finish your profile</Link> to enter.
      </p>
    );
  }
  if (!available.length) return <p className="text-ink-muted">You're entered in every category type at this event.</p>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/events/${event.slug}/register`, { body: { categoryId, partnerPhone } });
      setPartnerPhone("");
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <fieldset className="m-0 border-0 p-0">
        <legend className={label}>Category</legend>
        <div className="mt-2 flex flex-col gap-2">
          {available.map((c) => (
            <label
              key={c.id}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded border px-4 py-3 ${
                categoryId === c.id ? "border-volt bg-[#171714]" : "border-line bg-surface hover:border-line-strong"
              }`}
            >
              <input type="radio" name="category" checked={categoryId === c.id} onChange={() => setCategoryId(c.id)} className="accent-[#ffe500]" />
              <span className="flex-1">
                <span className="font-semibold">{c.name}</span>
                <span className="ml-2 font-mono text-xs text-ink-label">
                  {categoryType(c)} · {gradeLimit(c)}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="partner" className={label}>
          Partner's mobile number
        </label>
        <input
          id="partner"
          className={`${input} mt-2`}
          type="tel"
          inputMode="tel"
          placeholder="98765 43210"
          value={partnerPhone}
          onChange={(e) => setPartnerPhone(e.target.value)}
          required
        />
        <p className="mt-2 text-sm text-ink-label">Your partner needs a profile on this site first. Eligibility uses each player's highest grade in the last 12 months.</p>
      </div>
      <ErrorText>{error}</ErrorText>
      <button type="submit" className={btnPrimary} disabled={busy || !categoryId || partnerPhone.trim().length < 10}>
        {busy ? "Entering…" : event.feeRupees > 0 ? `Enter · ₹${event.feeRupees} per team` : "Enter"}
      </button>
    </form>
  );
}

export default function EventPage() {
  const { slug } = useParams();
  const { data: event, error, reload } = useApi<EventDetail>(`/events/${slug}`);
  const [withdrawError, setWithdrawError] = useState("");
  const started = !!event && ["in_progress", "completed", "rated"].includes(event.status);
  const { data: draw } = useApi<DrawCategory[]>(started ? `/events/${slug}/draw` : null);

  if (error) return <Shell><p className="text-ink-muted">{error.status === 404 ? "Event not found." : error.message}</p></Shell>;
  if (!event) return <div className="min-h-screen bg-bg" />;

  const withdraw = async (t: Team) => {
    if (!window.confirm("Withdraw this entry? Your place goes back to the pool.")) return;
    setWithdrawError("");
    try {
      await api(`/events/${event.slug}/teams/${t.id}/withdraw`, { body: {} });
      reload();
    } catch (err) {
      setWithdrawError(err instanceof ApiError ? err.message : "Couldn't withdraw.");
    }
  };

  return (
    <Shell>
      <div className="font-mono text-sm uppercase text-ink-label">{formatDate(event.startsOn, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}</div>
      <h1 className="m-0 mt-3 font-display text-[2.5rem] font-normal leading-[1.05] sm:text-[3.5rem]">{event.name}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-ink-muted">
        {event.venue && <span>{event.venue}</span>}
        <Pill tone="volt">Badminton · Ranked</Pill>
        <span className="font-mono text-sm">{event.feeRupees > 0 ? `₹${event.feeRupees} per team` : "Free entry"}</span>
      </div>
      {event.description && <p className="mt-5 max-w-[640px] whitespace-pre-line leading-relaxed text-ink-muted">{event.description}</p>}

      <div className="mt-8 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-y border-line py-5">
        {event.status === "open" ? (
          <>
            <span className="font-display text-4xl text-volt">{event.spotsLeft}</span>
            <span className="text-ink-muted">of {event.teamCap} team places left, shared by all categories</span>
          </>
        ) : (
          <>
            <span className="font-display text-4xl text-volt">{event.entries}</span>
            <span className="text-ink-muted">{event.entries === 1 ? "team" : "teams"} entered</span>
          </>
        )}
        <span className="ml-auto font-mono text-sm uppercase text-ink-label">
          {event.registrationOpen
            ? "Entries open"
            : ({ open: "Full", draft: "Draft", closed: "Entries closed", in_progress: "In progress", completed: "Completed", rated: "Rated" } as Record<string, string>)[event.status]}
        </span>
      </div>

      {started && (
        <Link
          to={`/t/${event.slug}`}
          className="mt-6 flex items-center justify-between gap-4 rounded-[12px] border border-[#4a4720] bg-surface px-5 py-4 text-ink no-underline shadow-glow-card hover:border-volt"
        >
          <span>
            <span className="block font-mono text-xs uppercase text-volt">
              {event.status === "in_progress" ? <><span className="live-dot" aria-hidden="true">●</span> Live page</> : "Results page"}
            </span>
            <span className="mt-1 block text-sm text-ink-soft">
              {event.status === "in_progress" ? "Courts, live scores, and when each group plays next" : "Group tables and every match result"}
            </span>
          </span>
          <span className="font-mono text-lg text-volt" aria-hidden="true">→</span>
        </Link>
      )}

      {event.myTeams.length > 0 && (
        <section className="mt-10">
          <h2 className="m-0 font-display text-2xl font-normal">Your entries</h2>
          <ul className="m-0 mt-3 list-none border-t border-line p-0">
            {event.myTeams.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-4 border-b border-line px-2 py-3">
                <span className="flex-[1_1_220px]">
                  <span className="font-semibold">{t.players.map((p) => p.name).join(" / ")}</span>
                  <span className="ml-2 font-mono text-xs text-ink-label">{event.categories.find((c) => c.id === t.categoryId)?.name}</span>
                </span>
                <Pill tone={t.status === "confirmed" ? "volt" : "muted"}>{STATUS_TEXT[t.status]}</Pill>
                {(event.status === "open" || event.status === "closed") && (
                  <button type="button" className={`${btnSecondary} min-h-9 px-4 py-1.5 text-sm`} onClick={() => void withdraw(t)}>
                    Withdraw
                  </button>
                )}
              </li>
            ))}
          </ul>
          {event.myTeams.some((t) => t.status === "pending_payment") && (
            <p className="mt-3 text-sm text-ink-label">Online payment opens soon. Your place is held until then.</p>
          )}
          <ErrorText>{withdrawError}</ErrorText>
        </section>
      )}

      {event.registrationOpen && (
        <section className="mt-10 max-w-[560px]">
          <h2 className="m-0 font-display text-2xl font-normal">Enter as a pair</h2>
          <div className="mt-5">
            <RegisterForm key={event.myTeams.length} event={event} onDone={reload} />
          </div>
        </section>
      )}

      {started && draw && (
        <section className="mt-12">
          <h2 className="m-0 font-display text-2xl font-normal">Draw and results</h2>
          {draw.map((d) => (
            <div key={d.categoryId} className="mt-6">
              <h3 className="m-0 text-xl font-semibold">{d.name}</h3>
              <CategoryDraw draw={d} names={teamNames(event.teams)} />
            </div>
          ))}
        </section>
      )}

      <section className="mt-12">
        <h2 className="m-0 font-display text-2xl font-normal">Categories and entries</h2>
        {event.categories.map((c) => {
          const teams = event.teams.filter((t) => t.categoryId === c.id);
          return (
            <div key={c.id} className="mt-6">
              <div className="flex flex-wrap items-baseline gap-3">
                <h3 className="m-0 text-lg font-semibold">{c.name}</h3>
                <span className="font-mono text-xs text-ink-label">
                  {categoryType(c)} · {gradeLimit(c)} · {teams.length} {teams.length === 1 ? "team" : "teams"}
                </span>
              </div>
              <p className="m-0 mt-1 font-mono text-xs text-ink-faint">
                Groups: {describeFormat(c.scoring.group)} · Knockouts: {describeFormat(c.scoring.knockout)}
              </p>
              {teams.length ? (
                <ul className="m-0 mt-2 list-none border-t border-line p-0">
                  {teams.map((t) => <TeamLine key={t.id} t={t} />)}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-ink-label">No entries yet.</p>
              )}
            </div>
          );
        })}
      </section>
    </Shell>
  );
}
