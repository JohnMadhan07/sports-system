import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { slugify, type Grade, type RatingKind } from "../../../shared/rating.ts";
import { api, ApiError, categoryType, formatDate, type AdminEventDetail, type EventSummary, type Scorer } from "../api.ts";
import { DEUCE_CAP, POINT_OPTIONS, type GameFormat, type ScoringFormat } from "../../../shared/scoring.ts";
import { useSession } from "../session.tsx";
import { CategoryDraw, teamNames, type DrawCategory } from "../Draw.tsx";
import { AdminCourts } from "./AdminCourts.tsx";
import { useApi } from "../useApi.ts";
import { ErrorText, Pill, Shell, btnPrimary, btnSecondary, input, label } from "../ui.tsx";

const mini = "border border-line bg-transparent px-2 py-1 font-mono text-xs text-ink";

/** Points per game, deuce and games per match, for the group stage and the knockouts. */
function ScoringEditor({ scoring, disabled, onChange }: { scoring: ScoringFormat; disabled: boolean; onChange: (s: ScoringFormat) => void }) {
  const stage = (key: "group" | "knockout", title: string) => {
    const f = scoring[key];
    const set = (patch: Partial<GameFormat>) => onChange({ ...scoring, [key]: { ...f, ...patch } });
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="w-20 font-mono text-[11px] uppercase text-ink-label">{title}</span>
        <select aria-label={`${title} games per match`} className={mini} disabled={disabled} value={f.games} onChange={(e) => set({ games: Number(e.target.value) as 1 | 3 })}>
          <option value={3}>Best of 3</option>
          <option value={1}>1 game</option>
        </select>
        <select aria-label={`${title} points per game`} className={mini} disabled={disabled} value={f.points} onChange={(e) => set({ points: Number(e.target.value) as GameFormat["points"] })}>
          {POINT_OPTIONS.map((p) => <option key={p} value={p}>{p} points</option>)}
        </select>
        <select aria-label={`${title} deuce`} className={mini} disabled={disabled} value={f.deuce ? "1" : "0"} onChange={(e) => set({ deuce: e.target.value === "1" })}>
          <option value="1">Deuce to {DEUCE_CAP[f.points]}</option>
          <option value="0">No deuce</option>
        </select>
      </span>
    );
  };
  return (
    <div className="order-last flex basis-full flex-col gap-2 pl-0 sm:pl-2">
      <span className="font-mono text-[11px] uppercase text-ink-faint">Scoring</span>
      {stage("group", "Groups")}
      {stage("knockout", "Knockouts")}
    </div>
  );
}

const GENDER_OPTIONS = [["", "Open (men or women)"], ["male", "Men only"], ["female", "Women only"]] as const;

const STATUS_LABEL: Record<EventSummary["status"], string> = {
  draft: "Draft",
  open: "Entries open",
  closed: "Entries closed",
  in_progress: "In progress",
  completed: "Completed",
  rated: "Rated",
};

function AdminOnly({ children }: { children: ReactNode }) {
  const { me, loading } = useSession();
  if (loading) return <div className="min-h-screen bg-bg" />;
  if (!me) return <Navigate to="/login" replace />;
  if (!me.isAdmin) return <Shell><p className="text-ink-muted">Organisers only.</p></Shell>;
  return <>{children}</>;
}

/** Organiser heading with Events / Players tabs. */
function AdminHeader() {
  const tab = ({ isActive }: { isActive: boolean }) =>
    `border-b-2 pb-2 no-underline ${isActive ? "border-volt text-ink" : "border-transparent text-ink-label hover:text-ink"}`;
  return (
    <>
      <h1 className="m-0 font-display text-[2.5rem] font-normal leading-none">Organiser</h1>
      <nav className="mt-6 flex gap-6 border-b border-line font-mono text-[13px] uppercase">
        <NavLink to="/admin" end className={tab}>Events</NavLink>
        <NavLink to="/admin/players" className={tab}>Players</NavLink>
      </nav>
    </>
  );
}

