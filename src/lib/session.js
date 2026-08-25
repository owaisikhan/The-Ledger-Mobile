/**
 * Who is signed in, and when the screens re-read.
 *
 * ## The session lives in memory and nowhere else
 *
 * Closing the app signs you out. See `src/db/auth.js` for why: the login exists
 * so that handing somebody the phone does not hand over the authority to record
 * a payout, and a session that survived a restart would defeat exactly that.
 *
 * ## Why there is a revision counter
 *
 * Every read in this app is a synchronous SQLite query, so there is no cache to
 * invalidate and no fetch to re-issue -- a screen just needs to be told to run
 * its queries again. `revise()` bumps a number, `useLedger` re-runs on it, and
 * on regaining focus.
 *
 * Bumping it globally rather than per-screen is deliberate. One withdrawal
 * changes the balance, the queue, three stat cards, the projection and every
 * member's stake; working out which screens those touch is a job nobody would
 * get right twice in a row, and re-running a handful of aggregates over a few
 * thousand rows costs nothing worth measuring.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { getDatabase } from "../db/handle.js";
import { authenticate, signOut as dbSignOut, setCurrentUser } from "../db/auth.js";

const SessionContext = createContext(null);

/**
 * `initialUser` exists for the render check in `scripts/check-screens.mjs`,
 * which has to build a signed-in tree without a keyboard to type a password
 * into. The app itself never passes it -- there is no path in the app that
 * knows a user before somebody has signed in.
 */
export function SessionProvider({ children, initialUser = null }) {
  const [user, setUser] = useState(initialUser);
  const [revision, setRevision] = useState(0);

  const revise = useCallback(() => setRevision((n) => n + 1), []);

  const signIn = useCallback((username, password) => {
    const found = authenticate(getDatabase(), username, password);
    if (found) {
      setUser(found);
      revise();
    }
    return found;
  }, [revise]);

  const signOut = useCallback(() => {
    dbSignOut(getDatabase());
    setUser(null);
    revise();
  }, [revise]);

  /**
   * Used by the setup screen, which creates the first login and then has to
   * carry on as that person without asking for the password it just set.
   */
  const adopt = useCallback((found) => {
    setCurrentUser(getDatabase(), found.id);
    setUser(found);
    revise();
  }, [revise]);

  const value = useMemo(
    () => ({
      user,
      isManager: user?.role === "manager",
      readOnly: user?.role !== "manager",
      revision,
      revise,
      signIn,
      signOut,
      adopt,
    }),
    [user, revision, revise, signIn, signOut, adopt],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside <SessionProvider>");
  return context;
}

/**
 * Read from the database, and read again whenever anything has been written.
 *
 * The read happens DURING render, not in an effect. Every query in this app is
 * a synchronous SQLite call, so there is nothing to wait for -- and reading in
 * an effect would mean every screen painted once with no data and then again
 * with it, which on a phone is a visible blank frame on every single
 * navigation. It also makes the screens renderable outside a browser, which is
 * what `scripts/check-screens.mjs` relies on.
 *
 * If `read` throws -- a screen opened before setup finished, most likely -- the
 * error is returned rather than thrown, so one bad query cannot blank the whole
 * app.
 */
export function useLedger(read, deps = []) {
  const { revision } = useSession();
  const key = JSON.stringify([revision, ...deps]);

  /*
   * `read` is a fresh closure on every render, and it usually closes over local
   * state -- the projection screen's terms, for one. Keeping the latest in a
   * ref is what lets the focus handler below stay stable without ever running
   * last render's query.
   */
  const readRef = useRef(read);
  readRef.current = read;

  const attempt = useCallback(() => {
    try {
      return { data: readRef.current(), error: null, loading: false };
    } catch (error) {
      return { data: null, error, loading: false };
    }
  }, []);

  const [state, setState] = useState(attempt);
  const lastKey = useRef(key);

  // Re-reading during render rather than in an effect, for the reason above.
  // React allows a component to adjust its own state mid-render like this when
  // the new value is derived from something that changed; it discards the
  // in-progress output and re-runs immediately, without painting the stale one.
  if (lastKey.current !== key) {
    lastKey.current = key;
    setState(attempt());
  }

  // Coming back to a screen re-reads it. Without this, closing a month on one
  // tab leaves a stale figure sitting on the one behind it.
  useFocusEffect(useCallback(() => { setState(attempt()); }, [attempt]));

  return state;
}
