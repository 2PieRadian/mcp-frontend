import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  LogOut,
  Video,
  Shield,
  MessageSquareText,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "react-i18next";
import {
  getExpertAppointments,
  getMyAppointments,
  isTerminalAppointmentStatus,
  isScheduledAwaitingJoinInBookedWindow,
  expertAuthUserOwnsAppointment,
  postAppointmentJoin,
  BACKEND_URL,
  getAvatarUrl,
  type AppointmentStatus,
  type ExpertAppointment,
  type MyAppointment,
} from "../lib/api";
import { getAppointmentStatusLabel } from "../lib/statusLabels";
import { WebRTCSession } from "../components/WebRTCSession";
import { PreMeetingTestScreen } from "../components/PreMeetingTestScreen";
import { useLeaveMeetingGuard } from "../hooks/useLeaveMeetingGuard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";

export default function AppointmentVideoSession() {
  const { appointmentId: appointmentIdParam } = useParams<{
    appointmentId: string;
  }>();
  const navigate = useNavigate();
  const { t } = useTranslation("common");
  const { user, isLoading: authLoading } = useAuth();

  const appointmentNumericId = Number(appointmentIdParam);
  const [sessionRole, setSessionRole] = useState<"USER" | "EXPERT" | null>(
    null,
  );
  const [appointment, setAppointment] = useState<
    MyAppointment | ExpertAppointment | null
  >(null);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(true);
  const [terminalBanner] = useState<AppointmentStatus | null>(null);
  const [hasJoinedCall, setHasJoinedCall] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<
    "route" | "back"
  >("route");

  const dashboardPath =
    user?.role === "EXPERT" ? "/dashboard/expert" : "/dashboard";

  const { confirmLeave } = useLeaveMeetingGuard({
    isActive: hasJoinedCall,
    onAttemptBack: () => {
      setPendingLeaveAction("back");
      setShowLeaveConfirm(true);
    },
  });

  useEffect(() => {
    if (
      authLoading ||
      !user?.id ||
      Number.isNaN(appointmentNumericId) ||
      appointmentNumericId < 1
    ) {
      return;
    }

    let cancelled = false;
    setResolving(true);
    setResolveError(null);

    (async () => {
      try {
        if (user.role === "EXPERT") {
          const res = await getExpertAppointments();
          const apt = res.appointments.find(
            (a) => a.id === appointmentNumericId,
          );
          if (!apt || !expertAuthUserOwnsAppointment(apt, user)) {
            if (!cancelled) {
              setResolveError(
                "This appointment was not found or you do not have access.",
              );
              setAppointment(null);
              setSessionRole(null);
            }
            return;
          }
          if (!cancelled) {
            setAppointment(apt);
            setSessionRole("EXPERT");
          }
        } else {
          const res = await getMyAppointments();
          const apt = res.appointments.find(
            (a) => a.id === appointmentNumericId,
          );
          if (!apt) {
            if (!cancelled) {
              setResolveError("Appointment not found.");
              setAppointment(null);
              setSessionRole(null);
            }
            return;
          }
          if (!cancelled) {
            setAppointment(apt);
            setSessionRole("USER");
          }
        }
      } catch {
        if (!cancelled) {
          setResolveError("Failed to load appointment.");
          setAppointment(null);
          setSessionRole(null);
        }
      } finally {
        if (!cancelled) setResolving(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, appointmentNumericId]);

  const isTerminal = appointment?.status
    ? isTerminalAppointmentStatus(appointment.status)
    : false;
  const isVideo =
    (appointment?.communicationMedium || "").toUpperCase() === "VIDEO";

  const startMs = appointment ? new Date(appointment.startAt).getTime() : 0;
  const fiveMinBeforeStartMs = startMs - 5 * 60 * 1000;
  const isBeforeAllowedJoin = Date.now() < fiveMinBeforeStartMs;

  const handleJoinCall = useCallback(async () => {
    if (!sessionRole || !user?.id || !appointment) return;
    const sMs = new Date(appointment.startAt).getTime();
    if (Date.now() < sMs - 5 * 60 * 1000) {
      return;
    }
    try {
      await postAppointmentJoin(appointmentNumericId, {
        participantId: user.id,
        role: sessionRole,
      });
    } catch (e) {
      console.error("Failed to record join", e);
    }
    setHasJoinedCall(true);
  }, [appointment, appointmentNumericId, sessionRole, user?.id]);

  if (!authLoading && !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `/appointments/${appointmentIdParam}/video` }}
      />
    );
  }

  if (authLoading || !user) {
    return (
      <div className="dark fixed inset-0 z-40 flex items-center justify-center bg-[#070a0f] select-none">
        <div className="flex flex-col items-center gap-4">
          <img
            src="/white-logo.png"
            alt="MindCurePath"
            draggable={false}
            className="h-10 w-auto object-contain"
          />
          <Spinner className="size-8 text-[#7eb8aa]" />
          <p className="text-sm text-stone-400 tracking-wide">
            Signing you in…
          </p>
        </div>
      </div>
    );
  }

  if (Number.isNaN(appointmentNumericId) || appointmentNumericId < 1) {
    return <Navigate to={dashboardPath} replace />;
  }

  const counterpartyLabel =
    sessionRole === "EXPERT"
      ? appointment && "user" in appointment
        ? appointment.user?.name?.trim() || appointment.user?.email || "Client"
        : "Client session"
      : appointment && "expert" in appointment && appointment.expert
        ? appointment.expert.user?.name?.trim() ||
          appointment.expert.user?.email ||
          "Expert"
        : "Video session";

  let counterpartyAvatarRaw: string | null | undefined = null;
  if (sessionRole === "EXPERT" && appointment && "user" in appointment) {
    counterpartyAvatarRaw = (appointment as ExpertAppointment).user?.avatarUrl;
  } else if (appointment && "expert" in appointment && appointment.expert) {
    counterpartyAvatarRaw = (appointment as MyAppointment).expert.user
      ?.avatarUrl;
  }

  const showJitsiStage =
    appointment && isVideo && !isTerminal && !terminalBanner && hasJoinedCall;

  const showScheduledJoinHint =
    appointment &&
    isScheduledAwaitingJoinInBookedWindow(
      appointment.status,
      appointment.startAt,
      appointment.endAt,
    );

  return (
    <div className="dark fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#14181f] text-white select-none">
      {/* Ambient background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        aria-hidden
      >
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-[#44666C]/25 blur-[110px]" />
        <div className="absolute -bottom-48 -left-24 h-112 w-md rounded-full bg-[#2d4a52]/30 blur-[120px]" />
      </div>

      <header className="relative z-10 shrink-0 border-b border-white/[0.08] bg-[#181c24]/85 backdrop-blur-xl">
        <div className="flex items-center gap-2 sm:gap-4 px-3 py-2.5 sm:px-5 sm:py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (hasJoinedCall) {
                setPendingLeaveAction("route");
                setShowLeaveConfirm(true);
              } else {
                navigate(dashboardPath);
              }
            }}
            className="h-9 rounded-full border-white/10 bg-white/[0.06] px-3 sm:px-3.5 text-stone-200 hover:bg-white/12 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Leave</span>
          </Button>

          {/* MindCurePath Brand Lockup */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-[#44666C] to-[#2d4a52] p-1.5 shadow-lg shadow-black/20">
              <img
                src="/white-logo.png"
                alt="MindCurePath"
                draggable={false}
                className="h-full w-full object-contain"
              />
            </div>
            <span className="hidden md:inline-block text-sm font-semibold tracking-tight text-white">
              Mind<span className="text-[#7eb8aa]">Cure</span>Path
            </span>
          </div>

          <Separator orientation="vertical" className="hidden md:block h-6 bg-white/10" />

          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-sm font-semibold tracking-tight text-white sm:text-base">
                {counterpartyLabel}
              </h1>
              {showJitsiStage ? (
                <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5">
                  Live
                </Badge>
              ) : null}
            </div>
            <p className="truncate text-xs text-stone-500">
              Appointment #{appointmentNumericId}
              {sessionRole === "EXPERT"
                ? " · Expert view"
                : " · Your booking"}
            </p>
            {appointment?.userConcern?.trim() ? (
              <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-stone-400 sm:line-clamp-none sm:max-w-xl">
                <span className="font-medium text-stone-500">
                  <MessageSquareText className="mr-1 inline size-3 align-text-bottom opacity-80" />
                  {sessionRole === "EXPERT"
                    ? t("appointmentConcernFromClient")
                    : t("appointmentConcernYouShared")}
                  :{" "}
                </span>
                {appointment.userConcern.trim()}
              </p>
            ) : null}
          </div>

          <Badge
            variant="outline"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-normal text-stone-400"
          >
            <Shield className="h-3.5 w-3.5 text-[#7eb8aa]/80" />
            <span>Private session</span>
          </Badge>

          {!hasJoinedCall && !isTerminal && isVideo ? (
            <Button
              type="button"
              onClick={handleJoinCall}
              disabled={isBeforeAllowedJoin}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                isBeforeAllowedJoin
                  ? "bg-white/[0.08] text-slate-400 border border-white/[0.06]"
                  : "bg-[#44666C] hover:bg-[#385960] text-white"
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isBeforeAllowedJoin ? "Opens 5m before" : "Join call"}
              </span>
            </Button>
          ) : null}
        </div>
      </header>

      {showScheduledJoinHint && !terminalBanner ? (
        <Alert
          className="relative z-10 mx-3 mt-3 w-auto rounded-2xl border-emerald-500/25 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-100 shadow-xl backdrop-blur-md sm:mx-4"
          role="status"
        >
          <AlertTitle className="font-semibold text-emerald-50">
            {t("sessionHasStartedPleaseJoin")}
          </AlertTitle>
        </Alert>
      ) : null}

      {terminalBanner ? (
        <Alert className="relative z-10 mx-3 mt-3 w-auto rounded-2xl border-white/10 bg-[#121a24]/90 px-4 py-3 text-sm shadow-xl backdrop-blur-md sm:mx-4">
          <AlertDescription className="text-stone-300">
            Session ended — status{" "}
            <span className="font-semibold text-[#7eb8aa]">
              {getAppointmentStatusLabel(terminalBanner)}
            </span>
          </AlertDescription>
          <Link
            to={dashboardPath}
            className="mt-2 inline-flex text-sm font-medium text-[#a8d4c4] underline-offset-2 hover:underline"
          >
            Return to dashboard
          </Link>
        </Alert>
      ) : null}

      <main className="relative z-1 flex min-h-0 flex-1 flex-col overflow-hidden">
        {resolveError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
            <Card className="rounded-2xl border-white/10 bg-white/4 text-white max-w-md w-full py-0">
              <CardContent className="p-8 space-y-5">
                <img
                  src="/white-logo.png"
                  alt="MindCurePath"
                  draggable={false}
                  className="mx-auto h-9 w-auto object-contain opacity-90"
                />
                <p className="text-stone-300 text-sm">{resolveError}</p>
                <Button asChild className="rounded-xl bg-[#44666C] hover:bg-[#365a62] text-white">
                  <Link to={dashboardPath}>Go to dashboard</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : resolving ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
            <Card className="relative w-full max-w-lg aspect-video rounded-2xl border-white/10 bg-[#0a0e14] shadow-2xl overflow-hidden py-0">
              <CardContent className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 bg-linear-to-br from-[#44666C]/20 via-transparent to-[#2d4a52]/20">
                <img
                  src="/white-logo.png"
                  alt="MindCurePath"
                  draggable={false}
                  className="h-9 w-auto object-contain"
                />
                <Spinner className="size-8 text-[#7eb8aa]" />
                <p className="text-sm text-stone-400">Preparing your room…</p>
              </CardContent>
            </Card>
          </div>
        ) : !appointment ? (
          <div className="flex flex-1 items-center justify-center text-stone-500">
            No appointment loaded.
          </div>
        ) : isTerminal ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
            <Card className="rounded-2xl border-white/10 bg-white/4 text-white max-w-md w-full py-0">
              <CardContent className="p-8 space-y-5">
                <img
                  src="/white-logo.png"
                  alt="MindCurePath"
                  draggable={false}
                  className="mx-auto h-9 w-auto object-contain opacity-90"
                />
                <p className="text-stone-300 text-sm">
                  This appointment is no longer active (
                  {getAppointmentStatusLabel(appointment.status)}).
                </p>
                <Button asChild className="rounded-xl bg-[#44666C] hover:bg-[#365a62] text-white">
                  <Link to={dashboardPath}>Back to dashboard</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : !isVideo ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
            <Card className="rounded-2xl border-white/10 bg-white/4 text-white max-w-md w-full py-0">
              <CardContent className="p-8 space-y-5">
                <img
                  src="/white-logo.png"
                  alt="MindCurePath"
                  draggable={false}
                  className="mx-auto h-9 w-auto object-contain opacity-90"
                />
                <p className="text-stone-300 text-sm">
                  This session is not a video appointment. Use your phone or chat as
                  arranged.
                </p>
              </CardContent>
            </Card>
          </div>
        ) : hasJoinedCall ? (
          <WebRTCSession
            appointmentId={appointmentNumericId.toString()}
            userId={user?.id?.toString() ?? ""}
            localParticipantName={user?.name?.trim() || user?.email || "You"}
            localParticipantImage={getAvatarUrl(user?.avatarUrl)}
            remoteParticipantName={counterpartyLabel}
            remoteParticipantImage={getAvatarUrl(counterpartyAvatarRaw)}
            backendUrl={BACKEND_URL}
            onLeave={() => navigate(dashboardPath)}
            role={sessionRole as "USER" | "EXPERT"}
          />
        ) : (
          <PreMeetingTestScreen
            startAt={appointment.startAt}
            endAt={appointment.endAt}
            appointmentId={appointmentNumericId}
            counterpartyName={counterpartyLabel}
            onJoinCall={handleJoinCall}
            onLeave={() => navigate(dashboardPath)}
          />
        )}
      </main>

      {/* Leave Confirmation Modal */}
      <AlertDialog open={showLeaveConfirm} onOpenChange={setShowLeaveConfirm}>
        <AlertDialogContent className="dark z-[300] max-w-sm rounded-2xl border-white/10 bg-[#0c1219] p-6 text-white">
          <AlertDialogHeader className="items-center text-center sm:place-items-center sm:text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 ring-1 ring-red-500/30 mb-1">
              <LogOut className="h-6 w-6 text-red-400" />
            </div>
            <AlertDialogTitle className="text-lg font-semibold text-white">
              Leave Meeting?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-stone-400 leading-relaxed">
              Are you sure you want to leave this session? You can rejoin
              later if the session is still active.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="bg-transparent border-t-0 mx-0 mb-0 p-0 pt-2 sm:flex-row gap-3">
            <AlertDialogCancel className="flex-1 rounded-xl border-white/10 bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white">
              Stay
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setShowLeaveConfirm(false);
                confirmLeave(pendingLeaveAction, () =>
                  navigate(dashboardPath, { replace: true }),
                );
              }}
              className="flex-1 rounded-xl bg-red-500 text-white hover:bg-red-600"
            >
              Leave Meeting
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
