import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { SIGNUP_QUESTIONS, gradeOf, startingRating, type SignupAnswers } from "../../../shared/rating.ts";
import { api, ApiError, type Me } from "../api.ts";
import { useSession } from "../session.tsx";
import { ErrorText, Shell, btnPrimary, input, label } from "../ui.tsx";

type Key = keyof SignupAnswers;
const KEYS = Object.keys(SIGNUP_QUESTIONS) as Key[];

function Choice({ name, value, checked, onChange, children }: { name: string; value: string; checked: boolean; onChange: () => void; children: string }) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded border px-4 py-3 text-[15px] ${
        checked ? "border-volt bg-[#171714] text-ink" : "border-line bg-surface text-ink-soft hover:border-line-strong"
      }`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="accent-[#ffe500]" required />
      {children}
    </label>
  );
}

export default function Onboarding() {
  const { me, loading } = useSession();
  if (loading) return <div className="min-h-screen bg-bg" />;
  if (!me) return <Navigate to="/login" replace />;
  return <OnboardingForm me={me} />;
}

function OnboardingForm({ me }: { me: Me }) {
  const { refresh, signOut } = useSession();
  const navigate = useNavigate();
  const [name, setName] = useState(me.name ?? "");
  const [gender, setGender] = useState<"male" | "female" | "">(me.gender ?? "");
  const [answers, setAnswers] = useState<Partial<SignupAnswers>>((me.onboarding as Partial<SignupAnswers>) ?? {});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const editing = me.onboarded;
  const locked = me.ratings.some((r) => r.eventsPlayed > 0);
  const complete = KEYS.every((k) => answers[k]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/me/onboarding", { method: "PUT", body: { name, gender, answers } });
      await refresh();
      navigate("/me", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell narrow>
      <h1 className="m-0 font-display text-[2.5rem] font-normal leading-none">{editing ? "Your profile" : "Welcome"}</h1>
      <p className="mt-4 text-ink-muted">
        {editing
          ? "Update your details."
          : "Tell us about your game. Your answers set a provisional starting rating, which the organiser reviews and your results then correct."}
      </p>
      {!editing && (
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-line bg-surface px-4 py-3 font-mono text-[13px] text-ink-label">
          <span>
            Signed in as <span className="text-ink">{formatPhone(me.phone)}</span>
          </span>
          <button type="button" className="cursor-pointer border-0 bg-transparent p-0 font-mono text-[13px] text-volt underline" onClick={() => void signOut().then(() => navigate("/login", { replace: true }))}>
            Not your number? Sign out
          </button>
        </p>
      )}
      <form onSubmit={submit} className="mt-8 flex flex-col gap-8">
        <div>
          <label htmlFor="name" className={label}>
            Full name
          </label>
          <input id="name" className={`${input} mt-2`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} maxLength={80} />
        </div>
        <fieldset className="m-0 border-0 p-0">
          <legend className={label}>Playing as (for mixed doubles)</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Choice name="gender" value="male" checked={gender === "male"} onChange={() => setGender("male")}>Man</Choice>
            <Choice name="gender" value="female" checked={gender === "female"} onChange={() => setGender("female")}>Woman</Choice>
          </div>
        </fieldset>
        {KEYS.map((k) => (
          <fieldset key={k} className="m-0 border-0 p-0" disabled={locked}>
            <legend className="text-[17px] font-semibold">{SIGNUP_QUESTIONS[k].label}</legend>
            <div className="mt-3 flex flex-col gap-2">
              {SIGNUP_QUESTIONS[k].options.map((o) => (
                <Choice key={o.value} name={k} value={o.value} checked={answers[k] === o.value} onChange={() => setAnswers((a) => ({ ...a, [k]: o.value }))}>
                  {o.label}
                </Choice>
              ))}
            </div>
          </fieldset>
        ))}
        {locked && <p className="text-sm text-ink-label">Your rating now comes from your results, so these answers are locked.</p>}
        {complete && !locked && (
          <p className="rounded border border-line bg-surface p-4 font-mono text-sm text-ink-soft">
            Provisional start:{" "}
            <span className="text-volt">
              {gradeOf(startingRating(answers as SignupAnswers))} · {startingRating(answers as SignupAnswers)}
            </span>{" "}
            for Doubles and Mixed
          </p>
        )}
        <div>
          <ErrorText>{error}</ErrorText>
          <button type="submit" className={`${btnPrimary} w-full`} disabled={busy || !complete || !gender || name.trim().length < 2}>
            {busy ? "Saving…" : editing ? "Save" : "Create my profile"}
          </button>
          {!editing && (
            <p className="mt-4 text-center text-sm text-ink-label">
              <Link to="/" className="text-ink-soft">Skip for now</Link> and look around. You'll need a profile to enter events.
            </p>
          )}
        </div>
      </form>
    </Shell>
  );
}

/** "+919876543210" -> "+91 98765 43210" */
function formatPhone(p: string) {
  const m = /^\+91(\d{5})(\d{5})$/.exec(p);
  return m ? `+91 ${m[1]} ${m[2]}` : p;
}
