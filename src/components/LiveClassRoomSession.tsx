import {
  ChevronLeft,
  ChevronRight,
  Clock,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Pin,
  PinOff,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  UserMinus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ConnectionState,
  DisconnectReason,
  RemoteParticipant,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";
import { DeviceSettingsModal } from "./DeviceSettingsModal";
import { FloatingControlsBar } from "./FloatingControlsBar";
import {
  endLiveClassSessionApi,
  heartbeatLiveClassSession,
  issueLiveClassSessionToken,
  leaveLiveClassSession,
  moderateLiveClassMute,
  moderateLiveClassMuteAll,
  moderateLiveClassRemove,
} from "../lib/api";
import { isScreenShareSupported } from "../lib/screenShareSupport";
import { useLocalParticipantMutes } from "../lib/useLocalParticipantMutes";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ParticipantViewModel {
  identity: string;
  name: string;
  role: "TEACHER" | "STUDENT";
  avatarUrl?: string | null;
  isLocal: boolean;
  isCameraEnabled: boolean;
  isMicEnabled: boolean;
  isSpeaking: boolean;
  cameraTrack?: Track;
  screenTrack?: Track;
  audioTrack?: Track;
  screenAudioTrack?: Track;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole?: "TEACHER" | "STUDENT";
  text: string;
  timestamp: number;
}

const GRID_PAGE_SIZE = 4;

type StageTarget = {
  identity: string;
  kind: "camera" | "screen";
};

interface LiveClassRoomSessionProps {
  sessionId: number;
  sessionTitle: string;
  subjectName: string;
  batchTitle?: string | null;
  localUserId: number;
  localName: string;
  localAvatar?: string | null;
  onLeave: () => void;
  onSessionError: (message: string) => void;
}

function parseParticipantMetadata(raw?: string): {
  role?: "TEACHER" | "STUDENT";
  avatarUrl?: string | null;
} {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as {
      role?: "TEACHER" | "STUDENT";
      avatarUrl?: string | null;
    };
  } catch {
    return {};
  }
}

function TrackVideo({
  track,
  muted = false,
  mirror = false,
  className = "w-full h-full object-contain",
}: {
  track?: Track;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !track) return;
    track.attach(el);
    void el.play().catch(() => {});
    return () => {
      track.detach(el);
    };
  }, [track]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={className}
      style={mirror ? { transform: "scaleX(-1)" } : undefined}
    />
  );
}

