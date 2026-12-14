import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  getAvatarUrl,
  getLiveClassSessionDetails,
  type LiveClassSessionDetailsResponse,
} from "../lib/api";
import { LiveClassRoomSession } from "../components/LiveClassRoomSession";
import { PreMeetingTestScreen } from "../components/PreMeetingTestScreen";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

export default function LiveClassVideoSession() {
  const { sessionId: sessionIdParam } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const { user, isLoading: authLoading } = useAuth();

  const sessionId = Number(sessionIdParam);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] =
    useState<LiveClassSessionDetailsResponse | null>(null);
  const [hasJoined, setHasJoined] = useState(false);

  const fallbackRoute =
    user?.role === "EXPERT" ? "/dashboard/expert" : "/live-classes";

  useEffect(() => {
    if (authLoading || !user?.id || !Number.isInteger(sessionId) || sessionId < 1) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    getLiveClassSessionDetails(sessionId)
      .then((res) => {
        if (!cancelled) setDetails(res);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err?.message || "Unable to load live class session.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, sessionId, user?.id]);

  if (!authLoading && !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `/live-classes/session/${sessionIdParam}` }}
      />
    );
  }

  if (authLoading || loading) {
    return (
      <div className="dark fixed inset-0 z-40 flex items-center justify-center bg-[#0c1118] text-white select-none">
        <div className="flex flex-col items-center gap-3">
          <Spinner className="size-8 text-teal-400" />
          <p className="text-sm text-slate-400">Preparing LiveKit classroom…</p>
        </div>
      </div>
    );
  }

  if (!Number.isInteger(sessionId) || sessionId < 1) {
    return <Navigate to={fallbackRoute} replace />;
  }

  if (error || !details) {
    return (
      <div className="dark fixed inset-0 z-40 flex items-center justify-center bg-[#0c1118] p-4 text-white select-none">
        <Card className="max-w-md w-full bg-[#161c26] border-white/10 text-white">
          <CardContent className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-bold">Cannot Open Live Class</h1>
            <p className="text-sm text-slate-300">
              {error || "This session is unavailable."}
            </p>
            <Button onClick={() => navigate(fallbackRoute)} className="w-full">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { session, role } = details;
  if (session.status === "CANCELLED" || session.status === "COMPLETED") {
    return (
      <div className="dark fixed inset-0 z-40 flex items-center justify-center bg-[#0c1118] p-4 text-white select-none">
        <Card className="max-w-md w-full bg-[#161c26] border-white/10 text-white">
          <CardContent className="p-6 text-center space-y-4">
            <h1 className="text-lg font-bold">
              Class {session.status === "CANCELLED" ? "Cancelled" : "Completed"}
            </h1>
            <p className="text-sm text-slate-300">
              {session.title} ({session.subjectName}) is no longer active.
            </p>
            <Button onClick={() => navigate(fallbackRoute)} className="w-full">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Return
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (hasJoined && user) {
    return (
      <LiveClassRoomSession
        sessionId={session.id}
        sessionTitle={session.title}
        subjectName={session.subjectName}
        batchTitle={session.batchTitle}
        localUserId={Number(user.id)}
        localName={user.name || (role === "TEACHER" ? "Teacher" : "Student")}
        localAvatar={getAvatarUrl(user.avatarUrl)}
        onLeave={() => navigate(fallbackRoute)}
        onSessionError={(msg) => {
          setHasJoined(false);
          setError(msg);
        }}
      />
    );
  }

  return (
    <div className="dark fixed inset-0 z-40 overflow-y-auto bg-[#14181f] text-white select-none">
      <PreMeetingTestScreen
        startAt={session.startAt}
        endAt={session.endAt}
        appointmentId={session.id}
        counterpartyName={
          role === "TEACHER"
            ? `${session.batchTitle || session.subjectName} (Classroom)`
            : `${session.teacher.name} · ${session.subjectName}`
        }
        onJoinCall={() => setHasJoined(true)}
        onLeave={() => navigate(fallbackRoute)}
      />
    </div>
  );
}