/** Runs an API action with busy/error state. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

type EventForm = {
  slug: string; name: string; startsOn: string; venue: string; feeRupees: string; teamCap: string; description: string;
  courts: string; startTime: string;
};

function EventFields({ form, set, editing }: { form: EventForm; set: (f: EventForm) => void; editing?: boolean }) {
  const field = (key: keyof EventForm, text: string, props: Record<string, unknown> = {}) => (
    <div>
      <label htmlFor={key} className={label}>{text}</label>
      <input id={key} className={`${input} mt-2`} value={form[key]} onChange={(e) => set({ ...form, [key]: e.target.value })} {...props} />
    </div>
  );
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
      {field("name", "Name", { required: true, minLength: 3 })}
      {editing ? (
        field("slug", "Link name", { required: true, placeholder: "season-opener" })
      ) : (
        <div>
          <span className={label}>Link</span>
          <p className="mt-2 flex min-h-12 items-center break-all font-mono text-sm text-ink-soft">
            /events/{slugify(form.name) || "…"}
          </p>
        </div>
      )}
      {field("startsOn", "Date", { type: "date" })}
      {field("venue", "Venue")}
      {field("feeRupees", "Fee per team (₹)", { type: "number", min: 0, required: true })}
      {field("teamCap", "Team cap (all categories)", { type: "number", min: 2, max: 128, required: true })}
      {field("courts", "Courts", { type: "number", min: 1, max: 30, required: true })}
      {field("startTime", "First match time", { type: "time" })}
      <div className="col-span-full">
        <label htmlFor="description" className={label}>Description and rules</label>
        <textarea id="description" rows={4} className={`${input} mt-2`} value={form.description} onChange={(e) => set({ ...form, description: e.target.value })} />
      </div>
    </div>
  );
}

const toBody = (f: EventForm, editing = false) => ({
  slug: editing ? slugify(f.slug) : undefined,
  name: f.name.trim(),
  startsOn: f.startsOn || null,
  venue: f.venue.trim() || null,
  feeRupees: Number(f.feeRupees),
  teamCap: Number(f.teamCap),
  courts: Number(f.courts),
  startTime: f.startTime || null,
  description: f.description.trim() || null,
});

export function AdminEvents() {
  return (
    <AdminOnly>
      <AdminEventsInner />
    </AdminOnly>
  );
}

function AdminEventsInner() {
  const { data: events, reload } = useApi<EventSummary[]>("/admin/events");
  const navigate = useNavigate();
  const [form, setForm] = useState<EventForm>({ slug: "", name: "", startsOn: "", venue: "", feeRupees: "0", teamCap: "24", description: "", courts: "4", startTime: "" });
  const { busy, error, run } = useAction();

  const create = async (e: FormEvent) => {
    e.preventDefault();
    let id = "";
    if (await run(async () => (id = (await api<EventSummary>("/admin/events", { body: toBody(form) })).id))) {
      reload();
      navigate(`/admin/events/${id}`);
    }
  };

  return (
    <Shell>
      <AdminHeader />
      <h2 className="m-0 mt-10 font-display text-2xl font-normal">Events</h2>
      <ul className="m-0 mt-3 list-none border-t border-line p-0">
        {events?.map((e) => (
          <li key={e.id} className="border-b border-line">
            <Link to={`/admin/events/${e.id}`} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-2 py-4 text-ink no-underline hover:bg-surface-hover">
              <span className="w-[120px] font-mono text-sm text-ink-label">{formatDate(e.startsOn)}</span>
              <span className="flex-[1_1_200px] text-lg font-semibold">{e.name}</span>
              <span className="font-mono text-sm text-ink-label">{e.entries}/{e.teamCap} teams</span>
              <Pill tone={e.status === "open" ? "volt" : "muted"}>{STATUS_LABEL[e.status]}</Pill>
            </Link>
          </li>
        ))}
        {events?.length === 0 && <li className="py-4 text-ink-label">No events yet.</li>}
      </ul>

      <h2 className="m-0 mt-12 font-display text-2xl font-normal">New event</h2>
      <form onSubmit={create} className="mt-5">
        <EventFields form={form} set={setForm} />
        <ErrorText>{error}</ErrorText>
        <button type="submit" className={`${btnPrimary} mt-6`} disabled={busy}>
          {busy ? "Creating…" : "Create as draft"}
        </button>
      </form>
    </Shell>
  );
}

export function AdminEvent() {
  return (
    <AdminOnly>
      <AdminEventInner />
    </AdminOnly>
  );
}

const NEXT_STATUS: Partial<Record<EventSummary["status"], { to: EventSummary["status"]; text: string }[]>> = {
  draft: [{ to: "open", text: "Open entries" }],
  open: [{ to: "closed", text: "Close entries" }, { to: "draft", text: "Back to draft" }],
  closed: [{ to: "in_progress", text: "Start event" }, { to: "open", text: "Reopen entries" }],
  in_progress: [{ to: "completed", text: "Mark completed" }],
};

function AdminEventInner() {
  const { id } = useParams();
  const { data: event, error: loadError, reload } = useApi<AdminEventDetail>(`/admin/events/${id}`);
  const { data: draw, reload: reloadDraw } = useApi<DrawCategory[]>(event ? `/events/${event.slug}/draw` : null);
  if (loadError) return <Shell><p className="text-ink-muted">{loadError.message}</p></Shell>;
  if (!event) return <div className="min-h-screen bg-bg" />;
  return <AdminEventView key={event.id} event={event} draw={draw} reload={() => (reload(), reloadDraw())} />;
}

/** People who may keep the score for this event (matches on court only). Added by mobile number. */
function ScorersPanel({ eventId, slug }: { eventId: string; slug: string }) {
  const { data, reload } = useApi<Scorer[]>(`/admin/events/${eventId}/scorers`, { quiet: true });
  const { data: players } = useApi<AdminPlayer[]>("/admin/players", { quiet: true });
  const [phone, setPhone] = useState("");
  const act = useAction();
  const add = (e: FormEvent) => {
    e.preventDefault();
    void act.run(() => api(`/admin/events/${eventId}/scorers`, { body: { phone } })).then((ok) => ok && (setPhone(""), reload()));
  };
  const remove = (p: string) =>
    void act.run(() => api(`/admin/events/${eventId}/scorers/${encodeURIComponent(p)}`, { method: "DELETE" })).then((ok) => ok && reload());
  return (
    <section className="mt-12">
      <h2 className="m-0 font-display text-2xl font-normal">Scorers</h2>
      <p className="mt-2 text-sm text-ink-label">
        Scorers sign in with their number and open <span className="font-mono text-ink-soft">{location.host}/score</span>. They can only keep the score of matches
        you have put on court and finish them. They can't start matches, correct results or change anything else.
      </p>
      <ul className="m-0 mt-3 list-none border-t border-line p-0">
        {data?.map((s) => (
          <li key={s.phone} className="flex flex-wrap items-center gap-4 border-b border-line px-2 py-3">
            <span className="flex-[1_1_200px] font-semibold">
              {s.playerId && s.name ? <Link to={`/p/${s.playerId}`} className="text-ink no-underline hover:text-volt">{s.name}</Link> : <span className="text-ink-soft">Not signed up yet</span>}
            </span>
            <span className="font-mono text-xs text-ink-label">{s.phone}</span>
            <button type="button" className="cursor-pointer border-0 bg-transparent font-mono text-xs uppercase text-ink-label hover:text-ink" disabled={act.busy} onClick={() => remove(s.phone)}>
              Remove
            </button>
          </li>
        ))}
        {data?.length === 0 && <li className="border-b border-line px-2 py-3 text-sm text-ink-label">No scorers yet. Organisers can always score from the Courts tab.</li>}
      </ul>
      <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="flex-[1_1_240px]">
          <label htmlFor={`scorer-${slug}`} className={label}>Mobile number or player</label>
          <input
            id={`scorer-${slug}`}
            className={`${input} mt-2`}
            list={`scorer-players-${slug}`}
            inputMode="tel"
            placeholder="98400 12345"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <datalist id={`scorer-players-${slug}`}>
            {players?.filter((p) => p.name).map((p) => <option key={p.id} value={p.phone}>{p.name}</option>)}
          </datalist>
        </div>
        <button type="submit" className={btnSecondary} disabled={act.busy}>Add scorer</button>
      </form>
      <ErrorText>{act.error}</ErrorText>
    </section>
  );
}

