import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mic,
  MicOff,
  RefreshCw,
  Settings,
  Shield,
  Users,
  Video,
  Volume2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  BACKEND_URL,
  getAvatarUrl,
  getInstantMeetingInfo,
  type PublicInstantMeetingInfo,
} from "../lib/api";
import { DeviceSettingsModal } from "../components/DeviceSettingsModal";
import { InstantWebRTCSession } from "../components/InstantWebRTCSession";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const DISPLAY_NAME_STORAGE_KEY = "mcp:instant:displayName";

function getOrCreateParticipantId(roomCode: string): string {
  const key = `mcp:instant:pid:${roomCode}`;
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(key, generated);
    return generated;
  } catch {
    return `guest_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export default function InstantVideoSession() {
  const { roomCode: rawRoomCode } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const roomCode = (rawRoomCode || "").trim().toLowerCase();
  const participantId = useMemo(
    () => getOrCreateParticipantId(roomCode || "default"),
    [roomCode],
  );

  const [loading, setLoading] = useState(true);
  const [meetingInfo, setMeetingInfo] =
    useState<PublicInstantMeetingInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(DISPLAY_NAME_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [nameError, setNameError] = useState<string | null>(null);
  const [hasJoinedCall, setHasJoinedCall] = useState(false);
  const [roomBlockMessage, setRoomBlockMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Pre-meeting media test state
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [isVideoOn, setIsVideoOn] = useState(true);
  const [isAudioOn, setIsAudioOn] = useState(true);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isTestingSpeaker, setIsTestingSpeaker] = useState(false);
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [selectedAudioInput, setSelectedAudioInput] = useState("default");
  const [selectedVideoInput, setSelectedVideoInput] = useState("default");
  const [selectedAudioOutput, setSelectedAudioOutput] = useState("default");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Pre-fill display name if signed in and field is still empty
  useEffect(() => {
    if (!displayName && user?.name?.trim()) {
      setDisplayName(user.name.trim());
    }
  }, [user?.name, displayName]);

  const loadMeetingInfo = useCallback(async () => {
    if (!roomCode) {
      setErrorMessage("Invalid meeting link.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMessage(null);
    try {
      const info = await getInstantMeetingInfo(roomCode, BACKEND_URL);
      setMeetingInfo(info);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to load meeting room.",
      );
    } finally {
      setLoading(false);
    }
  }, [roomCode]);

  useEffect(() => {
    void loadMeetingInfo();
  }, [loadMeetingInfo]);

  const stopPreviewMedia = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
  }, []);

  const initPreviewMedia = useCallback(
    async (audioDevId?: string, videoDevId?: string) => {
      try {
        setMediaError(null);
        stopPreviewMedia();

        const constraints: MediaStreamConstraints = {
          video:
            videoDevId && videoDevId !== "default"
              ? { deviceId: { exact: videoDevId } }
              : { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio:
            audioDevId && audioDevId !== "default"
              ? { deviceId: { exact: audioDevId } }
              : true,
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        localStreamRef.current = stream;
        setLocalStream(stream);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        try {
          const AudioContextClass =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          if (AudioContextClass) {
            const audioCtx = new AudioContextClass();
            audioCtxRef.current = audioCtx;
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.5;
            analyserRef.current = analyser;

            const audioTrack = stream.getAudioTracks()[0];
            if (audioTrack) {
              const source = audioCtx.createMediaStreamSource(
                new MediaStream([audioTrack]),
              );
              source.connect(analyser);

              const dataArray = new Uint8Array(analyser.frequencyBinCount);
              const updateLevel = () => {
                if (!analyserRef.current) return;
                analyserRef.current.getByteFrequencyData(dataArray);
                let sum = 0;
                for (let i = 0; i < dataArray.length; i++) {
                  sum += dataArray[i];
                }
                const avg = sum / dataArray.length;
                setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
                animFrameRef.current = requestAnimationFrame(updateLevel);
              };
              updateLevel();
            }
          }
        } catch {
          // ignore audio analyzer failure
        }
      } catch {
        setMediaError(
          "Camera or microphone permission is unavailable or denied. You can still join, or allow permissions in your browser settings.",
        );
      }
    },
    [stopPreviewMedia],
  );

  const canJoinPrecheck =
    !loading &&
    !errorMessage &&
    !roomBlockMessage &&
    Boolean(meetingInfo?.active) &&
    !meetingInfo?.isFull &&
    !hasJoinedCall;

  useEffect(() => {
    if (canJoinPrecheck) {
      void initPreviewMedia();
    }
    return () => {
      stopPreviewMedia();
    };
  }, [canJoinPrecheck, initPreviewMedia, stopPreviewMedia]);

  useEffect(() => {
    if (videoRef.current && localStream) {
      videoRef.current.srcObject = localStream;
    }
  }, [localStream, isVideoOn]);

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) {
      setIsVideoOn((v) => !v);
      return;
    }
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = !videoTrack.enabled;
      setIsVideoOn(videoTrack.enabled);
    }
  };

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) {
      setIsAudioOn((a) => !a);
      return;
    }
    const audioTrack = stream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled;
      setIsAudioOn(audioTrack.enabled);
      if (!audioTrack.enabled) setAudioLevel(0);
    }
  };

  const handleTestSpeaker = () => {
    if (isTestingSpeaker) return;
    setIsTestingSpeaker(true);
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioContextClass();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.25);
      osc.frequency.setValueAtTime(783.99, now + 0.5);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.2);
      setTimeout(() => {
        setIsTestingSpeaker(false);
        void ctx.close().catch(() => {});
      }, 1300);
    } catch {
      setIsTestingSpeaker(false);
    }
  };

  const handlePreviewDeviceChange = (
    deviceId: string,
    kind: "audioinput" | "videoinput" | "audiooutput",
  ) => {
    if (kind === "videoinput") {
      setSelectedVideoInput(deviceId);
      void initPreviewMedia(selectedAudioInput, deviceId);
    } else if (kind === "audioinput") {
      setSelectedAudioInput(deviceId);
      void initPreviewMedia(deviceId, selectedVideoInput);
    } else if (kind === "audiooutput") {
      setSelectedAudioOutput(deviceId);
    }
  };

  const handleJoinSession = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = displayName.trim();
    if (!cleaned) {
      setNameError("Please enter your name to join the 1:1 session.");
      return;
    }
    setNameError(null);
    try {
      window.sessionStorage.setItem(DISPLAY_NAME_STORAGE_KEY, cleaned);
    } catch {
      // ignore
    }
    stopPreviewMedia();
    setHasJoinedCall(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  const sessionTitle = meetingInfo?.meeting?.title || "1:1 Video Session";

  return (
    <div className="dark fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#070a0f] text-white select-none">
      {/* Ambient glow */}
      <div className="pointer-events-none absolute inset-0 opacity-40" aria-hidden>
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-[#44666C]/25 blur-[100px]" />
        <div className="absolute -bottom-48 -left-24 h-112 w-md rounded-full bg-[#2d4a52]/30 blur-[120px]" />
      </div>

      {/* Header */}
      <header className="relative z-10 shrink-0 border-b border-white/8 bg-[#0c1219]/85 backdrop-blur-xl">
        <div className="flex items-center gap-2 sm:gap-4 px-3 py-2.5 sm:px-5 sm:py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate("/")}
            className="rounded-xl border-white/10 bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Home</span>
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

          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight text-white sm:text-base">
                  {sessionTitle}
                </h1>
                <Badge className="hidden sm:inline-flex border-[#7eb8aa]/30 bg-[#44666C]/25 text-[#a8d4c4] text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5">
                  1:1 Room
                </Badge>
              </div>
              <p className="truncate text-xs text-stone-500">
                MindCurePath Video · Room {roomCode || "—"}
              </p>
            </div>
          </div>

          {meetingInfo?.active && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyLink}
              className="shrink-0 rounded-xl border-white/10 bg-white/5 text-xs font-medium text-stone-200 hover:bg-white/10 hover:text-white"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#7eb8aa]" />
                  <span className="hidden sm:inline">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Copy Link</span>
                </>
              )}
            </Button>
          )}

          <Badge
            variant="outline"
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-normal text-stone-400"
          >
            <Shield className="h-3.5 w-3.5 text-[#7eb8aa]/80" />
            <span>Private 1:1 session</span>
          </Badge>
        </div>
      </header>

      <main className="relative z-1 flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
            <img
              src="/white-logo.png"
              alt="MindCurePath"
              draggable={false}
              className="h-10 w-auto object-contain"
            />
            <Spinner className="size-8 text-[#7eb8aa]" />
            <p className="text-sm text-stone-400">Checking meeting room…</p>
          </div>
        ) : errorMessage || roomBlockMessage || !meetingInfo?.active || meetingInfo?.isFull ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <Card className="w-full max-w-md rounded-2xl border-white/10 bg-[#0c1219]/90 text-white shadow-2xl py-0">
              <CardContent className="p-7 space-y-5">
                <img
                  src="/white-logo.png"
                  alt="MindCurePath"
                  draggable={false}
                  className="mx-auto h-9 w-auto object-contain opacity-90"
                />
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400">
                  <AlertCircle className="h-7 w-7" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-xl font-semibold text-white">
                    {roomBlockMessage || meetingInfo?.isFull
                      ? "Session Is Full (2/2)"
                      : meetingInfo?.reason === "ENDED"
                        ? "Session Ended"
                        : meetingInfo?.reason === "EXPIRED"
                          ? "Link Expired"
                          : "Unavailable Meeting Link"}
                  </h2>
                  <p className="text-sm text-stone-400 leading-relaxed">
                    {roomBlockMessage ||
                      (meetingInfo?.isFull
                        ? "This 1:1 video session already has 2 participants connected."
                        : errorMessage ||
                          meetingInfo?.message ||
                          "This meeting link is invalid or no longer active.")}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setRoomBlockMessage(null);
                      setHasJoinedCall(false);
                      void loadMeetingInfo();
                    }}
                    className="flex-1 rounded-xl border-white/10 bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Refresh
                  </Button>
                  <Button
                    asChild
                    className="flex-1 rounded-xl bg-[#44666C] hover:bg-[#365a62] text-white"
                  >
                    <Link to="/">MindCurePath Home</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : hasJoinedCall ? (
          <InstantWebRTCSession
            roomCode={roomCode}
            meetingTitle={sessionTitle}
            participantId={participantId}
            localParticipantName={displayName.trim() || "Guest"}
            localParticipantImage={getAvatarUrl(user?.avatarUrl)}
            initialVideoEnabled={isVideoOn}
            initialAudioEnabled={isAudioOn}
            initialVideoInput={selectedVideoInput}
            initialAudioInput={selectedAudioInput}
            initialAudioOutput={selectedAudioOutput}
            backendUrl={BACKEND_URL}
            onLeave={() => {
              setHasJoinedCall(false);
              void loadMeetingInfo();
            }}
            onRoomFull={(msg) => {
              setHasJoinedCall(false);
              setRoomBlockMessage(msg);
            }}
            onRoomError={(_reason, msg) => {
              setHasJoinedCall(false);
              setErrorMessage(msg);
            }}
          />
        ) : (
          /* Pre-join Lobby & Device Check */
          <div className="flex flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-8 sm:py-8 max-w-5xl mx-auto w-full">
            {/* Banner */}
            <Card className="mb-6 rounded-2xl border-[#44666C]/40 bg-linear-to-r from-[#0c161d] via-[#102026] to-[#0c161d] text-white shadow-xl py-0">
              <CardContent className="p-5 sm:p-6">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Badge className="bg-[#44666C]/35 border-[#7eb8aa]/30 text-[#a8d4c4] hover:bg-[#44666C]/40 rounded-lg px-2.5 py-1 gap-1.5">
                        <Video className="w-3.5 h-3.5" />
                        <span>1:1 Private Video Session</span>
                      </Badge>
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-xs font-medium text-stone-200">
                        <img
                          src="/white-logo.png"
                          alt="MindCurePath"
                          draggable={false}
                          className="h-3.5 w-auto object-contain"
                        />
                        <span>
                          Mind<span className="text-[#7eb8aa]">Cure</span>Path
                        </span>
                      </div>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      {sessionTitle}
                    </h2>
                    <p className="text-sm text-stone-300 max-w-2xl">
                      Enter your name, check your camera and microphone, and join the 1:1 call. No account sign-in is required.
                    </p>
                  </div>

                  <div className="shrink-0 flex flex-col items-start md:items-end gap-1.5 bg-black/40 border border-white/10 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-2 text-xs text-stone-300 font-medium">
                      <Users className="h-3.5 w-3.5 text-[#7eb8aa]" />
                      <span>
                        {meetingInfo.participantCount === 1
                          ? "1 person is already in the room"
                          : "Room is ready (0/2 joined)"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-stone-400">
                      <Clock className="h-3.5 w-3.5 text-[#7eb8aa]" />
                      <span>
                        {meetingInfo.meeting?.durationMinutes
                          ? `${meetingInfo.meeting.durationMinutes} min session limit`
                          : "No fixed time limit"}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {mediaError && (
              <Alert className="mb-6 rounded-xl border-amber-500/30 bg-amber-950/40 text-amber-200">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <AlertDescription className="text-amber-200">
                  {mediaError}
                </AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Camera Preview */}
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black/80 border border-white/10 shadow-2xl flex items-center justify-center">
                  {isVideoOn && localStream && localStream.getVideoTracks().length > 0 ? (
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-3 text-stone-400">
                      <div className="h-16 w-16 rounded-full bg-white/5 flex items-center justify-center border border-white/10">
                        <CameraOff className="h-7 w-7 text-stone-400" />
                      </div>
                      <p className="text-sm font-medium">Camera is turned off</p>
                    </div>
                  )}

                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    {isVideoOn && localStream && localStream.getVideoTracks().length > 0 ? (
                      <Badge className="border-emerald-500/40 bg-black/60 backdrop-blur-md text-emerald-300 px-3 py-1 gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Camera working</span>
                      </Badge>
                    ) : (
                      <Badge className="border-stone-600 bg-black/60 backdrop-blur-md text-stone-300 px-3 py-1 gap-1.5">
                        <CameraOff className="h-3.5 w-3.5 text-stone-400" />
                        <span>Camera off</span>
                      </Badge>
                    )}
                  </div>

                  <div className="absolute bottom-3 inset-x-3 flex items-center justify-center gap-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 rounded-xl">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon"
                          onClick={toggleMic}
                          className={`h-11 w-11 rounded-xl border ${
                            isAudioOn
                              ? "bg-white/15 border-white/20 text-white hover:bg-white/25"
                              : "bg-red-500/80 border-red-500 text-white hover:bg-red-600"
                          }`}
                        >
                          {isAudioOn ? (
                            <Mic className="h-5 w-5" />
                          ) : (
                            <MicOff className="h-5 w-5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent className="dark z-[300]">
                        {isAudioOn ? "Mute Microphone" : "Unmute Microphone"}
                      </TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon"
                          onClick={toggleCamera}
                          className={`h-11 w-11 rounded-xl border ${
                            isVideoOn
                              ? "bg-white/15 border-white/20 text-white hover:bg-white/25"
                              : "bg-red-500/80 border-red-500 text-white hover:bg-red-600"
                          }`}
                        >
                          {isVideoOn ? (
                            <Camera className="h-5 w-5" />
                          ) : (
                            <CameraOff className="h-5 w-5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent className="dark z-[300]">
                        {isVideoOn ? "Turn Camera Off" : "Turn Camera On"}
                      </TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon"
                          onClick={() => setShowDeviceSettings(true)}
                          className="h-11 w-11 rounded-xl bg-white/15 border border-white/20 text-white hover:bg-white/25"
                        >
                          <Settings className="h-5 w-5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent className="dark z-[300]">
                        Device Settings
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>
                <p className="text-xs text-stone-400 text-center">
                  Preview your camera and lighting before entering the session.
                </p>
              </div>

              {/* Right Column: Name, Mic/Speaker Check, Join */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                <Card className="rounded-2xl border-white/10 bg-linear-to-b from-white/6 to-white/2 text-white py-0">
                  <CardContent className="p-5">
                    <form
                      onSubmit={handleJoinSession}
                      className="flex flex-col gap-3"
                    >
                      <Label
                        htmlFor="instant-display-name"
                        className="text-sm font-semibold text-white"
                      >
                        Your Name
                      </Label>
                      <Input
                        id="instant-display-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => {
                          setDisplayName(e.target.value);
                          if (nameError) setNameError(null);
                        }}
                        placeholder="Enter your full name"
                        maxLength={80}
                        className="h-11 rounded-xl border-white/15 bg-black/40 px-4 text-sm text-white placeholder:text-stone-500 focus-visible:border-[#7eb8aa] select-text"
                      />
                      {nameError && (
                        <p className="text-xs text-red-400">{nameError}</p>
                      )}

                      <Button
                        type="submit"
                        className="mt-1 w-full h-11 rounded-xl bg-[#44666C] hover:bg-[#365a62] text-sm font-bold text-white shadow-lg shadow-[#44666C]/25"
                      >
                        <Video className="h-4 w-4" />
                        <span>Join 1:1 Video Call</span>
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                {/* Mic Meter */}
                <Card className="rounded-2xl border-white/10 bg-white/4 text-white py-0">
                  <CardHeader className="p-5 pb-3 flex-row items-center justify-between space-y-0">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#44666C]/30 text-[#7eb8aa]">
                        <Mic className="h-4 w-4" />
                      </div>
                      <div>
                        <CardTitle className="text-sm font-semibold text-white">
                          Microphone Test
                        </CardTitle>
                        <CardDescription className="text-[11px] text-stone-400">
                          Speak to test audio level
                        </CardDescription>
                      </div>
                    </div>
                    <Badge
                      variant={isAudioOn ? "outline" : "secondary"}
                      className={
                        isAudioOn
                          ? "border-emerald-500/30 text-emerald-400"
                          : "text-stone-400"
                      }
                    >
                      {isAudioOn ? "Active" : "Muted"}
                    </Badge>
                  </CardHeader>

                  <CardContent className="px-5 pb-5 pt-0">
                    <div className="flex items-center gap-1.5 h-6 bg-black/40 rounded-lg px-2.5 py-1 border border-white/10">
                      {Array.from({ length: 18 }).map((_, idx) => {
                        const threshold = (idx + 1) * (100 / 18);
                        const isBarLit = isAudioOn && audioLevel >= threshold;
                        return (
                          <div
                            key={idx}
                            className={`flex-1 rounded-full transition-all duration-75 ${
                              isBarLit
                                ? idx > 13
                                  ? "bg-amber-400 h-4"
                                  : "bg-[#7eb8aa] h-3.5"
                                : "bg-white/10 h-1.5"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>

                {/* Speaker Test */}
                <Card className="rounded-2xl border-white/10 bg-white/4 text-white py-0">
                  <CardHeader className="p-5 pb-2 flex-row items-center gap-2.5 space-y-0">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#44666C]/30 text-[#7eb8aa]">
                      <Volume2 className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-sm font-semibold text-white">
                        Speaker Test
                      </CardTitle>
                      <CardDescription className="text-[11px] text-stone-400">
                        Verify audio playback
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="px-5 pb-5 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleTestSpeaker}
                      disabled={isTestingSpeaker}
                      className={`w-full rounded-xl border-white/10 text-xs font-semibold ${
                        isTestingSpeaker
                          ? "bg-[#44666C] text-white border-transparent hover:bg-[#44666C]"
                          : "bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Volume2 className="h-4 w-4" />
                      <span>
                        {isTestingSpeaker
                          ? "Playing Test Chime…"
                          : "Play Test Sound"}
                      </span>
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        )}
      </main>

      {showDeviceSettings && (
        <DeviceSettingsModal
          onClose={() => setShowDeviceSettings(false)}
          onDeviceChange={handlePreviewDeviceChange}
          selectedAudioInput={selectedAudioInput}
          selectedVideoInput={selectedVideoInput}
          selectedAudioOutput={selectedAudioOutput}
        />
      )}
    </div>
  );
}
