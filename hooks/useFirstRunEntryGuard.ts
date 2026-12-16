import { useRef } from "react";
import { useSegments } from "expo-router";
import { useAuth } from "./useAuth";
import { firstRunEntry } from "../lib/firstRunRoutes";

type Verdict = ReturnType<typeof firstRunEntry>;

/**
 * True when the First Run screen just entered should hand over to the
 * athlete tabs: the athlete arrived already signed in with a program, as
 * browser Back/Forward does after sign-in or from a workout. The verdict is
 * taken once per entry (see `firstRunEntry`), so an account that gets its
 * program while a First Run screen is up keeps the screen until the save
 * navigates away. The draft is never touched.
 *
 * Keyed by route segments, not the pathname: the First Run's opening and
 * Today are both `/` on web.
 */
export function useFirstRunEntryGuard(): boolean {
  const segments = useSegments() as string[];
  const { isLoading, isAuthenticated, user } = useAuth();
  const entry = useRef<{ key: string; verdict: Verdict } | null>(null);

  if (segments[0] !== "(first-run)") {
    // Elsewhere (this layout can stay mounted under the tabs): forget the
    // verdict so coming back through history decides again.
    entry.current = null;
    return false;
  }
  const key = segments.join("/");
  if (entry.current?.key !== key) entry.current = { key, verdict: "wait" };
  if (entry.current.verdict === "wait") {
    entry.current.verdict = firstRunEntry({
      isLoading,
      isAuthenticated,
      hasProgram: !!user?.intakeCompletedAt,
    });
  }
  return entry.current.verdict === "leave";
}