function RemoteAudioElement({
  track,
  outputDeviceId,
}: {
  track: Track;
  outputDeviceId: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  useEffect(() => {
    const el = audioRef.current as
      | (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
      | null;
    if (!el || !outputDeviceId || outputDeviceId === "default") return;
    if (typeof el.setSinkId === "function") {
      el.setSinkId(outputDeviceId).catch(() => {});
    }
  }, [outputDeviceId, track]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function formatTimerClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function LiveClassRoomSession({
  sessionId,
  sessionTitle,
  subjectName,
  batchTitle,
  localUserId,
  localName,
  localAvatar,
  onLeave,
  onSessionError,
}: LiveClassRoomSessionProps) {
  const roomRef = useRef<Room | null>(null);
  const isLeavingRef = useRef(false);

  const [role, setRole] = useState<"TEACHER" | "STUDENT">("STUDENT");
  const [identity, setIdentity] = useState<string>(`user-${localUserId}`);
  const [connectionState, setConnectionState] = useState<ConnectionState>(
    ConnectionState.Connecting,
  );
  const [participants, setParticipants] = useState<ParticipantViewModel[]>([]);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [sessionEndedMessage, setSessionEndedMessage] = useState<string | null>(
    null,
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);

  const [pinnedTarget, setPinnedTarget] = useState<StageTarget | null>(null);
  const [gridPage, setGridPage] = useState(0);

  // Side drawers
  const [showChat, setShowChat] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const showChatRef = useRef(false);

  // Device settings
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);
  const [selectedVideoInput, setSelectedVideoInput] = useState("default");
  const [selectedAudioInput, setSelectedAudioInput] = useState("default");
  const [selectedAudioOutput, setSelectedAudioOutput] = useState("default");

  // Teacher confirm dialogs
  const [confirmEndForAll, setConfirmEndForAll] = useState(false);
  const [moderatingIdentity, setModeratingIdentity] = useState<string | null>(
    null,
  );

  const {
    locallyMutedAudioIds,
    locallyMutedVideoIds,
    toggleLocalAudioMute,
    toggleLocalVideoMute,
    enforceLocalMutesOnPublication,
    resetLocalMutes,
  } = useLocalParticipantMutes();

  useEffect(() => {
    showChatRef.current = showChat;
    if (showChat) setUnreadCount(0);
  }, [showChat]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const syncParticipantsFromRoom = useCallback((room: Room) => {
    const local = room.localParticipant;
    const localMeta = parseParticipantMetadata(local.metadata);
    const localCamPub = local.getTrackPublication(Track.Source.Camera);
    const localMicPub = local.getTrackPublication(Track.Source.Microphone);
    const localScreenPub = local.getTrackPublication(Track.Source.ScreenShare);

    const list: ParticipantViewModel[] = [
      {
        identity: local.identity,
        name: local.name || localName,
        role: localMeta.role || "STUDENT",
        avatarUrl: localMeta.avatarUrl || localAvatar,
        isLocal: true,
        isCameraEnabled: Boolean(localCamPub && !localCamPub.isMuted),
        isMicEnabled: Boolean(localMicPub && !localMicPub.isMuted),
        isSpeaking: local.isSpeaking,
        cameraTrack: localCamPub?.track,
        screenTrack: localScreenPub?.track,
      },
    ];

    setIsVideoEnabled(Boolean(localCamPub && !localCamPub.isMuted));
    setIsAudioEnabled(Boolean(localMicPub && !localMicPub.isMuted));
    setIsScreenSharing(Boolean(localScreenPub?.track));

    room.remoteParticipants.forEach((p: RemoteParticipant) => {
      const meta = parseParticipantMetadata(p.metadata);
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const micPub = p.getTrackPublication(Track.Source.Microphone);
      const screenPub = p.getTrackPublication(Track.Source.ScreenShare);
      const screenAudioPub = p.getTrackPublication(
        Track.Source.ScreenShareAudio,
      );

      list.push({
        identity: p.identity,
        name: p.name || "Participant",
        role: meta.role || "STUDENT",
        avatarUrl: meta.avatarUrl,
        isLocal: false,
        isCameraEnabled: Boolean(camPub && !camPub.isMuted && camPub.track),
        isMicEnabled: Boolean(micPub && !micPub.isMuted),
        isSpeaking: p.isSpeaking,
        cameraTrack: camPub?.track,
        screenTrack: screenPub?.track,
        audioTrack: micPub?.track,
        screenAudioTrack: screenAudioPub?.track,
      });
    });

    // Sort Teacher first, then local, then students alphabetically
    list.sort((a, b) => {
      if (a.role !== b.role) return a.role === "TEACHER" ? -1 : 1;
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    setParticipants(list);
  }, [localAvatar, localName]);

  useEffect(() => {
    let active = true;
    isLeavingRef.current = false;
    let livekitRoom: Room | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let countdownTimer: ReturnType<typeof setInterval> | null = null;

    async function init() {
      let tokenData: Awaited<ReturnType<typeof issueLiveClassSessionToken>>;
      try {
        tokenData = await issueLiveClassSessionToken(sessionId);
      } catch (err: any) {
        if (!active) return;
        onSessionError(err?.message || "Unable to join this live class.");
        return;
      }

      if (!active) return;
      setRole(tokenData.role);
      setIdentity(tokenData.identity);
      setRemainingSeconds(tokenData.remainingSeconds);

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: { width: 1280, height: 720, frameRate: 30 },
        },
      });
      livekitRoom = room;
      roomRef.current = room;

      const handleSync = () => {
        if (active) syncParticipantsFromRoom(room);
      };

      room
        .on(RoomEvent.ConnectionStateChanged, (st) => {
          if (active) setConnectionState(st);
        })
        .on(RoomEvent.ParticipantConnected, (p) => {
          if (!active) return;
          setToastMessage(`${p.name || "Participant"} joined the class`);
          syncParticipantsFromRoom(room);
        })
        .on(RoomEvent.ParticipantDisconnected, (p) => {
          if (!active) return;
          setToastMessage(`${p.name || "Participant"} left the class`);
          syncParticipantsFromRoom(room);
        })
        .on(RoomEvent.TrackPublished, (pub, participant) => {
          if (!active) return;
          enforceLocalMutesOnPublication(pub, participant);
          syncParticipantsFromRoom(room);
        })
        .on(RoomEvent.TrackUnpublished, handleSync)
        .on(RoomEvent.TrackSubscribed, (_track, pub, participant) => {
          if (!active) return;
          enforceLocalMutesOnPublication(pub, participant);
          syncParticipantsFromRoom(room);
        })
        .on(RoomEvent.TrackUnsubscribed, handleSync)
        .on(RoomEvent.TrackMuted, (pub, participant) => {
          if (
            participant.isLocal &&
            pub.source === Track.Source.Microphone &&
            !isLeavingRef.current
          ) {
            setToastMessage("Your microphone was muted");
          }
          handleSync();
        })
        .on(RoomEvent.TrackUnmuted, handleSync)
        .on(RoomEvent.LocalTrackPublished, handleSync)
        .on(RoomEvent.LocalTrackUnpublished, handleSync)
        .on(RoomEvent.ActiveSpeakersChanged, handleSync)
        .on(RoomEvent.DataReceived, (payload, participant) => {
          if (!active) return;
          try {
            const raw = new TextDecoder().decode(payload);
            const parsed = JSON.parse(raw) as {
              type?: string;
              text?: string;
              senderName?: string;
              senderRole?: "TEACHER" | "STUDENT";
              timestamp?: number;
            };
            if (parsed.type === "chat" && parsed.text) {
              const msg: ChatMessage = {
                id: `${participant?.identity || "peer"}-${parsed.timestamp || Date.now()}-${Math.random()}`,
                senderId: participant?.identity || "peer",
                senderName: parsed.senderName || participant?.name || "Member",
                senderRole: parsed.senderRole,
                text: parsed.text,
                timestamp: parsed.timestamp || Date.now(),
              };
              setMessages((prev) => [...prev, msg]);
              if (!showChatRef.current) {
                setUnreadCount((c) => c + 1);
              }
            }
          } catch {
            // ignore non-chat data packets
          }
        })
        .on(RoomEvent.Disconnected, (reason) => {
          if (!active || isLeavingRef.current) return;
          if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
            setSessionEndedMessage("You were removed from this class by the teacher.");
          } else if (reason === DisconnectReason.ROOM_DELETED) {
            setSessionEndedMessage("This live class session has ended.");
          }
        });

      try {
        await room.connect(tokenData.url, tokenData.token);
      } catch (err: any) {
        if (!active) return;
        onSessionError(
          err?.message
            ? `Unable to connect to video server: ${err.message}`
            : "Unable to connect to video server.",
        );
        return;
      }

      if (!active) {
        await room.disconnect();
        return;
      }

      setConnectionState(room.state);

      let camErr = false;
      let micErr = false;
      try {
        await room.localParticipant.setCameraEnabled(true);
      } catch {
        camErr = true;
        setIsVideoEnabled(false);
      }
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch {
        micErr = true;
        setIsAudioEnabled(false);
      }
      if (camErr && micErr) {
        setMediaWarning("Camera and microphone unavailable. Viewing & chat enabled.");
      } else if (camErr) {
        setMediaWarning("Camera unavailable. Joined with audio only.");
      } else if (micErr) {
        setMediaWarning("Microphone unavailable. Joined without audio input.");
      }

      syncParticipantsFromRoom(room);

      // Attendance heartbeat every 15s
      heartbeatTimer = setInterval(() => {
        void heartbeatLiveClassSession(sessionId, 15)
          .then((res) => {
            if (res.ended && active) {
              setSessionEndedMessage("The scheduled class time has ended.");
              void room.disconnect();
            }
          })
          .catch(() => {});
      }, 15000);

      countdownTimer = setInterval(() => {
        setRemainingSeconds((prev) => {
          if (prev === null) return null;
          return Math.max(0, prev - 1);
        });
      }, 1000);
    }

    void init();

    return () => {
      active = false;
      isLeavingRef.current = true;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (countdownTimer) clearInterval(countdownTimer);
      if (livekitRoom) void livekitRoom.disconnect();
      roomRef.current = null;
      resetLocalMutes();
      void leaveLiveClassSession(sessionId);
    };
  }, [
    sessionId,
    onSessionError,
    syncParticipantsFromRoom,
    enforceLocalMutesOnPublication,
    resetLocalMutes,
  ]);

  const toggleVideo = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isVideoEnabled;
    try {
      await room.localParticipant.setCameraEnabled(next);
      setIsVideoEnabled(next);
      syncParticipantsFromRoom(room);
    } catch {
      setToastMessage("Could not toggle camera");
    }
  };

  const toggleAudio = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isAudioEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setIsAudioEnabled(next);
      syncParticipantsFromRoom(room);
    } catch {
      setToastMessage("Could not toggle microphone");
    }
  };

  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;
    if (!isScreenShareSupported()) {
      setToastMessage("Screen sharing is not supported on this browser.");
      return;
    }
    try {
      await room.localParticipant.setScreenShareEnabled(!isScreenSharing);
      syncParticipantsFromRoom(room);
    } catch {
      setToastMessage("Screen share cancelled or unavailable.");
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const room = roomRef.current;
    const trimmed = chatInput.trim();
    if (!room || !trimmed) return;

    const payload = {
      type: "chat",
      text: trimmed,
      senderName: localName,
      senderRole: role,
      timestamp: Date.now(),
    };
    try {
      await room.localParticipant.publishData(
        new TextEncoder().encode(JSON.stringify(payload)),
        { reliable: true },
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `local-${payload.timestamp}`,
          senderId: identity,
          senderName: `${localName} (You)`,
          senderRole: role,
          text: trimmed,
          timestamp: payload.timestamp,
        },
      ]);
      setChatInput("");
    } catch {
      setToastMessage("Failed to send message");
    }
  };

  const handleLeaveCall = async () => {
    isLeavingRef.current = true;
    if (roomRef.current) {
      await roomRef.current.disconnect();
    }
    await leaveLiveClassSession(sessionId);
    onLeave();
  };

  const handleToggleLocalAudioMute = (p: ParticipantViewModel) => {
    if (p.isLocal) return;
    const nowMuted = toggleLocalAudioMute(p.identity, roomRef.current);
    if (roomRef.current) syncParticipantsFromRoom(roomRef.current);
    setToastMessage(
      nowMuted
        ? `Muted ${p.name}'s audio for you`
        : `Unmuted ${p.name}'s audio for you`,
    );
  };

  const handleToggleLocalVideoMute = (p: ParticipantViewModel) => {
    if (p.isLocal) return;
    const nowDisabled = toggleLocalVideoMute(p.identity, roomRef.current);
    if (roomRef.current) syncParticipantsFromRoom(roomRef.current);
    setToastMessage(
      nowDisabled
        ? `Disabled ${p.name}'s video for you`
        : `Enabled ${p.name}'s video for you`,
    );
  };

  const handleMuteParticipant = async (targetIdentity: string) => {
    setModeratingIdentity(targetIdentity);
    try {
      await moderateLiveClassMute(sessionId, {
        targetIdentity,
        kind: "audio",
        muted: true,
      });
      setToastMessage("Student muted");
    } catch (err: any) {
      setToastMessage(err?.message || "Failed to mute student");
    } finally {
      setModeratingIdentity(null);
    }
  };

  const handleMuteAll = async () => {
    try {
      await moderateLiveClassMuteAll(sessionId);
      setToastMessage("All students muted");
    } catch (err: any) {
      setToastMessage(err?.message || "Failed to mute all students");
    }
  };

  const handleRemoveParticipant = async (targetIdentity: string) => {
    setModeratingIdentity(targetIdentity);
    try {
      await moderateLiveClassRemove(sessionId, targetIdentity);
      setToastMessage("Student removed from class");
    } catch (err: any) {
      setToastMessage(err?.message || "Failed to remove student");
    } finally {
      setModeratingIdentity(null);
    }
  };

  const handleEndClassForAll = async () => {
    setConfirmEndForAll(false);
    isLeavingRef.current = true;
    try {
      await endLiveClassSessionApi(sessionId);
    } catch {
      // fallback
    }
    if (roomRef.current) {
      await roomRef.current.disconnect();
    }
    onLeave();
  };

  const activeScreenParticipant = participants.find((p) => p.screenTrack);
  const effectiveStageTarget: StageTarget | null =
    pinnedTarget ??
    (activeScreenParticipant
      ? { identity: activeScreenParticipant.identity, kind: "screen" }
      : null);

  const stageParticipant = effectiveStageTarget
    ? participants.find((p) => p.identity === effectiveStageTarget.identity)
    : null;
  const stageTrack =
    effectiveStageTarget?.kind === "screen"
      ? stageParticipant?.screenTrack
      : stageParticipant?.cameraTrack;

  const totalPages = Math.max(1, Math.ceil(participants.length / GRID_PAGE_SIZE));
  const safePage = Math.min(gridPage, totalPages - 1);
  const pagedParticipants = participants.slice(
    safePage * GRID_PAGE_SIZE,
    safePage * GRID_PAGE_SIZE + GRID_PAGE_SIZE,
  );

  return (
    <div className="dark fixed inset-0 z-50 flex flex-col bg-[#0e1218] text-white select-none overflow-hidden">
      {/* Hidden Remote Audio Elements */}
      {participants
        .filter((p) => !p.isLocal && !locallyMutedAudioIds.has(p.identity))
        .map((p) => (
          <div key={`audio-${p.identity}`}>
            {p.audioTrack && (
              <RemoteAudioElement
                track={p.audioTrack}
                outputDeviceId={selectedAudioOutput}
              />
            )}
            {p.screenAudioTrack && (
              <RemoteAudioElement
                track={p.screenAudioTrack}
                outputDeviceId={selectedAudioOutput}
              />
            )}
          </div>
        ))}

      {/* Top Classroom Header */}
      <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-[#141922]/90 backdrop-blur-md">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base font-semibold truncate">
              {sessionTitle}
            </h1>
            <Badge
              variant="outline"
              className="border-teal-400/30 bg-teal-500/15 text-teal-200 text-[11px]"
            >
              {subjectName}
            </Badge>
            {batchTitle && (
              <Badge
                variant="outline"
                className="hidden sm:inline-flex border-white/15 bg-white/5 text-slate-300 text-[11px]"
              >
                {batchTitle}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-400">
            {connectionState === ConnectionState.Connected
              ? `${participants.length} in LiveKit classroom`
              : "Connecting to classroom..."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {remainingSeconds !== null && (
            <Badge
              variant="outline"
              className="gap-1.5 border-white/15 bg-white/5 text-slate-200 font-mono text-xs px-2.5 py-1"
            >
              <Clock className="w-3.5 h-3.5 text-teal-300" />
              {formatTimerClock(remainingSeconds)}
            </Badge>
          )}

          {role === "TEACHER" && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleMuteAll}
                className="hidden sm:inline-flex border-amber-400/30 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              >
                <VolumeX className="w-3.5 h-3.5 mr-1.5" />
                Mute All
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setConfirmEndForAll(true)}
              >
                End Class
              </Button>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setShowParticipants((v) => !v);
              setShowChat(false);
            }}
            className="text-slate-200 hover:bg-white/10"
          >
            <Users className="w-4 h-4 mr-1" />
            {participants.length}
          </Button>
        </div>
      </header>

      {/* Banners / Toasts */}
      {mediaWarning && (
        <div className="bg-amber-500/15 border-b border-amber-400/25 px-4 py-2 text-xs text-amber-200 text-center">
          {mediaWarning}
        </div>
      )}

      {toastMessage && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-full bg-slate-900/95 border border-white/15 px-4 py-2 text-xs font-medium text-white shadow-xl">
          {toastMessage}
        </div>
      )}

      {/* Main Stage + Optional Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <main className="flex-1 min-w-0 p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
          {stageParticipant &&
          (stageTrack ||
            (effectiveStageTarget?.kind === "camera" &&
              !stageParticipant.isLocal &&
              locallyMutedVideoIds.has(stageParticipant.identity))) ? (
            <div className="flex-1 min-h-0 flex flex-col gap-3">
              <div className="relative flex-1 min-h-0 rounded-2xl bg-[#141922] border border-white/10 overflow-hidden">
                {stageTrack &&
                (effectiveStageTarget?.kind === "screen" ||
                  stageParticipant.isLocal ||
                  !locallyMutedVideoIds.has(stageParticipant.identity)) ? (
                  <TrackVideo
                    track={stageTrack}
                    muted={stageParticipant.isLocal}
                    mirror={
                      stageParticipant.isLocal &&
                      effectiveStageTarget?.kind !== "screen"
                    }
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4">
                    <Avatar className="h-20 w-20 ring-1 ring-white/15">
                      {stageParticipant.avatarUrl ? (
                        <AvatarImage
                          src={stageParticipant.avatarUrl}
                          alt={stageParticipant.name}
                          draggable={false}
                        />
                      ) : null}
                      <AvatarFallback className="bg-teal-900/50 text-teal-200 text-2xl font-semibold">
                        {stageParticipant.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <p className="text-xs text-slate-400 flex items-center gap-1">
                      <VideoOff className="w-3.5 h-3.5" />
                      {!stageParticipant.isLocal &&
                      locallyMutedVideoIds.has(stageParticipant.identity)
                        ? "Video muted by you"
                        : "Camera off"}
                    </p>
                  </div>
                )}
                <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/65 px-3 py-1 text-xs">
                  <span className="font-semibold">
                    {stageParticipant.name}
                    {stageParticipant.isLocal ? " (You)" : ""}
                  </span>
                  {stageParticipant.role === "TEACHER" && (
                    <Badge className="bg-teal-600 text-white text-[10px] px-1.5 py-0">
                      Teacher
                    </Badge>
                  )}
                  {!stageParticipant.isLocal &&
                    locallyMutedAudioIds.has(stageParticipant.identity) && (
                      <Badge className="bg-rose-600 text-white text-[10px] px-1.5 py-0">
                        Muted by you
                      </Badge>
                    )}
                </div>
                <div className="absolute top-3 right-3 flex items-center gap-1.5">
                  {!stageParticipant.isLocal && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handleToggleLocalAudioMute(stageParticipant)
                        }
                        title={
                          locallyMutedAudioIds.has(stageParticipant.identity)
                            ? "Unmute audio for you"
                            : "Mute audio for you"
                        }
                        className={`h-8 px-2.5 text-white ${
                          locallyMutedAudioIds.has(stageParticipant.identity)
                            ? "bg-rose-600/90 hover:bg-rose-600"
                            : "bg-black/60 hover:bg-black/80"
                        }`}
                      >
                        {locallyMutedAudioIds.has(stageParticipant.identity) ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handleToggleLocalVideoMute(stageParticipant)
                        }
                        title={
                          locallyMutedVideoIds.has(stageParticipant.identity)
                            ? "Show video for you"
                            : "Disable video for you"
                        }
                        className={`h-8 px-2.5 text-white ${
                          locallyMutedVideoIds.has(stageParticipant.identity)
                            ? "bg-rose-600/90 hover:bg-rose-600"
                            : "bg-black/60 hover:bg-black/80"
                        }`}
                      >
                        {locallyMutedVideoIds.has(stageParticipant.identity) ? (
                          <VideoOff className="w-3.5 h-3.5" />
                        ) : (
                          <Video className="w-3.5 h-3.5" />
                        )}
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setPinnedTarget(null)}
                    className="h-8 px-2.5 bg-black/60 text-white hover:bg-black/80"
                  >
                    <PinOff className="w-3.5 h-3.5 mr-1" />
                    Exit Focus
                  </Button>
                </div>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1 h-28 shrink-0">
                {participants.map((p) => {
                  const isVideoMutedLocally =
                    !p.isLocal && locallyMutedVideoIds.has(p.identity);
                  return (
                    <div
                      key={p.identity}
                      onClick={() =>
                        setPinnedTarget({ identity: p.identity, kind: "camera" })
                      }
                      className="relative w-40 shrink-0 rounded-xl bg-[#181d26] border border-white/10 overflow-hidden cursor-pointer"
                    >
                      {p.isCameraEnabled &&
                      p.cameraTrack &&
                      !isVideoMutedLocally ? (
                        <TrackVideo
                          track={p.cameraTrack}
                          muted={p.isLocal}
                          mirror={p.isLocal}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <Avatar className="h-10 w-10">
                            {p.avatarUrl ? (
                              <AvatarImage
                                src={p.avatarUrl}
                                draggable={false}
                              />
                            ) : null}
                            <AvatarFallback className="bg-teal-900/60 text-teal-200 text-sm">
                              {p.name.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                        </div>
                      )}
                      <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between text-[11px] bg-black/60 rounded px-1.5 py-0.5">
                        <span className="truncate">{p.name}</span>
                        {!p.isLocal && locallyMutedAudioIds.has(p.identity) ? (
                          <VolumeX className="w-3 h-3 text-rose-400 shrink-0" />
                        ) : !p.isMicEnabled ? (
                          <MicOff className="w-3 h-3 text-rose-400 shrink-0" />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col gap-3">
              <div
                className={`grid flex-1 min-h-0 gap-3 ${
                  pagedParticipants.length <= 1
                    ? "grid-cols-1"
                    : pagedParticipants.length === 2
                      ? "grid-cols-1 md:grid-cols-2"
                      : "grid-cols-1 sm:grid-cols-2"
                }`}
              >
                {pagedParticipants.map((p) => {
                  const isAudioLocallyMuted =
                    !p.isLocal && locallyMutedAudioIds.has(p.identity);
                  const isVideoLocallyMuted =
                    !p.isLocal && locallyMutedVideoIds.has(p.identity);
                  const hasVideo = Boolean(
                    p.isCameraEnabled && p.cameraTrack && !isVideoLocallyMuted,
                  );
                  const isTeacherTile = p.role === "TEACHER";
                  return (
                    <div
                      key={p.identity}
                      className={`group relative overflow-hidden rounded-2xl bg-[#181d26] border transition-colors ${
                        p.isSpeaking && !isAudioLocallyMuted
                          ? "border-teal-400 ring-2 ring-teal-400/40"
                          : isTeacherTile
                            ? "border-teal-500/40"
                            : "border-white/10"
                      }`}
                    >
                      {hasVideo ? (
                        <TrackVideo
                          track={p.cameraTrack}
                          muted={p.isLocal}
                          mirror={p.isLocal}
                          className="w-full h-full object-contain bg-[#11151c]"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4">
                          <Avatar className="h-16 w-16 sm:h-20 sm:w-20 ring-1 ring-white/15">
                            {p.avatarUrl ? (
                              <AvatarImage
                                src={p.avatarUrl}
                                alt={p.name}
                                draggable={false}
                              />
                            ) : null}
                            <AvatarFallback className="bg-teal-900/50 text-teal-200 text-2xl font-semibold">
                              {p.name.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <p className="text-xs text-slate-400 flex items-center gap-1">
                            <VideoOff className="w-3.5 h-3.5" />
                            {isVideoLocallyMuted
                              ? "Video muted by you"
                              : "Camera off"}
                          </p>
                        </div>
                      )}

                      {/* Local Mute, Pin & Teacher Moderation Quick Actions */}
                      <div
                        className={`absolute top-2.5 right-2.5 flex items-center gap-1.5 transition-opacity ${
                          isAudioLocallyMuted || isVideoLocallyMuted
                            ? "opacity-100"
                            : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                        }`}
                      >
                        {!p.isLocal && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleLocalAudioMute(p)}
                              title={
                                isAudioLocallyMuted
                                  ? "Unmute audio for you"
                                  : "Mute audio for you"
                              }
                              aria-label={
                                isAudioLocallyMuted
                                  ? `Unmute ${p.name} audio for you`
                                  : `Mute ${p.name} audio for you`
                              }
                              className={`h-8 w-8 rounded-full flex items-center justify-center border transition-colors ${
                                isAudioLocallyMuted
                                  ? "bg-rose-600/90 border-rose-300/40 text-white"
                                  : "bg-black/60 hover:bg-black/80 border-white/15 text-white"
                              }`}
                            >
                              {isAudioLocallyMuted ? (
                                <VolumeX className="w-3.5 h-3.5" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleLocalVideoMute(p)}
                              title={
                                isVideoLocallyMuted
                                  ? "Show video for you"
                                  : "Disable video for you"
                              }
                              aria-label={
                                isVideoLocallyMuted
                                  ? `Show ${p.name} video for you`
                                  : `Disable ${p.name} video for you`
                              }
                              className={`h-8 w-8 rounded-full flex items-center justify-center border transition-colors ${
                                isVideoLocallyMuted
                                  ? "bg-rose-600/90 border-rose-300/40 text-white"
                                  : "bg-black/60 hover:bg-black/80 border-white/15 text-white"
                              }`}
                            >
                              {isVideoLocallyMuted ? (
                                <VideoOff className="w-3.5 h-3.5" />
                              ) : (
                                <Video className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </>
                        )}
                        {(p.cameraTrack || isVideoLocallyMuted) && (
                          <button
                            type="button"
                            onClick={() =>
                              setPinnedTarget({
                                identity: p.identity,
                                kind: "camera",
                              })
                            }
                            title="Pin video"
                            className="h-8 w-8 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center border border-white/15"
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {p.screenTrack && (
                          <button
                            type="button"
                            onClick={() =>
                              setPinnedTarget({
                                identity: p.identity,
                                kind: "screen",
                              })
                            }
                            title="Focus screen share"
                            className="h-8 w-8 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center border border-white/15"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {role === "TEACHER" && !p.isLocal && (
                          <>
                            {p.isMicEnabled && (
                              <button
                                type="button"
                                disabled={moderatingIdentity === p.identity}
                                onClick={() => handleMuteParticipant(p.identity)}
                                title="Mute student mic for everyone"
                                className="h-8 w-8 rounded-full bg-amber-500/80 hover:bg-amber-500 flex items-center justify-center text-white"
                              >
                                <MicOff className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={moderatingIdentity === p.identity}
                              onClick={() => handleRemoveParticipant(p.identity)}
                              title="Remove student"
                              className="h-8 w-8 rounded-full bg-rose-600/85 hover:bg-rose-600 flex items-center justify-center text-white"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>

                      {/* Name & Role Footer Pill */}
                      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-black/65 backdrop-blur-md px-3 py-1 text-xs border border-white/10 max-w-[85%]">
                          <span className="font-medium truncate">
                            {p.name}
                            {p.isLocal ? " (You)" : ""}
                          </span>
                          {isTeacherTile && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-teal-500/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              <ShieldCheck className="w-2.5 h-2.5" />
                              Teacher
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {isAudioLocallyMuted && (
                            <span
                              title="Audio muted by you"
                              className="flex h-7 items-center gap-1 rounded-full bg-rose-600/90 px-2 text-[10px] font-semibold text-white border border-rose-300/30"
                            >
                              <VolumeX className="w-3 h-3" />
                              Muted
                            </span>
                          )}
                          <span
                            className={`flex h-7 w-7 items-center justify-center rounded-full bg-black/65 border border-white/10 ${
                              p.isMicEnabled ? "text-emerald-300" : "text-rose-400"
                            }`}
                          >
                            {p.isMicEnabled ? (
                              <Mic className="w-3.5 h-3.5" />
                            ) : (
                              <MicOff className="w-3.5 h-3.5" />
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safePage === 0}
                    onClick={() => setGridPage((p) => Math.max(0, p - 1))}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="text-xs text-slate-400">
                    Page {safePage + 1} of {totalPages}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safePage >= totalPages - 1}
                    onClick={() =>
                      setGridPage((p) => Math.min(totalPages - 1, p + 1))
                    }
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Participants & Moderation Drawer */}
        {showParticipants && (
          <aside className="w-80 border-l border-white/10 bg-[#141922] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <h2 className="text-sm font-semibold">
                Participants ({participants.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowParticipants(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {role === "TEACHER" && (
              <div className="p-3 border-b border-white/10 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1 text-xs"
                  onClick={handleMuteAll}
                >
                  <VolumeX className="w-3.5 h-3.5 mr-1.5" />
                  Mute All Students
                </Button>
              </div>
            )}
            <ScrollArea className="flex-1 p-3">
              <div className="space-y-2">
                {participants.map((p) => {
                  const isAudioLocallyMuted =
                    !p.isLocal && locallyMutedAudioIds.has(p.identity);
                  const isVideoLocallyMuted =
                    !p.isLocal && locallyMutedVideoIds.has(p.identity);
                  return (
                    <div
                      key={p.identity}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">
                          {p.name}
                          {p.isLocal ? " (You)" : ""}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {p.role === "TEACHER" ? "Teacher" : "Student"}
                          {(isAudioLocallyMuted || isVideoLocallyMuted) &&
                            ` · ${[
                              isAudioLocallyMuted && "Muted for you",
                              isVideoLocallyMuted && "Video hidden for you",
                            ]
                              .filter(Boolean)
                              .join(", ")}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!p.isMicEnabled && (
                          <span title="Mic muted">
                            <MicOff className="w-3.5 h-3.5 text-rose-400 mr-0.5" />
                          </span>
                        )}
                        {!p.isLocal && (
                          <>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              title={
                                isAudioLocallyMuted
                                  ? "Unmute audio for you"
                                  : "Mute audio for you"
                              }
                              aria-label={
                                isAudioLocallyMuted
                                  ? `Unmute ${p.name} audio for you`
                                  : `Mute ${p.name} audio for you`
                              }
                              className={`h-7 w-7 ${
                                isAudioLocallyMuted
                                  ? "bg-rose-600/90 text-white hover:bg-rose-600"
                                  : "text-slate-300 hover:bg-white/10"
                              }`}
                              onClick={() => handleToggleLocalAudioMute(p)}
                            >
                              {isAudioLocallyMuted ? (
                                <VolumeX className="w-3.5 h-3.5" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              title={
                                isVideoLocallyMuted
                                  ? "Show video for you"
                                  : "Disable video for you"
                              }
                              aria-label={
                                isVideoLocallyMuted
                                  ? `Show ${p.name} video for you`
                                  : `Disable ${p.name} video for you`
                              }
                              className={`h-7 w-7 ${
                                isVideoLocallyMuted
                                  ? "bg-rose-600/90 text-white hover:bg-rose-600"
                                  : "text-slate-300 hover:bg-white/10"
                              }`}
                              onClick={() => handleToggleLocalVideoMute(p)}
                            >
                              {isVideoLocallyMuted ? (
                                <VideoOff className="w-3.5 h-3.5" />
                              ) : (
                                <Video className="w-3.5 h-3.5" />
                              )}
                            </Button>
                          </>
                        )}
                        {role === "TEACHER" && !p.isLocal && (
                          <>
                            {p.isMicEnabled && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                title="Mute student for everyone"
                                className="h-7 w-7 text-amber-300"
                                onClick={() => handleMuteParticipant(p.identity)}
                              >
                                <MicOff className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              title="Remove student"
                              className="h-7 w-7 text-rose-400"
                              onClick={() => handleRemoveParticipant(p.identity)}
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </aside>
        )}

        {/* Chat Drawer */}
        {showChat && (
          <aside className="w-80 border-l border-white/10 bg-[#141922] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <h2 className="text-sm font-semibold">Classroom Chat</h2>
              <button
                type="button"
                onClick={() => setShowChat(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ScrollArea className="flex-1 p-3">
              <div className="space-y-2.5">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    No messages yet. Say hello to the class!
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl bg-white/5 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-teal-300">
                          {m.senderName}
                          {m.senderRole === "TEACHER" ? " · Teacher" : ""}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {new Date(m.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="text-slate-200 break-words">{m.text}</p>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
            <form
              onSubmit={handleSendChat}
              className="p-3 border-t border-white/10 flex gap-2"
            >
              <Input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message..."
                className="bg-white/5 border-white/15 text-xs text-white"
              />
              <Button type="submit" size="icon" className="shrink-0">
                <Send className="w-4 h-4" />
              </Button>
            </form>
          </aside>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <div className="py-3 px-4 flex justify-center border-t border-white/10 bg-[#141922]/90">
        <FloatingControlsBar>
          <Button
            type="button"
            size="icon"
            variant={isAudioEnabled ? "secondary" : "destructive"}
            onClick={toggleAudio}
            title={isAudioEnabled ? "Mute mic" : "Unmute mic"}
            className="rounded-full h-11 w-11"
          >
            {isAudioEnabled ? (
              <Mic className="w-5 h-5" />
            ) : (
              <MicOff className="w-5 h-5" />
            )}
          </Button>
          <Button
            type="button"
            size="icon"
            variant={isVideoEnabled ? "secondary" : "destructive"}
            onClick={toggleVideo}
            title={isVideoEnabled ? "Turn camera off" : "Turn camera on"}
            className="rounded-full h-11 w-11"
          >
            {isVideoEnabled ? (
              <Video className="w-5 h-5" />
            ) : (
              <VideoOff className="w-5 h-5" />
            )}
          </Button>
          <Button
            type="button"
            size="icon"
            variant={isScreenSharing ? "default" : "secondary"}
            onClick={toggleScreenShare}
            title="Share screen"
            className="rounded-full h-11 w-11"
          >
            <MonitorUp className="w-5 h-5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant={showChat ? "default" : "secondary"}
            onClick={() => {
              setShowChat((v) => !v);
              setShowParticipants(false);
            }}
            title="Classroom chat"
            className="relative rounded-full h-11 w-11"
          >
            <MessageSquare className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-[10px] font-bold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            onClick={() => setShowDeviceSettings(true)}
            title="Audio/Video settings"
            className="rounded-full h-11 w-11"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="destructive"
            onClick={handleLeaveCall}
            title="Leave class"
            className="rounded-full h-11 w-11"
          >
            <PhoneOff className="w-5 h-5" />
          </Button>
        </FloatingControlsBar>
      </div>

      {/* Device Settings Modal */}
      {showDeviceSettings && (
        <DeviceSettingsModal
          onClose={() => setShowDeviceSettings(false)}
          selectedAudioInput={selectedAudioInput}
          selectedVideoInput={selectedVideoInput}
          selectedAudioOutput={selectedAudioOutput}
          onDeviceChange={(deviceId, kind) => {
            if (kind === "audioinput") {
              setSelectedAudioInput(deviceId);
              void roomRef.current?.switchActiveDevice("audioinput", deviceId);
            } else if (kind === "videoinput") {
              setSelectedVideoInput(deviceId);
              void roomRef.current?.switchActiveDevice("videoinput", deviceId);
            } else if (kind === "audiooutput") {
              setSelectedAudioOutput(deviceId);
              void roomRef.current?.switchActiveDevice("audiooutput", deviceId);
            }
          }}
        />
      )}

      {/* End Class Confirmation */}
      <AlertDialog open={confirmEndForAll} onOpenChange={setConfirmEndForAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>End Live Class for Everyone?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the session completed and disconnect all students from the LiveKit classroom.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleEndClassForAll}>
              End Class
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Session Ended Overlay */}
      {sessionEndedMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <Card className="max-w-md w-full bg-[#181d26] border-white/15 text-white">
            <CardContent className="p-6 text-center space-y-4">
              <h2 className="text-lg font-bold">Live Class Ended</h2>
              <p className="text-sm text-slate-300">{sessionEndedMessage}</p>
              <Button onClick={onLeave} className="w-full">
                <LogOut className="w-4 h-4 mr-2" />
                Return to Live Classes
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
