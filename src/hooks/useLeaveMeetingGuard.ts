import { useCallback, useEffect, useRef } from "react";

interface UseLeaveMeetingGuardOptions {
  isActive: boolean;
  onAttemptBack: () => void;
}

/**
 * Intercepts browser Back navigation and tab close/refresh while a meeting
 * is active, allowing the caller to display a leave confirmation prompt.
 */
export function useLeaveMeetingGuard({
  isActive,
  onAttemptBack,
}: UseLeaveMeetingGuardOptions) {
  const isConfirmedLeaveRef = useRef(false);
  const hasPushedSentinelRef = useRef(false);
  const onAttemptBackRef = useRef(onAttemptBack);

  useEffect(() => {
    onAttemptBackRef.current = onAttemptBack;
  }, [onAttemptBack]);

  useEffect(() => {
    if (!isActive) {
      isConfirmedLeaveRef.current = false;
      hasPushedSentinelRef.current = false;
      return;
    }

    isConfirmedLeaveRef.current = false;
    if (!window.history.state?.meetingGuard) {
      window.history.pushState(
        { ...(window.history.state ?? {}), meetingGuard: true },
        "",
        window.location.href,
      );
    }
    hasPushedSentinelRef.current = true;

    const handlePopState = () => {
      if (isConfirmedLeaveRef.current) return;
      window.history.pushState(
        { ...(window.history.state ?? {}), meetingGuard: true },
        "",
        window.location.href,
      );
      onAttemptBackRef.current();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isConfirmedLeaveRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isActive]);

  const confirmLeave = useCallback(
    (action: "back" | "route", fallbackNavigate?: () => void) => {
      isConfirmedLeaveRef.current = true;
      if (action === "back") {
        if (hasPushedSentinelRef.current && window.history.length > 2) {
          window.history.go(-2);
        } else if (fallbackNavigate) {
          fallbackNavigate();
        } else {
          window.history.back();
        }
        return;
      }
      fallbackNavigate?.();
    },
    [],
  );

  return { confirmLeave };
}
