import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type Me } from "./api.ts";

type Session = { me: Me | null; loading: boolean; refresh: () => Promise<Me | null>; signOut: () => Promise<void> };

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const first = useRef(true);

  const refresh = useCallback(async () => {
    try {
      // Only the very first check (app start) is page-level.
      const next = await api<Me>("/me", { page: first.current });
      setMe(next);
      return next;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) console.error(err);
      setMe(null);
      return null;
    } finally {
      first.current = false;
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await api("/auth/logout", { body: {} });
    setMe(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <SessionContext value={{ me, loading, refresh, signOut }}>{children}</SessionContext>;
}

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