type TabId = "setup" | "entries" | "draw" | "courts";

const DRAW_STATUSES = ["closed", "in_progress", "completed", "rated"];

/** Organiser event page sections. Draw needs entries closed; Courts only while the event runs. */
function eventTabs(event: AdminEventDetail): { id: TabId; label: string; count?: number }[] {
  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: "setup", label: "Setup" },
    { id: "entries", label: "Entries", count: event.entries },
  ];
  if (DRAW_STATUSES.includes(event.status)) tabs.push({ id: "draw", label: "Draw" });
  if (event.status === "in_progress") tabs.push({ id: "courts", label: "Courts" });
  return tabs;
}

/** Where the organiser most likely wants to be at this stage of the event. */
function defaultTab(event: AdminEventDetail): TabId {
  if (event.status === "in_progress") return "courts";
  if (DRAW_STATUSES.includes(event.status)) return "draw";
  if (event.status === "open") return "entries";
  return "setup";
}

function AdminEventView({ event, draw, reload }: { event: AdminEventDetail; draw: DrawCategory[] | null; reload: () => void }) {
  const [form, setForm] = useState<EventForm>({
    slug: event.slug,
    name: event.name,
    startsOn: event.startsOn ?? "",
    venue: event.venue ?? "",
    feeRupees: String(event.feeRupees),
    teamCap: String(event.teamCap),
    description: event.description ?? "",
    courts: String(event.courts),
    startTime: event.startTime ?? "",
  });
  const [cat, setCat] = useState<{ kind: "doubles" | "mixed"; name: string; maxGrade: Grade | ""; gender: "male" | "female" | "" }>({
    kind: "doubles",
    name: "",
    maxGrade: "",
    gender: "",
  });
  const [params, setParams] = useSearchParams();
  const tabs = eventTabs(event);
  const asked = params.get("tab");
  const tab: TabId = tabs.some((t) => t.id === asked) ? (asked as TabId) : defaultTab(event);
  const setTab = (id: TabId) => setParams(id === defaultTab(event) ? {} : { tab: id }, { replace: true });
  const details = useAction();
  const status = useAction();
  const cats = useAction();
  const teamAct = useAction();
  const drawAct = useAction();
  const names = teamNames(event.teams);
  const updateTeam = (tid: string, body: Record<string, unknown>) =>
    void teamAct.run(() => api(`/admin/teams/${tid}`, { method: "PATCH", body })).then((ok) => ok && reload());
  const makeDraw = (cid: string, what: "draw" | "knockouts") =>
    void drawAct.run(() => api(`/admin/events/${event.id}/categories/${cid}/${what}`, { body: {} })).then((ok) => ok && reload());

  const save = (e: FormEvent) => {
    e.preventDefault();
    void details.run(() => api(`/admin/events/${event.id}`, { method: "PATCH", body: toBody(form, true) })).then((ok) => ok && reload());
  };
  const setStatus = (to: string) =>
    void status.run(() => api(`/admin/events/${event.id}`, { method: "PATCH", body: { status: to } })).then((ok) => ok && reload());
  const rate = (undo: boolean) =>
    void status.run(() => api(`/admin/events/${event.id}/${undo ? "unrate" : "rate"}`, { body: {} })).then((ok) => ok && reload());
  const addCategory = (e: FormEvent) => {
    e.preventDefault();
    void cats
      .run(() => api(`/admin/events/${event.id}/categories`, { body: { ...cat, maxGrade: cat.maxGrade || null, gender: cat.kind === "doubles" ? cat.gender || null : null } }))
      .then((ok) => ok && (setCat({ ...cat, name: "" }), reload()));
  };
  const setCategoryGender = (cid: string, gender: string) =>
    void cats
      .run(() => api(`/admin/categories/${cid}`, { method: "PATCH", body: { gender: gender || null } }))
      .then((ok) => ok && reload());
  const removeCategory = (cid: string) =>
    void cats.run(() => api(`/admin/categories/${cid}`, { method: "DELETE" })).then((ok) => ok && reload());

  return (
    <Shell>
      <Link to="/admin" className="font-mono text-xs uppercase text-ink-label no-underline hover:text-ink">← All events</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <h1 className="m-0 font-display text-[2.25rem] font-normal leading-[1.05]">{event.name}</h1>
        <Pill tone={event.status === "open" ? "volt" : "muted"}>{STATUS_LABEL[event.status]}</Pill>
      </div>
      <p className="mt-3 font-mono text-sm text-ink-label">
        {event.entries}/{event.teamCap} teams ·{" "}
        {event.status !== "draft" && <Link to={`/events/${event.slug}`} className="text-ink-soft">Public page</Link>}
        {["in_progress", "completed", "rated"].includes(event.status) && (
          <> · <Link to={`/t/${event.slug}`} className="text-ink-soft">Live page</Link></>
        )}
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        {NEXT_STATUS[event.status]?.map((s) => (
          <button key={s.to} type="button" className={s === NEXT_STATUS[event.status]![0] ? btnPrimary : btnSecondary} disabled={status.busy} onClick={() => setStatus(s.to)}>
            {s.text}
          </button>
        ))}
        {(event.status === "completed" || event.status === "in_progress") && (
          <button type="button" className={btnPrimary} disabled={status.busy} onClick={() => rate(false)}>Run ratings</button>
        )}
        {event.status === "rated" && (
          <button type="button" className={btnSecondary} disabled={status.busy} onClick={() => rate(true)}>Undo ratings</button>
        )}
      </div>
      <ErrorText>{status.error}</ErrorText>

      <nav className="sticky top-0 z-10 mt-8 flex gap-6 overflow-x-auto border-b border-line bg-bg pt-3 font-mono text-[13px] uppercase" role="tablist" aria-label="Event sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab}
            className={`shrink-0 cursor-pointer whitespace-nowrap border-0 border-b-2 bg-transparent px-0 pb-2 font-mono text-[13px] uppercase ${
              t.id === tab ? "border-volt text-ink" : "border-transparent text-ink-label hover:text-ink"
            }`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.count != null && <span className="ml-1.5 opacity-60">{t.count}</span>}
          </button>
        ))}
      </nav>

      {tab === "setup" && (
        <>
      <section className="mt-8">
        <h2 className="m-0 font-display text-2xl font-normal">Details</h2>
        <form onSubmit={save} className="mt-5">
          <EventFields form={form} set={setForm} editing />
          <ErrorText>{details.error}</ErrorText>
          <button type="submit" className={`${btnSecondary} mt-6`} disabled={details.busy}>
            {details.busy ? "Saving…" : "Save details"}
          </button>
        </form>
      </section>
      <section className="mt-12">
        <h2 className="m-0 font-display text-2xl font-normal">Categories</h2>
        <ul className="m-0 mt-3 list-none border-t border-line p-0">
          {event.categories.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 border-b border-line px-2 py-3">
              <span className="flex-[1_1_200px] font-semibold">{c.name}</span>
              <span className="font-mono text-xs text-ink-label">
                {categoryType(c)} · {c.maxGrade ? `max grade ${c.maxGrade}` : "any grade"} · {c.entries} teams
              </span>
              {c.kind === "doubles" && (
                <select
                  aria-label={`Who can enter ${c.name}`}
                  className="border border-line bg-transparent px-2 py-1 font-mono text-xs text-ink"
                  value={c.gender ?? ""}
                  disabled={cats.busy}
                  onChange={(e) => setCategoryGender(c.id, e.target.value)}
                >
                  {GENDER_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              )}
              <ScoringEditor
                scoring={c.scoring}
                disabled={cats.busy}
                onChange={(scoring) => void cats.run(() => api(`/admin/categories/${c.id}`, { method: "PATCH", body: { scoring } })).then((ok) => ok && reload())}
              />
              {c.entries === 0 && (
                <button type="button" className="cursor-pointer border-0 bg-transparent font-mono text-xs uppercase text-ink-label hover:text-ink" onClick={() => removeCategory(c.id)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-8 border border-line p-4 sm:p-5">
        <h3 className="m-0 text-lg font-semibold">Add a category</h3>
        <form onSubmit={addCategory} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="flex-[1_1_200px]">
            <label htmlFor="cat-name" className={label}>Name</label>
            <input id="cat-name" className={`${input} mt-2`} placeholder="Doubles C and below" value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} required />
          </div>
          <div>
            <label htmlFor="cat-kind" className={label}>Type</label>
            <select id="cat-kind" className={`${input} mt-2`} value={cat.kind} onChange={(e) => setCat({ ...cat, kind: e.target.value as "doubles" | "mixed" })}>
              <option value="doubles">Doubles</option>
              <option value="mixed">Mixed doubles</option>
            </select>
          </div>
          {cat.kind === "doubles" && (
            <div>
              <label htmlFor="cat-gender" className={label}>Who can enter</label>
              <select id="cat-gender" className={`${input} mt-2`} value={cat.gender} onChange={(e) => setCat({ ...cat, gender: e.target.value as "male" | "female" | "" })}>
                {GENDER_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="cat-grade" className={label}>Highest grade allowed</label>
            <select id="cat-grade" className={`${input} mt-2`} value={cat.maxGrade} onChange={(e) => setCat({ ...cat, maxGrade: e.target.value as Grade | "" })}>
              <option value="">Open (any)</option>
              {(["A", "B", "C", "D", "E"] as const).map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <button type="submit" className={btnSecondary} disabled={cats.busy}>Add category</button>
        </form>
        </div>
        <ErrorText>{cats.error}</ErrorText>
      </section>
      <ScorersPanel eventId={event.id} slug={event.slug} />
        </>
      )}

      {tab === "entries" && (
        <>
      <section className="mt-8">
        <h2 className="m-0 font-display text-2xl font-normal">Entries</h2>
        {event.teams.length === 0 && <p className="mt-3 text-ink-label">No entries yet.</p>}
        {event.categories.map((c) => {
          const teams = event.teams.filter((t) => t.categoryId === c.id);
          if (!teams.length) return null;
          return (
            <div key={c.id} className="mt-6 overflow-x-auto">
              <h3 className="m-0 text-lg font-semibold">{c.name}</h3>
              <table className="mt-2 w-full border-collapse text-left text-sm">
                <thead className="font-mono text-xs uppercase text-ink-label">
                  <tr>
                    <th className="border-b border-line py-2 pr-4 font-normal">Players</th>
                    <th className="border-b border-line py-2 pr-4 font-normal">Phones</th>
                    <th className="border-b border-line py-2 pr-4 font-normal">Team rating</th>
                    <th className="border-b border-line py-2 pr-4 font-normal">Status</th>
                    <th className="border-b border-line py-2 pr-4 font-normal">Payment</th>
                    <th className="border-b border-line py-2 pr-4 font-normal">Seed</th>
                    <th className="border-b border-line py-2 font-normal">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {teams.map((t) => (
                    <tr key={t.id} className={t.status === "withdrawn" || t.status === "removed" ? "text-ink-faint" : ""}>
                      <td className="border-b border-line py-2.5 pr-4">
                        {t.players.map((p) => `${p.name} (${p.rating ?? "–"})`).join(" / ")}
                      </td>
                      <td className="border-b border-line py-2.5 pr-4 font-mono text-xs">{t.players.map((p) => p.phone).join(", ")}</td>
                      <td className="border-b border-line py-2.5 pr-4 font-mono">{t.teamRating ? `${t.teamGrade} · ${t.teamRating}` : "–"}</td>
                      <td className="border-b border-line py-2.5 pr-4">{t.status.replace("_", " ")}</td>
                      <td className="border-b border-line py-2.5 pr-4">{t.paymentStatus}</td>
                      <td className="border-b border-line py-2.5 pr-4">
                        <input
                          type="number"
                          min={1}
                          aria-label="Seed"
                          className="w-14 rounded border border-line bg-surface px-2 py-1 font-mono text-ink"
                          defaultValue={t.seed ?? ""}
                          onBlur={(e) => {
                            const v = e.target.value ? Number(e.target.value) : null;
                            if (v !== t.seed) updateTeam(t.id, { seed: v });
                          }}
                        />
                      </td>
                      <td className="whitespace-nowrap border-b border-line py-2.5 font-mono text-xs uppercase">
                        {t.status === "pending_payment" && (
                          <button type="button" className="mr-3 cursor-pointer border-0 bg-transparent p-0 text-volt" onClick={() => updateTeam(t.id, { status: "confirmed", paymentStatus: "paid" })}>
                            Mark paid
                          </button>
                        )}
                        {(t.status === "pending_payment" || t.status === "confirmed") && (
                          <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-ink-label hover:text-ink" onClick={() => window.confirm("Remove this team from the event?") && updateTeam(t.id, { status: "removed" })}>
                            Remove
                          </button>
                        )}
                        {t.status === "removed" && (
                          <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-ink-label hover:text-ink" onClick={() => updateTeam(t.id, { status: "confirmed" })}>
                            Restore
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </section>

      <ErrorText>{teamAct.error}</ErrorText>
      <p className="mt-3 text-sm text-ink-label">
        Only confirmed teams go into the draw. Seeds you set come first; everyone else is seeded by team rating.
      </p>
        </>
      )}

      {tab === "draw" && (
        <section className="mt-8">
          <h2 className="m-0 font-display text-2xl font-normal">Draw and results</h2>
          <ErrorText>{drawAct.error}</ErrorText>
          {event.categories.map((c) => {
            const d = draw?.find((x) => x.categoryId === c.id);
            const hasGroups = !!d?.matches.some((m) => m.stage === "group");
            const groupsDone = hasGroups && d!.matches.filter((m) => m.stage === "group").every((m) => m.result);
            const hasKo = !!d?.matches.some((m) => m.stage !== "group");
            const editable = event.status === "in_progress" || event.status === "completed";
            return (
              <div key={c.id} className="mt-8">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="m-0 flex-1 text-xl font-semibold">{c.name}</h3>
                  {(event.status === "closed" || event.status === "in_progress") && (
                    <>
                      <button type="button" className={btnSecondary} disabled={drawAct.busy} onClick={() => (!hasGroups || window.confirm("Remake the group draw?")) && makeDraw(c.id, "draw")}>
                        {hasGroups ? "Redo group draw" : "Make group draw"}
                      </button>
                      {groupsDone && (
                        <button type="button" className={hasKo ? btnSecondary : btnPrimary} disabled={drawAct.busy} onClick={() => (!hasKo || window.confirm("Remake the knockouts?")) && makeDraw(c.id, "knockouts")}>
                          {hasKo ? "Redo knockouts" : "Make Main and Plate"}
                        </button>
                      )}
                    </>
                  )}
                </div>
                {d && <CategoryDraw draw={d} names={names} editable={editable} onSaved={reload} />}
              </div>
            );
          })}
          <p className="mt-6 text-sm text-ink-label">
            Scores: first number is the first team, e.g. 21-15 19-21 21-18. A correction is saved as a new version; nothing is overwritten.
          </p>
        </section>
      )}

      {tab === "courts" && (
        <section className="mt-8">
          <h2 className="m-0 font-display text-2xl font-normal">Courts</h2>
          <p className="mt-2 text-sm text-ink-label">
            Start a match when it goes on court: it shows as live on the <Link to={`/t/${event.slug}`} className="text-ink-soft">live page</Link>.
            ★ marks the suggested next match. Finishing saves the result. For a walkover or retirement, use Enter score on the Draw tab.
            Scorers you add on the Setup tab can keep the score of matches on court from their own phones.
          </p>
          <AdminCourts slug={event.slug} onResult={reload} />
        </section>
      )}





    </Shell>
  );
}

// ---- Players ----------------------------------------------------------------

type AdminPlayerRating = { kind: RatingKind; rating: number; grade: Grade; eventsPlayed: number; provisional: boolean };
type AdminPlayer = {
  id: string;
  phone: string;
  name: string | null;
  gender: "male" | "female" | null;
  isAdmin: boolean;
  onboarded: boolean;
  joinedAt: string;
  entries: number;
  ratings: AdminPlayerRating[];
};

export function AdminPlayers() {
  return (
    <AdminOnly>
      <AdminPlayersInner />
    </AdminOnly>
  );
}

const joined = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

function RatingCell({ r }: { r: AdminPlayerRating | undefined }) {
  if (!r) return <span className="text-ink-faint">–</span>;
  return (
    <span className="whitespace-nowrap font-mono">
      <span className="text-volt">{r.grade}</span> · {r.rating}
      {r.provisional && <span className="ml-1 text-ink-faint" title={`Provisional: ${r.eventsPlayed} rated events`}>P</span>}
    </span>
  );
}

function AdminPlayersInner() {
  const { data: players, error } = useApi<AdminPlayer[]>("/admin/players");
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState<Grade | "">("");

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return (players ?? []).filter((p) => {
      if (grade && p.ratings.find((r) => r.kind === "doubles")?.grade !== grade) return false;
      if (!term) return true;
      return (p.name ?? "").toLowerCase().includes(term) || (digits.length >= 3 && p.phone.replace(/\D/g, "").includes(digits));
    });
  }, [players, q, grade]);

  const total = players?.length ?? 0;
  const onboarded = players?.filter((p) => p.onboarded).length ?? 0;
  const rated = players?.filter((p) => p.ratings.some((r) => r.eventsPlayed > 0)).length ?? 0;

  return (
    <Shell>
      <AdminHeader />
      {error && <p className="mt-6 text-ink-muted">{error.message}</p>}

      <dl className="m-0 mt-8 grid grid-cols-3 gap-px overflow-hidden rounded border border-line bg-line">
        {[
          ["Registered", total],
          ["Profile done", onboarded],
          ["Rated", rated],
        ].map(([k, v]) => (
          <div key={k} className="bg-bg px-4 py-4">
            <dt className={label}>{k}</dt>
            <dd className="m-0 mt-1 font-display text-3xl">{players ? v : "–"}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="flex-[1_1_260px]">
          <label htmlFor="player-search" className={label}>Search</label>
          <input id="player-search" type="search" className={`${input} mt-2`} placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div>
          <label htmlFor="player-grade" className={label}>Doubles grade</label>
          <select id="player-grade" className={`${input} mt-2`} value={grade} onChange={(e) => setGrade(e.target.value as Grade | "")}>
            <option value="">All</option>
            {(["A", "B", "C", "D", "E"] as const).map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      </div>

      <p className="mt-4 font-mono text-xs uppercase text-ink-label">
        {players ? `${shown.length} of ${total} players` : "\u00a0"}
      </p>

      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="font-mono text-xs uppercase text-ink-label">
            <tr>
              <th className="border-b border-line py-2 pr-4 font-normal">Player</th>
              <th className="border-b border-line py-2 pr-4 font-normal">Phone</th>
              <th className="border-b border-line py-2 pr-4 font-normal">Doubles</th>
              <th className="border-b border-line py-2 pr-4 font-normal">Mixed</th>
              <th className="border-b border-line py-2 pr-4 font-normal">Entries</th>
              <th className="border-b border-line py-2 font-normal">Joined</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className="hover:bg-surface-hover">
                <td className="border-b border-line py-2.5 pr-4">
                  {p.onboarded ? (
                    <Link to={`/p/${p.id}`} className="font-semibold text-ink no-underline hover:text-volt">{p.name}</Link>
                  ) : (
                    <span className="text-ink-faint">{p.name ?? "No profile yet"}</span>
                  )}
                  {p.gender && <span className="ml-2 font-mono text-xs text-ink-label">{p.gender === "male" ? "M" : "F"}</span>}
                  {p.isAdmin && <span className="ml-2"><Pill tone="muted">Organiser</Pill></span>}
                </td>
                <td className="whitespace-nowrap border-b border-line py-2.5 pr-4 font-mono text-xs">
                  <a href={`tel:${p.phone}`} className="text-ink-soft no-underline hover:text-ink">{p.phone}</a>
                </td>
                <td className="border-b border-line py-2.5 pr-4"><RatingCell r={p.ratings.find((r) => r.kind === "doubles")} /></td>
                <td className="border-b border-line py-2.5 pr-4"><RatingCell r={p.ratings.find((r) => r.kind === "mixed")} /></td>
                <td className="border-b border-line py-2.5 pr-4 font-mono">{p.entries}</td>
                <td className="whitespace-nowrap border-b border-line py-2.5 font-mono text-xs text-ink-label">{joined(p.joinedAt)}</td>
              </tr>
            ))}
            {players && shown.length === 0 && (
              <tr><td colSpan={6} className="py-4 text-ink-label">{total ? "No players match." : "No players yet."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-ink-label">
        Grade and rating are the current ones; P means provisional (fewer than 3 rated events). Players who signed in but haven't finished their profile show greyed out.
      </p>
    </Shell>
  );
}
