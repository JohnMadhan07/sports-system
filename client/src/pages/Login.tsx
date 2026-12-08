import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { api, ApiError } from "../api.ts";
import { useSession } from "../session.tsx";
import { ErrorText, Shell, btnPrimary, btnSecondary, input, label } from "../ui.tsx";

type OtpResponse = { phone: string; expiresInMinutes: number; testCode?: string };

export default function Login() {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState<OtpResponse | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (me && !sent) return <Navigate to={me.onboarded ? "/me" : "/welcome"} replace />;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  const requestCode = (e?: FormEvent) => {
    e?.preventDefault();
    void run(async () => {
      setSent(await api<OtpResponse>("/auth/otp/request", { body: { phone } }));
      setCode("");
    });
  };

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await api<{ needsOnboarding: boolean }>("/auth/otp/verify", { body: { phone: sent!.phone, code } });
      await refresh();
      navigate(r.needsOnboarding ? "/welcome" : "/me", { replace: true });
    });
  };

  return (
    <Shell narrow>
      <h1 className="m-0 font-display text-[2.5rem] font-normal leading-none">Sign in</h1>
      {!sent ? (
        <form onSubmit={requestCode} className="mt-8">
          <label htmlFor="phone" className={label}>
            Mobile number
          </label>
          <div className="mt-2 flex gap-2">
            <span className="flex min-h-12 items-center rounded border border-line bg-surface-raised px-3 font-mono text-ink-soft">
              +91
            </span>
            <input
              id="phone"
              className={input}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="98765 43210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </div>
          <p className="mt-3 text-sm text-ink-label">We'll text you a 6-digit code. New here? This creates your player profile.</p>
          <ErrorText>{error}</ErrorText>
          <button type="submit" className={`${btnPrimary} mt-6 w-full`} disabled={busy || phone.trim().length < 10}>
            {busy ? "Sending…" : "Send code"}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-8">
          <p className="text-ink-muted">
            Code sent to <span className="font-mono text-ink">{sent.phone}</span>.{" "}
            <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-volt underline" onClick={() => setSent(null)}>
              Change number
            </button>
          </p>
          {sent.testCode && (
            <p className="mt-4 rounded border border-volt/50 bg-surface p-3 font-mono text-sm text-ink-soft">
              TEST MODE · SMS isn't connected yet. Your code is <span className="text-volt">{sent.testCode}</span>
            </p>
          )}
          <label htmlFor="code" className={`${label} mt-6 block`}>
            6-digit code
          </label>
          <input
            id="code"
            className={`${input} mt-2 font-mono text-2xl tracking-[0.4em]`}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            required
            autoFocus
          />
          <ErrorText>{error}</ErrorText>
          <button type="submit" className={`${btnPrimary} mt-6 w-full`} disabled={busy || code.length !== 6}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <button type="button" className={`${btnSecondary} mt-3 w-full`} disabled={busy} onClick={() => requestCode()}>
            Send a new code
          </button>
        </form>
      )}
    </Shell>
  );
}
