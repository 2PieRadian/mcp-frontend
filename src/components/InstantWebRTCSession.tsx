import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  Pin,
  PinOff,
  Search,
  Send,
  SlidersHorizontal,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  WifiOff,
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
import { io, Socket } from "socket.io-client";
import { DeviceSettingsModal } from "./DeviceSettingsModal";
import { FloatingControlsBar } from "./FloatingControlsBar";
import { getInstantMeetingToken } from "../lib/api";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface ParticipantViewModel {
  identity: string;
  name: string;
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

const GRID_PAGE_SIZE = 4;

type StageTarget = {
  identity: string;
  kind: "camera" | "screen";
};

export interface InstantSessionTimer {
  remainingSeconds: number | null;
  totalDurationSeconds: number | null;
  elapsedSeconds: number;
}

interface InstantWebRTCSessionProps {
  roomCode: string;
  meetingTitle: string;
  maxParticipants?: number;
  participantId: string;
  localParticipantName: string;
  localParticipantImage?: string;
  initialVideoEnabled: boolean;
  initialAudioEnabled: boolean;
  initialVideoInput?: string;
  initialAudioInput?: string;
  initialAudioOutput?: string;
  backendUrl: string;
  onLeave: () => void;
  onRoomFull: (message: string) => void;
  onRoomError: (reason: string, message: string) => void;
  onTimerUpdate?: (timer: InstantSessionTimer | null) => void;
}

function parseParticipantMetadata(raw?: string): { avatarUrl?: string | null } {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as { avatarUrl?: string | null };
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
      el.setSinkId(outputDeviceId).catch((err) => {
        console.error("Failed to set audio output device:", err);
      });
    }
  }, [outputDeviceId, track]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function ParticipantTile({
  participant,
  compact = false,
  isPinned = false,
  isAudioLocallyMuted = false,
  isVideoLocallyMuted = false,
  onTogglePin,
  onExpand,
  onToggleLocalAudioMute,
  onToggleLocalVideoMute,
}: {
  participant: ParticipantViewModel;
  compact?: boolean;
  isPinned?: boolean;
  isAudioLocallyMuted?: boolean;
  isVideoLocallyMuted?: boolean;
  onTogglePin?: () => void;
  onExpand?: () => void;
  onToggleLocalAudioMute?: () => void;
  onToggleLocalVideoMute?: () => void;
}) {
  const hasActiveVideo = Boolean(
    participant.isCameraEnabled &&
      participant.cameraTrack &&
      !isVideoLocallyMuted,
  );
  const displayName = participant.isLocal
    ? `${participant.name} (You)`
    : participant.name;
  const btnSizeClass = compact ? "h-6 w-6" : "h-7 w-7";
  const iconSizeClass = compact ? "h-3 w-3" : "h-3.5 w-3.5";

  return (
    <div
      onDoubleClick={onExpand}
      className={`group relative w-full h-full overflow-hidden rounded-2xl bg-[#181d26] border transition-colors ${
        isPinned
          ? "border-sky-400/70 ring-2 ring-sky-400/35"
          : participant.isSpeaking && !isAudioLocallyMuted
            ? "border-[#7eb8aa] ring-2 ring-[#7eb8aa]/50"
            : "border-white/[0.08]"
      }`}
    >
      {hasActiveVideo ? (
        <TrackVideo
          track={participant.cameraTrack}
          muted={participant.isLocal}
          mirror={participant.isLocal}
          className="w-full h-full object-contain bg-[#11151c]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-[#181d26] p-3">
          <Avatar
            className={`${compact ? "h-11 w-11" : "h-16 w-16 sm:h-20 sm:w-20"} ring-1 ring-white/15`}
          >
            {participant.avatarUrl ? (
              <AvatarImage
                src={participant.avatarUrl}
                alt={participant.name}
                draggable={false}
              />
            ) : null}
            <AvatarFallback
              className={`bg-[#44666C]/35 ${compact ? "text-base" : "text-xl sm:text-2xl"} font-semibold text-[#9ad0c2]`}
            >
              {participant.name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          {!compact && (
            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <VideoOff className="h-3.5 w-3.5" />
              {isVideoLocallyMuted ? "Video muted by you" : "Camera off"}
            </p>
          )}
        </div>
      )}

      {/* Quick Actions (Local Mute Audio/Video, Pin, Expand) */}
      {(onTogglePin ||
        onExpand ||
        onToggleLocalAudioMute ||
        onToggleLocalVideoMute) && (
        <div
          className={`absolute top-2 right-2 z-20 flex items-center gap-1 transition-opacity duration-150 ${
            isPinned || isAudioLocallyMuted || isVideoLocallyMuted
              ? "opacity-100"
              : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100"
          }`}
        >
          {!participant.isLocal && onToggleLocalAudioMute && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleLocalAudioMute();
              }}
              title={
                isAudioLocallyMuted
                  ? "Unmute audio for you"
                  : "Mute audio for you"
              }
              aria-label={
                isAudioLocallyMuted
                  ? `Unmute ${participant.name} audio for you`
                  : `Mute ${participant.name} audio for you`
              }
              className={`flex ${btnSizeClass} items-center justify-center rounded-full backdrop-blur-md border transition-colors ${
                isAudioLocallyMuted
                  ? "bg-[#d93025]/90 border-red-300/40 text-white"
                  : "bg-black/55 border-white/15 text-white/90 hover:bg-black/80 hover:text-white"
              }`}
            >
              {isAudioLocallyMuted ? (
                <VolumeX className={iconSizeClass} />
              ) : (
                <Volume2 className={iconSizeClass} />
              )}
            </button>
          )}
          {!participant.isLocal && onToggleLocalVideoMute && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleLocalVideoMute();
              }}
              title={
                isVideoLocallyMuted
                  ? "Show video for you"
                  : "Disable video for you"
              }
              aria-label={
                isVideoLocallyMuted
                  ? `Show ${participant.name} video for you`
                  : `Disable ${participant.name} video for you`
              }
              className={`flex ${btnSizeClass} items-center justify-center rounded-full backdrop-blur-md border transition-colors ${
                isVideoLocallyMuted
                  ? "bg-[#d93025]/90 border-red-300/40 text-white"
                  : "bg-black/55 border-white/15 text-white/90 hover:bg-black/80 hover:text-white"
              }`}
            >
              {isVideoLocallyMuted ? (
                <VideoOff className={iconSizeClass} />
              ) : (
                <Video className={iconSizeClass} />
              )}
            </button>
          )}
          {onTogglePin && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin();
              }}
              title={isPinned ? "Unpin" : "Pin video"}
              aria-label={isPinned ? "Unpin video" : "Pin video"}
              className={`flex ${btnSizeClass} items-center justify-center rounded-full backdrop-blur-md border transition-colors ${
                isPinned
                  ? "bg-sky-500/90 border-sky-300/40 text-white"
                  : "bg-black/55 border-white/15 text-white/90 hover:bg-black/80 hover:text-white"
              }`}
            >
              {isPinned ? (
                <PinOff className={iconSizeClass} />
              ) : (
                <Pin className={iconSizeClass} />
              )}
            </button>
          )}
          {onExpand && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onExpand();
              }}
              title="Expand video"
              aria-label="Expand video"
              className={`flex ${btnSizeClass} items-center justify-center rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white/90 hover:bg-black/80 hover:text-white transition-colors`}
            >
              <Maximize2 className={iconSizeClass} />
            </button>
          )}
        </div>
      )}

      {/* Pinned Pill */}
      {isPinned && (
        <span className="pointer-events-none absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-sky-500/85 backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold text-white shadow">
          <Pin className="h-2.5 w-2.5" />
          Pinned
        </span>
      )}

      {/* Name badge */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
        <span className="truncate rounded-full bg-black/55 backdrop-blur-md px-2.5 py-1 text-[11px] sm:text-xs font-medium text-white">
          {displayName}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {isAudioLocallyMuted && (
            <span
              title="Audio muted by you"
              className="flex h-6 items-center gap-1 rounded-full bg-[#d93025]/90 px-2 text-[10px] font-semibold text-white shadow"
            >
              <VolumeX className="h-3 w-3" />
              {!compact && <span>Muted</span>}
            </span>
          )}
          {!participant.isMicEnabled && !isAudioLocallyMuted && (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#d93025]/90 text-white shadow">
              <MicOff className="h-3 w-3" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function InstantWebRTCSession({
  roomCode,
  meetingTitle,
  maxParticipants = 10,
  participantId,
  localParticipantName,
  localParticipantImage,
  initialVideoEnabled,
  initialAudioEnabled,
  initialVideoInput = "default",
  initialAudioInput = "default",
  initialAudioOutput = "default",
  backendUrl,
  onLeave,
  onRoomFull,
  onRoomError,
  onTimerUpdate,
}: InstantWebRTCSessionProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const roomRef = useRef<Room | null>(null);
  const isLeavingRef = useRef(false);

  const [connectionState, setConnectionState] = useState<ConnectionState>(
    ConnectionState.Connecting,
  );
  const [remoteParticipants, setRemoteParticipants] = useState<
    ParticipantViewModel[]
  >([]);
  const [localCameraTrack, setLocalCameraTrack] = useState<Track | undefined>(
    undefined,
  );
  const [localScreenTrack, setLocalScreenTrack] = useState<Track | undefined>(
    undefined,
  );
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);

  const [isVideoEnabled, setIsVideoEnabled] = useState(initialVideoEnabled);
  const [isAudioEnabled, setIsAudioEnabled] = useState(initialAudioEnabled);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [canScreenShare] = useState(isScreenShareSupported);
  const [isTogglingScreenShare, setIsTogglingScreenShare] = useState(false);
  const isTogglingScreenShareRef = useRef(false);

  const [showSettings, setShowSettings] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<{
    message: string;
    type: "join" | "leave" | "info";
  } | null>(null);

  const {
    locallyMutedAudioIds,
    locallyMutedVideoIds,
    toggleLocalAudioMute,
    toggleLocalVideoMute,
    enforceLocalMutesOnPublication,
    resetLocalMutes,
  } = useLocalParticipantMutes();

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [totalDurationSeconds, setTotalDurationSeconds] = useState<
    number | null
  >(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isMeetingEnded, setIsMeetingEnded] = useState(false);
  const [meetingEndedMessage, setMeetingEndedMessage] = useState("");

  const [showMobileChat, setShowMobileChat] = useState(false);
  const showMobileChatRef = useRef(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatNotification, setChatNotification] = useState<{
    senderName: string;
    text: string;
  } | null>(null);
  const [messages, setMessages] = useState<
    { senderId: string; senderName: string; text: string; timestamp: number }[]
  >([]);
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [selectedVideoInput, setSelectedVideoInput] = useState<string>(
    initialVideoInput || "default",
  );
  const [selectedAudioInput, setSelectedAudioInput] = useState<string>(
    initialAudioInput || "default",
  );
  const [selectedAudioOutput, setSelectedAudioOutput] = useState<string>(
    initialAudioOutput || "default",
  );

  const [pipPos, setPipPos] = useState({ x: 16, y: 16 });
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const [pinnedTarget, setPinnedTarget] = useState<StageTarget | null>(null);
  const [expandedTarget, setExpandedTarget] = useState<StageTarget | null>(null);
  const [gridPage, setGridPage] = useState(0);
  const [participantSearch, setParticipantSearch] = useState("");
  const [sidebarTab, setSidebarTab] = useState<"chat" | "participants">("chat");

  const formatTimer = (totalSecs: number) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const syncParticipantsFromRoom = useCallback((room: Room) => {
    const local = room.localParticipant;
    const localCamPub = local.getTrackPublication(Track.Source.Camera);
    const localScreenPub = local.getTrackPublication(Track.Source.ScreenShare);

    setLocalCameraTrack(localCamPub?.track);
    setLocalScreenTrack(localScreenPub?.track);
    setIsVideoEnabled(local.isCameraEnabled);
    setIsAudioEnabled(local.isMicrophoneEnabled);
    setIsScreenSharing(local.isScreenShareEnabled);
    setIsLocalSpeaking(local.isSpeaking);

    const remotes: ParticipantViewModel[] = Array.from(
      room.remoteParticipants.values(),
    ).map((rp: RemoteParticipant) => {
      const meta = parseParticipantMetadata(rp.metadata);
      const camPub = rp.getTrackPublication(Track.Source.Camera);
      const micPub = rp.getTrackPublication(Track.Source.Microphone);
      const screenPub = rp.getTrackPublication(Track.Source.ScreenShare);
      const screenAudioPub = rp.getTrackPublication(
        Track.Source.ScreenShareAudio,
      );

      return {
        identity: rp.identity,
        name: rp.name || "Guest",
        avatarUrl: meta.avatarUrl || null,
        isLocal: false,
        isCameraEnabled:
          rp.isCameraEnabled && Boolean(camPub?.track) && !camPub?.isMuted,
        isMicEnabled: rp.isMicrophoneEnabled && !micPub?.isMuted,
        isSpeaking: rp.isSpeaking,
        cameraTrack: camPub?.track,
        screenTrack: screenPub?.track,
        audioTrack: micPub?.track,
        screenAudioTrack: screenAudioPub?.track,
      };
    });

    setRemoteParticipants(remotes);
  }, []);

  useEffect(() => {
    if (toastMessage) {
      const t = setTimeout(() => setToastMessage(null), 3200);
      return () => clearTimeout(t);
    }
  }, [toastMessage]);

  useEffect(() => {
    if (mediaWarning) {
      const t = setTimeout(() => setMediaWarning(null), 5000);
      return () => clearTimeout(t);
    }
  }, [mediaWarning]);

  useEffect(() => {
    if (showMobileChat) {
      setUnreadCount(0);
      setChatNotification(null);
    }
    showMobileChatRef.current = showMobileChat;
  }, [showMobileChat]);

  useEffect(() => {
    if (chatNotification) {
      const t = setTimeout(() => setChatNotification(null), 5000);
      return () => clearTimeout(t);
    }
  }, [chatNotification]);

  useEffect(() => {
    if (messages.length > 0) {
      if (window.innerWidth >= 1024 || showMobileChatRef.current) {
        chatEndRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }
    }
  }, [messages, showMobileChat]);

  useEffect(() => {
    if (isMeetingEnded) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isMeetingEnded]);

  useEffect(() => {
    onTimerUpdate?.({
      remainingSeconds,
      totalDurationSeconds,
      elapsedSeconds,
    });
  }, [onTimerUpdate, remainingSeconds, totalDurationSeconds, elapsedSeconds]);

  useEffect(() => {
    return () => {
      onTimerUpdate?.(null);
    };
  }, [onTimerUpdate]);

  useEffect(() => {
    let active = true;
    isLeavingRef.current = false;
    let currentSocket: Socket | null = null;
    let livekitRoom: Room | null = null;

    async function init() {
      // 1. Fetch LiveKit join token & URL from backend
      let tokenRes: { token: string; url: string };
      try {
        tokenRes = await getInstantMeetingToken(
          roomCode,
          {
            participantId,
            name: localParticipantName,
            avatarUrl: localParticipantImage || null,
          },
          backendUrl,
        );
      } catch (err: unknown) {
        if (!active) return;
        const typed = err as Error & { status?: number; reason?: string };
        if (typed.status === 409 || typed.reason === "ROOM_FULL") {
          onRoomFull(typed.message);
        } else {
          onRoomError(
            typed.reason || "ERROR",
            typed.message || "Unable to join this video session.",
          );
        }
        return;
      }

      if (!active) return;

      // 2. Connect Socket.IO for timer sync, admin end signals, and room chat
      currentSocket = io(backendUrl, { transports: ["websocket"] });
      setSocket(currentSocket);

      currentSocket.on(
        "instant-room-state",
        (data: {
          remainingSeconds?: number | null;
          totalDurationSeconds?: number | null;
        }) => {
          if (typeof data?.remainingSeconds === "number") {
            setRemainingSeconds(data.remainingSeconds);
          }
          if (typeof data?.totalDurationSeconds === "number") {
            setTotalDurationSeconds(data.totalDurationSeconds);
          }
        },
      );

      currentSocket.on(
        "instant-timer-sync",
        (data: { remainingSeconds: number; totalDurationSeconds?: number }) => {
          setRemainingSeconds(data.remainingSeconds);
          if (typeof data.totalDurationSeconds === "number") {
            setTotalDurationSeconds(data.totalDurationSeconds);
          }
        },
      );

      currentSocket.on(
        "instant-chat-message",
        (data: {
          senderId: string;
          senderName: string;
          text: string;
          timestamp: number;
        }) => {
          setMessages((prev) => [...prev, data]);
          if (
            window.innerWidth < 1024 &&
            !showMobileChatRef.current &&
            data.senderId !== participantId
          ) {
            setUnreadCount((prev) => prev + 1);
            setChatNotification({
              senderName: data.senderName,
              text: data.text,
            });
          }
        },
      );

      currentSocket.on(
        "instant-meeting-ended",
        (data: { message?: string }) => {
          setIsMeetingEnded(true);
          setMeetingEndedMessage(
            data?.message || "This video session has ended.",
          );
          if (livekitRoom) {
            void livekitRoom.disconnect();
          }
        },
      );

      currentSocket.on("instant-room-full", (data: { message?: string }) => {
        if (livekitRoom) {
          void livekitRoom.disconnect();
        }
        onRoomFull(
          data?.message ||
            `This video session already has ${maxParticipants} participants connected.`,
        );
      });

      currentSocket.on(
        "instant-room-error",
        (data: { reason?: string; message?: string }) => {
          if (livekitRoom) {
            void livekitRoom.disconnect();
          }
          onRoomError(
            data?.reason || "ERROR",
            data?.message || "Unable to join this meeting.",
          );
        },
      );

      currentSocket.emit("join-instant-room", {
        roomCode,
        participantId,
        name: localParticipantName,
        avatarUrl: localParticipantImage || null,
        cameraOn: initialVideoEnabled,
        micOn: initialAudioEnabled,
      });

      // 3. Connect to LiveKit SFU Room
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          deviceId:
            selectedVideoInput !== "default" ? selectedVideoInput : undefined,
          resolution: { width: 1280, height: 720, frameRate: 30 },
        },
        audioCaptureDefaults: {
          deviceId:
            selectedAudioInput !== "default" ? selectedAudioInput : undefined,
        },
      });
      livekitRoom = room;
      roomRef.current = room;

      const handleSync = () => {
        if (!active) return;
        syncParticipantsFromRoom(room);
      };

      room
        .on(RoomEvent.ConnectionStateChanged, (state) => {
          if (!active) return;
          setConnectionState(state);
        })
        .on(RoomEvent.ParticipantConnected, (participant) => {
          if (!active) return;
          setToastMessage({
            message: `${participant.name || "Guest"} joined the session`,
            type: "join",
          });
          syncParticipantsFromRoom(room);
        })
        .on(RoomEvent.ParticipantDisconnected, (participant) => {
          if (!active) return;
          setToastMessage({
            message: `${participant.name || "Guest"} left the call`,
            type: "leave",
          });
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
        .on(RoomEvent.TrackMuted, handleSync)
        .on(RoomEvent.TrackUnmuted, handleSync)
        .on(RoomEvent.LocalTrackPublished, handleSync)
        .on(RoomEvent.LocalTrackUnpublished, handleSync)
        .on(RoomEvent.LocalTrackSubscribed, handleSync)
        .on(RoomEvent.ParticipantMetadataChanged, handleSync)
        .on(RoomEvent.ParticipantNameChanged, handleSync)
        .on(RoomEvent.ActiveSpeakersChanged, handleSync)
        .on(RoomEvent.Disconnected, (reason) => {
          if (!active || isLeavingRef.current) return;
          if (
            reason === DisconnectReason.ROOM_DELETED ||
            reason === DisconnectReason.PARTICIPANT_REMOVED
          ) {
            setIsMeetingEnded(true);
            setMeetingEndedMessage("This video session has been ended.");
          }
        });

      try {
        await room.connect(tokenRes.url, tokenRes.token);
      } catch (err) {
        if (!active) return;
        console.error("Failed to connect to LiveKit SFU:", err);
        onRoomError(
          "SFU_CONNECTION_FAILED",
          err instanceof Error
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

      // 4. Enable camera & mic per lobby choices with graceful fallbacks
      let cameraFailed = false;
      let micFailed = false;

      if (initialVideoEnabled) {
        try {
          await room.localParticipant.setCameraEnabled(true);
        } catch {
          cameraFailed = true;
          setIsVideoEnabled(false);
        }
      }

      if (initialAudioEnabled) {
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch {
          micFailed = true;
          setIsAudioEnabled(false);
        }
      }

      if (cameraFailed && micFailed) {
        setMediaWarning(
          "Camera and microphone access unavailable. You can still view and chat.",
        );
      } else if (cameraFailed) {
        setMediaWarning("Camera unavailable. Joined with microphone only.");
      } else if (micFailed) {
        setMediaWarning("Microphone unavailable. Joined without audio input.");
      }

      if (selectedAudioOutput && selectedAudioOutput !== "default") {
        await room
          .switchActiveDevice("audiooutput", selectedAudioOutput)
          .catch(() => {});
      }

      syncParticipantsFromRoom(room);
    }

    void init();

    return () => {
      active = false;
      isLeavingRef.current = true;
      if (livekitRoom) {
        void livekitRoom.disconnect();
      }
      roomRef.current = null;
      currentSocket?.emit("leave-instant-room");
      currentSocket?.disconnect();
      resetLocalMutes();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, participantId, backendUrl]);

  const handleDeviceChange = async (
    deviceId: string,
    kind: "audioinput" | "videoinput" | "audiooutput",
  ) => {
    if (kind === "videoinput") setSelectedVideoInput(deviceId);
    if (kind === "audioinput") setSelectedAudioInput(deviceId);
    if (kind === "audiooutput") setSelectedAudioOutput(deviceId);

    const room = roomRef.current;
    if (!room) return;

    try {
      await room.switchActiveDevice(kind, deviceId);
      syncParticipantsFromRoom(room);
    } catch (err) {
      console.error("Error switching device:", err);
    }
  };

  const handleToggleLocalAudioMute = (p: ParticipantViewModel) => {
    if (p.isLocal) return;
    const nowMuted = toggleLocalAudioMute(p.identity, roomRef.current);
    if (roomRef.current) syncParticipantsFromRoom(roomRef.current);
    setToastMessage({
      message: nowMuted
        ? `Muted ${p.name}'s audio for you`
        : `Unmuted ${p.name}'s audio for you`,
      type: "info",
    });
  };

  const handleToggleLocalVideoMute = (p: ParticipantViewModel) => {
    if (p.isLocal) return;
    const nowDisabled = toggleLocalVideoMute(p.identity, roomRef.current);
    if (roomRef.current) syncParticipantsFromRoom(roomRef.current);
    setToastMessage({
      message: nowDisabled
        ? `Disabled ${p.name}'s video for you`
        : `Enabled ${p.name}'s video for you`,
      type: "info",
    });
  };

  const toggleVideo = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isVideoEnabled;
    try {
      await room.localParticipant.setCameraEnabled(next);
      syncParticipantsFromRoom(room);
    } catch (err) {
      console.error("Failed to toggle camera:", err);
      setMediaWarning("Unable to access camera.");
    }
  };

  const toggleAudio = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isAudioEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      syncParticipantsFromRoom(room);
    } catch (err) {
      console.error("Failed to toggle microphone:", err);
      setMediaWarning("Unable to access microphone.");
    }
  };

  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room || isTogglingScreenShareRef.current) return;

    const next = !isScreenSharing;
    if (next && room.state !== ConnectionState.Connected) {
      setMediaWarning(
        "Still connecting to the video room. Try sharing your screen once connected.",
      );
      return;
    }

    if (next && !navigator.mediaDevices?.getDisplayMedia) {
      setMediaWarning("Screen sharing is not supported in this browser.");
      return;
    }

    isTogglingScreenShareRef.current = true;
    setIsTogglingScreenShare(true);
    setMediaWarning(null);

    try {
      if (!next) {
        await room.localParticipant.setScreenShareEnabled(false);
      } else {
        try {
          await room.localParticipant.setScreenShareEnabled(true, {
            audio: true,
          });
        } catch (err) {
          const errName = err instanceof Error ? err.name : "";
          // Retry video-only if screen audio capture fails or is unsupported;
          // don't reopen the browser picker if the user explicitly cancelled/denied.
          if (errName === "AbortError" || errName === "NotAllowedError") {
            throw err;
          }
          await room.localParticipant.setScreenShareEnabled(true, {
            audio: false,
          });
        }
      }
      syncParticipantsFromRoom(room);
    } catch (err) {
      console.error("Error toggling screen share:", err);
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError") {
        setMediaWarning(
          "Screen sharing permission was denied or blocked by your browser/system.",
        );
      } else if (errName !== "AbortError") {
        setMediaWarning(
          err instanceof Error && err.message
            ? `Screen sharing failed: ${err.message}`
            : "Unable to start screen sharing.",
        );
      }
      syncParticipantsFromRoom(room);
    } finally {
      isTogglingScreenShareRef.current = false;
      setIsTogglingScreenShare(false);
    }
  };

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !socket) return;
    const msg = {
      roomCode,
      senderId: participantId,
      senderName: localParticipantName,
      text: chatInput.trim(),
      timestamp: Date.now(),
    };
    socket.emit("instant-chat-message", msg);
    setMessages((prev) => [...prev, msg]);
    setChatInput("");
  };

  const copyMeetingLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "BUTTON" || target.closest("button")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const isBottomRight =
      e.clientX > rect.right - 20 && e.clientY > rect.bottom - 20;
    if (isBottomRight) return;
    isDragging.current = true;
    dragStart.current = { x: e.clientX - pipPos.x, y: e.clientY - pipPos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging.current) return;
    setPipPos({
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    isDragging.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const localParticipantView: ParticipantViewModel = {
    identity: participantId,
    name: localParticipantName,
    avatarUrl: localParticipantImage || null,
    isLocal: true,
    isCameraEnabled: isVideoEnabled && Boolean(localCameraTrack),
    isMicEnabled: isAudioEnabled,
    isSpeaking: isLocalSpeaking,
    cameraTrack: localCameraTrack,
    screenTrack: localScreenTrack,
  };

  const allParticipants = [localParticipantView, ...remoteParticipants];
  const totalCount = allParticipants.length;

  // Check if anyone is sharing their screen (prefer remote screen share, fallback to local)
  const activeScreenSharer =
    remoteParticipants.find((p) => Boolean(p.screenTrack)) ||
    (localScreenTrack ? localParticipantView : undefined);

  const isTargetValid = useCallback(
    (target: StageTarget | null): boolean => {
      if (!target) return false;
      const p = allParticipants.find(
        (item) => item.identity === target.identity,
      );
      if (!p) return false;
      if (target.kind === "screen") return Boolean(p.screenTrack);
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [remoteParticipants, localScreenTrack, participantId],
  );

  useEffect(() => {
    if (pinnedTarget && !isTargetValid(pinnedTarget)) {
      setPinnedTarget(null);
    }
    if (expandedTarget && !isTargetValid(expandedTarget)) {
      setExpandedTarget(null);
    }
  }, [pinnedTarget, expandedTarget, isTargetValid]);

  useEffect(() => {
    if (!expandedTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpandedTarget(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expandedTarget]);

  const togglePinTarget = (target: StageTarget) => {
    setPinnedTarget((prev) =>
      prev?.identity === target.identity && prev.kind === target.kind
        ? null
        : target,
    );
  };

  const isTargetPinned = (identity: string, kind: "camera" | "screen") =>
    pinnedTarget?.identity === identity && pinnedTarget.kind === kind;

  const spotlightTarget: StageTarget | null =
    pinnedTarget && isTargetValid(pinnedTarget)
      ? pinnedTarget
      : activeScreenSharer?.screenTrack
        ? { identity: activeScreenSharer.identity, kind: "screen" }
        : null;

  const spotlightParticipant = spotlightTarget
    ? allParticipants.find((p) => p.identity === spotlightTarget.identity)
    : undefined;

  const activeScreenSharers = allParticipants.filter((p) =>
    Boolean(p.screenTrack),
  );

  const expandedParticipant = expandedTarget
    ? allParticipants.find((p) => p.identity === expandedTarget.identity)
    : undefined;

  const totalGridPages = Math.max(
    1,
    Math.ceil(allParticipants.length / GRID_PAGE_SIZE),
  );
  const safeGridPage = Math.min(gridPage, totalGridPages - 1);
  const visibleGridParticipants = allParticipants.slice(
    safeGridPage * GRID_PAGE_SIZE,
    (safeGridPage + 1) * GRID_PAGE_SIZE,
  );

  const normalizedSearch = participantSearch.trim().toLowerCase();
  const filteredParticipants = normalizedSearch
    ? allParticipants.filter((p) => {
        const searchable = p.isLocal ? `${p.name} you` : p.name;
        return searchable.toLowerCase().includes(normalizedSearch);
      })
    : allParticipants;

  const viewParticipantFromList = (p: ParticipantViewModel) => {
    const idx = allParticipants.findIndex(
      (item) => item.identity === p.identity,
    );
    if (idx >= 0) {
      setGridPage(Math.floor(idx / GRID_PAGE_SIZE));
    }
    setPinnedTarget({
      identity: p.identity,
      kind: p.screenTrack ? "screen" : "camera",
    });
    setShowMobileChat(false);
  };

  const gridColsClass =
    visibleGridParticipants.length <= 1
      ? "grid-cols-1"
      : "grid-cols-1 sm:grid-cols-2";

  return (
    <div className="relative flex flex-1 flex-col lg:flex-row overflow-hidden bg-[#14181f] select-none">
      {/* Hidden audio playback for all subscribed remote audio & screen audio tracks */}
      {remoteParticipants
        .filter((p) => !locallyMutedAudioIds.has(p.identity))
        .map((p) => (
          <span key={`audio-wrap-${p.identity}`}>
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
          </span>
        ))}

      {/* Toast Notification */}
      {toastMessage && (
        <Badge
          className={`absolute ${onTimerUpdate ? "top-4" : "top-14"} left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full text-sm font-medium text-white shadow-lg border-0 ${
            toastMessage.type === "join"
              ? "bg-[#44666C]"
              : toastMessage.type === "info"
                ? "bg-[#121a24]/95 border border-white/15"
                : "bg-red-500"
          }`}
        >
          {toastMessage.message}
        </Badge>
      )}

      {/* Connection status indicator */}
      {connectionState !== ConnectionState.Connected && !isMeetingEnded && (
        <Badge className="absolute top-4 left-4 z-40 gap-1.5 rounded-full border border-amber-500/40 bg-amber-950/85 px-3 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-md">
          <WifiOff className="h-3.5 w-3.5 animate-pulse" />
          <span>
            {connectionState === ConnectionState.Reconnecting
              ? "Reconnecting…"
              : "Connecting to video room…"}
          </span>
        </Badge>
      )}

      {/* Timer Pill (shown here only if parent header does not render it) */}
      {!onTimerUpdate && (
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              className={`absolute top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold backdrop-blur-md border shadow-lg ${
                remainingSeconds !== null && remainingSeconds <= 60
                  ? "bg-red-500/30 text-red-200 border-red-500/50"
                  : remainingSeconds !== null && remainingSeconds <= 300
                    ? "bg-amber-500/30 text-amber-200 border-amber-500/50"
                    : "bg-[#121a24]/90 text-stone-200 border-white/15"
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#7eb8aa]" />
              <span className="font-mono text-sm tracking-wide">
                {remainingSeconds !== null
                  ? formatTimer(remainingSeconds)
                  : formatTimer(elapsedSeconds)}
              </span>
              {remainingSeconds !== null &&
                remainingSeconds <= 300 &&
                remainingSeconds > 0 && (
                  <span className="text-[10px] uppercase font-bold text-amber-400 ml-1">
                    Ending soon
                  </span>
                )}
            </div>
          </TooltipTrigger>
          <TooltipContent className="dark z-[300]">
            {remainingSeconds !== null && totalDurationSeconds
              ? `Session time remaining (${Math.round(totalDurationSeconds / 60)}m limit)`
              : "Session duration"}
          </TooltipContent>
        </Tooltip>
      )}

      {/* Media Warning */}
      {mediaWarning && (
        <Badge className="absolute top-16 left-4 z-40 max-w-sm rounded-xl border border-amber-500/30 bg-amber-950/80 px-3.5 py-2 text-xs font-normal text-amber-200 backdrop-blur-md whitespace-normal">
          {mediaWarning}
        </Badge>
      )}

      {/* Screen Sharing Indicator */}
      {isScreenSharing && (
        <Badge
          className={`absolute ${onTimerUpdate ? "top-4" : "top-16"} left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full text-sm font-medium text-white shadow-lg bg-blue-500/90 backdrop-blur-sm border border-blue-400/30 gap-2`}
        >
          <MonitorUp className="w-4 h-4" />
          You are sharing your screen
        </Badge>
      )}

      {/* Mobile Chat Notification */}
      {chatNotification && (
        <Card
          className="absolute bottom-24 left-4 right-4 lg:hidden z-40 bg-[#121a24] border-[#44666C] rounded-xl shadow-2xl cursor-pointer py-0"
          onClick={() => {
            setSidebarTab("chat");
            setShowMobileChat(true);
          }}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div className="pr-4">
              <div className="flex items-center gap-2 mb-1">
                <p className="text-xs text-[#7eb8aa] font-medium">
                  New message from {chatNotification.senderName}
                </p>
                {unreadCount > 1 && (
                  <Badge className="bg-[#44666C] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                    {unreadCount} new
                  </Badge>
                )}
              </div>
              <p className="text-sm text-stone-200 line-clamp-1">
                {chatNotification.text}
              </p>
            </div>
            <div className="relative h-8 w-8 rounded-full bg-[#44666C]/20 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4 text-[#7eb8aa]" />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Video Stage (70% desktop) */}
      <div className="relative flex flex-col flex-1 lg:w-[70%] h-full shrink-0 p-2 sm:p-3 lg:p-4">
        <div className="relative flex-1 min-h-0 w-full h-full overflow-hidden">
            {spotlightTarget && spotlightParticipant ? (
              /* Spotlight Layout (pinned participant/screen OR active screen share) */
              <div className="flex flex-col h-full w-full p-2 sm:p-3 gap-2.5 pb-20">
                <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden bg-[#11151c] border border-white/10">
                  {spotlightTarget.kind === "screen" &&
                  spotlightParticipant.screenTrack ? (
                    <>
                      <TrackVideo
                        track={spotlightParticipant.screenTrack}
                        muted
                        className="w-full h-full object-contain bg-[#11151c]"
                      />
                      <Badge className="absolute top-3 left-3 gap-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/10 text-xs font-medium text-white px-3 py-1">
                        <MonitorUp className="h-3.5 w-3.5 text-[#7eb8aa]" />
                        {spotlightParticipant.isLocal
                          ? "Your screen"
                          : `${spotlightParticipant.name}'s screen`}
                        {isTargetPinned(
                          spotlightParticipant.identity,
                          "screen",
                        ) && (
                          <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-sky-500/80 px-1.5 py-0.5 text-[10px]">
                            <Pin className="h-2.5 w-2.5" />
                            Pinned
                          </span>
                        )}
                      </Badge>
                      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            togglePinTarget({
                              identity: spotlightParticipant.identity,
                              kind: "screen",
                            })
                          }
                          title={
                            isTargetPinned(
                              spotlightParticipant.identity,
                              "screen",
                            )
                              ? "Unpin screen share"
                              : "Pin screen share"
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full backdrop-blur-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            isTargetPinned(
                              spotlightParticipant.identity,
                              "screen",
                            )
                              ? "bg-sky-500/90 border-sky-300/40 text-white"
                              : "bg-black/60 border-white/15 text-white/90 hover:bg-black/80"
                          }`}
                        >
                          {isTargetPinned(
                            spotlightParticipant.identity,
                            "screen",
                          ) ? (
                            <>
                              <PinOff className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Unpin</span>
                            </>
                          ) : (
                            <>
                              <Pin className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Pin</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTarget({
                              identity: spotlightParticipant.identity,
                              kind: "screen",
                            })
                          }
                          title="Expand screen share"
                          className="inline-flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 px-2.5 py-1 text-xs font-medium text-white/90 hover:bg-black/80 transition-colors"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Expand</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <ParticipantTile
                      participant={spotlightParticipant}
                      isPinned={isTargetPinned(
                        spotlightParticipant.identity,
                        "camera",
                      )}
                      isAudioLocallyMuted={
                        !spotlightParticipant.isLocal &&
                        locallyMutedAudioIds.has(spotlightParticipant.identity)
                      }
                      isVideoLocallyMuted={
                        !spotlightParticipant.isLocal &&
                        locallyMutedVideoIds.has(spotlightParticipant.identity)
                      }
                      onTogglePin={() =>
                        togglePinTarget({
                          identity: spotlightParticipant.identity,
                          kind: "camera",
                        })
                      }
                      onExpand={() =>
                        setExpandedTarget({
                          identity: spotlightParticipant.identity,
                          kind: "camera",
                        })
                      }
                      onToggleLocalAudioMute={
                        spotlightParticipant.isLocal
                          ? undefined
                          : () => handleToggleLocalAudioMute(spotlightParticipant)
                      }
                      onToggleLocalVideoMute={
                        spotlightParticipant.isLocal
                          ? undefined
                          : () => handleToggleLocalVideoMute(spotlightParticipant)
                      }
                    />
                  )}
                </div>

                {/* Filmstrip (participants + any other active screen shares) */}
                <div className="flex gap-2.5 h-24 sm:h-28 shrink-0 overflow-x-auto pb-1">
                  {activeScreenSharers.map((sharer) => {
                    if (
                      spotlightTarget.kind === "screen" &&
                      spotlightTarget.identity === sharer.identity
                    ) {
                      return null;
                    }
                    const screenPinned = isTargetPinned(
                      sharer.identity,
                      "screen",
                    );
                    return (
                      <div
                        key={`screen-strip-${sharer.identity}`}
                        onClick={() =>
                          togglePinTarget({
                            identity: sharer.identity,
                            kind: "screen",
                          })
                        }
                        className={`group relative w-36 sm:w-44 shrink-0 h-full cursor-pointer overflow-hidden rounded-2xl bg-[#11151c] border transition-colors ${
                          screenPinned
                            ? "border-sky-400/70 ring-2 ring-sky-400/35"
                            : "border-white/15 hover:border-[#7eb8aa]/60"
                        }`}
                      >
                        <TrackVideo
                          track={sharer.screenTrack}
                          muted
                          className="w-full h-full object-contain"
                        />
                        <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedTarget({
                                identity: sharer.identity,
                                kind: "screen",
                              });
                            }}
                            title="Expand screen share"
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 border border-white/15 text-white hover:bg-black/80"
                          >
                            <Maximize2 className="h-3 w-3" />
                          </button>
                        </div>
                        <span className="pointer-events-none absolute bottom-1.5 left-2 right-2 truncate rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white">
                          {sharer.isLocal
                            ? "Your screen"
                            : `${sharer.name}'s screen`}
                        </span>
                      </div>
                    );
                  })}

                  {allParticipants.map((p) => (
                    <div
                      key={p.identity}
                      className="w-36 sm:w-44 shrink-0 h-full"
                    >
                      <ParticipantTile
                        participant={p}
                        compact
                        isPinned={isTargetPinned(p.identity, "camera")}
                        isAudioLocallyMuted={
                          !p.isLocal && locallyMutedAudioIds.has(p.identity)
                        }
                        isVideoLocallyMuted={
                          !p.isLocal && locallyMutedVideoIds.has(p.identity)
                        }
                        onTogglePin={() =>
                          togglePinTarget({
                            identity: p.identity,
                            kind: "camera",
                          })
                        }
                        onExpand={() =>
                          setExpandedTarget({
                            identity: p.identity,
                            kind: "camera",
                          })
                        }
                        onToggleLocalAudioMute={
                          p.isLocal
                            ? undefined
                            : () => handleToggleLocalAudioMute(p)
                        }
                        onToggleLocalVideoMute={
                          p.isLocal
                            ? undefined
                            : () => handleToggleLocalVideoMute(p)
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : remoteParticipants.length === 0 ? (
              /* Waiting room view (0 remote participants) */
              <div className="flex w-full h-full items-center justify-center flex-col gap-4 px-6 text-center text-slate-400 bg-[#181d26] rounded-2xl sm:rounded-3xl border border-white/[0.08]">
                <div className="w-16 h-16 rounded-2xl bg-[#44666C]/20 border border-[#7eb8aa]/20 p-3 flex items-center justify-center">
                  <img
                    src="/white-logo.png"
                    alt="MindCurePath"
                    draggable={false}
                    className="h-full w-full object-contain opacity-85"
                  />
                </div>
                <div className="space-y-1 max-w-sm">
                  <p className="text-base font-semibold text-white">
                    Waiting for participants to join…
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Share this link with anyone you want to invite. Up to{" "}
                    {maxParticipants} participants can join this session.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={copyMeetingLink}
                  className="mt-1 rounded-full bg-[#44666C] hover:bg-[#385960] px-5 py-2.5 text-xs font-semibold text-white gap-2 shadow-lg shadow-[#44666C]/25"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4" />
                      Link Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Copy Invite Link
                    </>
                  )}
                </Button>
              </div>
            ) : remoteParticipants.length === 1 ? (
              /* Full-bleed 1:1 stage when 1 remote participant is present */
              <div className="w-full h-full">
                <ParticipantTile
                  participant={remoteParticipants[0]}
                  isPinned={isTargetPinned(
                    remoteParticipants[0].identity,
                    "camera",
                  )}
                  isAudioLocallyMuted={locallyMutedAudioIds.has(
                    remoteParticipants[0].identity,
                  )}
                  isVideoLocallyMuted={locallyMutedVideoIds.has(
                    remoteParticipants[0].identity,
                  )}
                  onTogglePin={() =>
                    togglePinTarget({
                      identity: remoteParticipants[0].identity,
                      kind: "camera",
                    })
                  }
                  onExpand={() =>
                    setExpandedTarget({
                      identity: remoteParticipants[0].identity,
                      kind: "camera",
                    })
                  }
                  onToggleLocalAudioMute={() =>
                    handleToggleLocalAudioMute(remoteParticipants[0])
                  }
                  onToggleLocalVideoMute={() =>
                    handleToggleLocalVideoMute(remoteParticipants[0])
                  }
                />
              </div>
            ) : (
              /* Multi-participant Paginated Grid (max 4 participants per page) */
              <div className="relative flex flex-col w-full h-full overflow-hidden pb-20 sm:pb-24">
                {totalGridPages > 1 && (
                  <div className="shrink-0 z-20 mb-2.5 flex justify-center pointer-events-none">
                    <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 px-2.5 py-1 text-xs font-medium text-white shadow-lg">
                      <button
                        type="button"
                        onClick={() =>
                          setGridPage((prev) =>
                            Math.max(0, Math.min(prev, totalGridPages - 1) - 1),
                          )
                        }
                        disabled={safeGridPage === 0}
                        aria-label="Previous participants page"
                        className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-1.5 text-[11px] text-stone-200 tabular-nums">
                        {safeGridPage + 1} / {totalGridPages}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setGridPage((prev) =>
                            Math.min(
                              totalGridPages - 1,
                              Math.min(prev, totalGridPages - 1) + 1,
                            ),
                          )
                        }
                        disabled={safeGridPage >= totalGridPages - 1}
                        aria-label="Next participants page"
                        className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="relative flex-1 min-h-0 w-full">
                  <div
                    className={`grid h-full ${gridColsClass} gap-2.5 sm:gap-3.5 w-full auto-rows-fr`}
                  >
                    {visibleGridParticipants.map((p) => (
                      <div key={p.identity} className="min-h-0 h-full">
                        <ParticipantTile
                          participant={p}
                          isPinned={isTargetPinned(p.identity, "camera")}
                          isAudioLocallyMuted={
                            !p.isLocal && locallyMutedAudioIds.has(p.identity)
                          }
                          isVideoLocallyMuted={
                            !p.isLocal && locallyMutedVideoIds.has(p.identity)
                          }
                          onTogglePin={() =>
                            togglePinTarget({
                              identity: p.identity,
                              kind: "camera",
                            })
                          }
                          onExpand={() =>
                            setExpandedTarget({
                              identity: p.identity,
                              kind: "camera",
                            })
                          }
                          onToggleLocalAudioMute={
                            p.isLocal
                              ? undefined
                              : () => handleToggleLocalAudioMute(p)
                          }
                          onToggleLocalVideoMute={
                            p.isLocal
                              ? undefined
                              : () => handleToggleLocalVideoMute(p)
                          }
                        />
                      </div>
                    ))}
                  </div>

                  {totalGridPages > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setGridPage((prev) =>
                            Math.max(0, Math.min(prev, totalGridPages - 1) - 1),
                          )
                        }
                        disabled={safeGridPage === 0}
                        aria-label="Previous page"
                        className="absolute left-3 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white shadow-xl hover:bg-black/85 disabled:opacity-25 disabled:pointer-events-none transition-all"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setGridPage((prev) =>
                            Math.min(
                              totalGridPages - 1,
                              Math.min(prev, totalGridPages - 1) + 1,
                            ),
                          )
                        }
                        disabled={safeGridPage >= totalGridPages - 1}
                        aria-label="Next page"
                        className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white shadow-xl hover:bg-black/85 disabled:opacity-25 disabled:pointer-events-none transition-all"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Draggable Local Video PIP (shown when 0 or 1 remote participant & not in spotlight) */}
            {!spotlightTarget && remoteParticipants.length <= 1 && (
              <div
                onDoubleClick={() =>
                  setExpandedTarget({
                    identity: participantId,
                    kind: "camera",
                  })
                }
                className="group absolute z-40 w-28 sm:w-44 md:w-48 aspect-video rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-[#181d26]/90 backdrop-blur-md cursor-move touch-none"
                style={{
                  left: `${pipPos.x}px`,
                  top: `${pipPos.y}px`,
                  resize: "both",
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
              >
                {isVideoEnabled && localCameraTrack ? (
                  <TrackVideo
                    track={localCameraTrack}
                    muted
                    mirror
                    className="w-full h-full object-contain bg-[#11151c]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[#181d26]/95 gap-1">
                    <VideoOff className="w-5 h-5 sm:w-6 sm:h-6 text-slate-400" />
                    <span className="text-[10px] text-slate-400">You</span>
                  </div>
                )}
                <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePinTarget({
                        identity: participantId,
                        kind: "camera",
                      });
                    }}
                    title="Pin your video"
                    aria-label="Pin your video"
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
                  >
                    <Pin className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedTarget({
                        identity: participantId,
                        kind: "camera",
                      });
                    }}
                    title="Expand your video"
                    aria-label="Expand your video"
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
                  >
                    <Maximize2 className="h-3 w-3" />
                  </button>
                </div>
                <span className="pointer-events-none absolute bottom-1.5 left-2.5 text-[10px] sm:text-[11px] font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  You
                </span>
              </div>
            )}

            {/* Floating Glass Pill Controls Bar */}
            <FloatingControlsBar>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => void toggleAudio()}
                    aria-label={
                      isAudioEnabled ? "Mute Microphone" : "Unmute Microphone"
                    }
                    className={`h-10 w-10 sm:h-11 sm:w-11 rounded-full shrink-0 transition-all duration-150 ${
                      isAudioEnabled
                        ? "bg-white/15 text-white hover:bg-white/25 hover:text-white"
                        : "bg-[#d93025] text-white hover:bg-[#c5221f] hover:text-white"
                    }`}
                  >
                    {isAudioEnabled ? (
                      <Mic className="h-4 w-4 sm:h-5 sm:w-5" />
                    ) : (
                      <MicOff className="h-4 w-4 sm:h-5 sm:w-5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="dark z-[300]">
                  {isAudioEnabled ? "Mute Microphone" : "Unmute Microphone"}
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => void toggleVideo()}
                    aria-label={
                      isVideoEnabled ? "Turn Camera Off" : "Turn Camera On"
                    }
                    className={`h-10 w-10 sm:h-11 sm:w-11 rounded-full shrink-0 transition-all duration-150 ${
                      isVideoEnabled
                        ? "bg-white/15 text-white hover:bg-white/25 hover:text-white"
                        : "bg-[#d93025] text-white hover:bg-[#c5221f] hover:text-white"
                    }`}
                  >
                    {isVideoEnabled ? (
                      <Video className="h-4 w-4 sm:h-5 sm:w-5" />
                    ) : (
                      <VideoOff className="h-4 w-4 sm:h-5 sm:w-5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="dark z-[300]">
                  {isVideoEnabled ? "Turn Camera Off" : "Turn Camera On"}
                </TooltipContent>
              </Tooltip>

              {canScreenShare && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => void toggleScreenShare()}
                      disabled={isTogglingScreenShare}
                      aria-label={
                        isScreenSharing ? "Stop Screen Share" : "Share Screen"
                      }
                      className={`h-10 w-10 sm:h-11 sm:w-11 rounded-full shrink-0 transition-all duration-150 ${
                        isScreenSharing
                          ? "bg-sky-500 text-white hover:bg-sky-600 hover:text-white"
                          : "bg-white/15 text-white hover:bg-white/25 hover:text-white"
                      }`}
                    >
                      <MonitorUp className="h-4 w-4 sm:h-5 sm:w-5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="dark z-[300]">
                    {isScreenSharing ? "Stop Screen Share" : "Share Screen"}
                  </TooltipContent>
                </Tooltip>
              )}

              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => setShowMobileChat(true)}
                aria-label="Open Chat & Participants"
                className="lg:hidden h-10 w-10 sm:h-11 sm:w-11 rounded-full bg-white/15 text-white hover:bg-white/25 hover:text-white shrink-0 relative transition-all duration-150"
              >
                <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex items-center justify-center w-4 h-4 bg-[#d93025] border-2 border-[#181c24] rounded-full text-[9px] font-bold text-white leading-none">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </Button>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setShowSettings(true)}
                    aria-label="Audio & Video Settings"
                    className="h-10 w-10 sm:h-11 sm:w-11 rounded-full bg-white/15 text-white hover:bg-white/25 hover:text-white shrink-0 transition-all duration-150"
                  >
                    <SlidersHorizontal className="h-4 w-4 sm:h-5 sm:w-5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="dark z-[300]">
                  Audio & Video Settings
                </TooltipContent>
              </Tooltip>

              <Button
                type="button"
                onClick={() => setShowLeaveConfirm(true)}
                aria-label="Leave Call"
                className="h-10 sm:h-11 px-3.5 sm:px-5 gap-1.5 rounded-full bg-[#d93025] text-white hover:bg-[#c5221f] font-medium shrink-0 shadow-sm transition-all duration-150"
              >
                <PhoneOff className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                <span className="text-xs sm:text-sm hidden sm:inline">
                  Leave
                </span>
              </Button>
            </FloatingControlsBar>
        </div>
      </div>

      {/* Side Panel (Participants & Chat) - 30% desktop */}
      <div
        className={`absolute inset-0 z-50 lg:static flex flex-col w-full lg:w-[30%] bg-[#181c24] lg:border-l border-white/[0.08] transition-transform duration-300 lg:translate-y-0 ${
          showMobileChat ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="flex lg:hidden items-center justify-between p-4 border-b border-white/[0.08] bg-[#1b2029] shrink-0">
          <div className="flex items-center gap-2">
            <img
              src="/white-logo.png"
              alt="MindCurePath"
              draggable={false}
              className="h-5 w-auto object-contain"
            />
            <h2 className="text-sm font-semibold text-white">
              Chat & Participants
            </h2>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => setShowMobileChat(false)}
            className="text-slate-400 hover:text-white rounded-full bg-white/[0.06]"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Tab Switcher */}
        <div className="p-3 border-b border-white/[0.08] bg-[#181c24] shrink-0">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/[0.04] p-1 border border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                setSidebarTab("chat");
                setUnreadCount(0);
                setChatNotification(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                sidebarTab === "chat"
                  ? "bg-[#44666C] text-white shadow-sm"
                  : "text-slate-400 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Chat</span>
              {unreadCount > 0 && sidebarTab !== "chat" && (
                <span className="rounded-full bg-[#d93025] px-1.5 py-0.5 text-[10px] font-bold text-white leading-none">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("participants")}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                sidebarTab === "participants"
                  ? "bg-[#44666C] text-white shadow-sm"
                  : "text-slate-400 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                Participants ({totalCount}/{maxParticipants})
              </span>
            </button>
          </div>
        </div>

        {/* Participants Tab */}
        {sidebarTab === "participants" ? (
          <div className="flex flex-1 min-h-0 flex-col p-4 bg-[#181c24] overflow-y-auto">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Participants ({totalCount}/{maxParticipants})
              </h2>
              <span className="text-[11px] text-slate-500 truncate max-w-[160px]">
                {meetingTitle}
              </span>
            </div>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <Input
                type="text"
                value={participantSearch}
                onChange={(e) => setParticipantSearch(e.target.value)}
                placeholder="Search participants…"
                aria-label="Search participants"
                className="h-8.5 w-full rounded-xl bg-white/[0.05] border-white/10 pl-8 pr-8 text-xs text-white placeholder:text-slate-500 focus-visible:border-white/25 select-text"
              />
              {participantSearch && (
                <button
                  type="button"
                  onClick={() => setParticipantSearch("")}
                  aria-label="Clear participant search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-col gap-2">
              {filteredParticipants.map((p) => (
                <div
                  key={`list-${p.identity}`}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-white/[0.04] border ${
                    p.isSpeaking
                      ? "border-[#7eb8aa]/50"
                      : "border-white/[0.06]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => viewParticipantFromList(p)}
                    title={`View ${p.isLocal ? "your video" : p.name}`}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left hover:opacity-90 transition-opacity"
                  >
                    <Avatar className="h-8 w-8 shrink-0">
                      {p.avatarUrl ? (
                        <AvatarImage
                          src={p.avatarUrl}
                          alt={p.name}
                          draggable={false}
                        />
                      ) : null}
                      <AvatarFallback
                        className={`${
                          p.isLocal ? "bg-[#44666C]" : "bg-[#2d4a52]"
                        } text-white text-sm font-medium`}
                      >
                        {p.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {p.name}
                        {p.isLocal && (
                          <span className="text-slate-400 text-xs ml-1.5">
                            (You)
                          </span>
                        )}
                      </p>
                      {!p.isLocal &&
                        (locallyMutedAudioIds.has(p.identity) ||
                          locallyMutedVideoIds.has(p.identity)) && (
                          <p className="text-[11px] text-rose-300 truncate">
                            {[
                              locallyMutedAudioIds.has(p.identity) &&
                                "Audio muted for you",
                              locallyMutedVideoIds.has(p.identity) &&
                                "Video muted for you",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!p.isLocal && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleLocalAudioMute(p)}
                          title={
                            locallyMutedAudioIds.has(p.identity)
                              ? "Unmute audio for you"
                              : "Mute audio for you"
                          }
                          aria-label={
                            locallyMutedAudioIds.has(p.identity)
                              ? `Unmute ${p.name} audio for you`
                              : `Mute ${p.name} audio for you`
                          }
                          className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                            locallyMutedAudioIds.has(p.identity)
                              ? "bg-[#d93025]/90 border-red-400/50 text-white"
                              : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                          }`}
                        >
                          {locallyMutedAudioIds.has(p.identity) ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleLocalVideoMute(p)}
                          title={
                            locallyMutedVideoIds.has(p.identity)
                              ? "Show video for you"
                              : "Disable video for you"
                          }
                          aria-label={
                            locallyMutedVideoIds.has(p.identity)
                              ? `Show ${p.name} video for you`
                              : `Disable ${p.name} video for you`
                          }
                          className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                            locallyMutedVideoIds.has(p.identity)
                              ? "bg-[#d93025]/90 border-red-400/50 text-white"
                              : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                          }`}
                        >
                          {locallyMutedVideoIds.has(p.identity) ? (
                            <VideoOff className="w-3.5 h-3.5" />
                          ) : (
                            <Video className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </>
                    )}
                    {p.screenTrack && (
                      <button
                        type="button"
                        onClick={() =>
                          togglePinTarget({
                            identity: p.identity,
                            kind: "screen",
                          })
                        }
                        title={
                          isTargetPinned(p.identity, "screen")
                            ? "Unpin screen share"
                            : "Pin screen share"
                        }
                        className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                          isTargetPinned(p.identity, "screen")
                            ? "bg-sky-500/80 border-sky-400/50 text-white"
                            : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                        }`}
                      >
                        <MonitorUp className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        togglePinTarget({
                          identity: p.identity,
                          kind: "camera",
                        })
                      }
                      title={
                        isTargetPinned(p.identity, "camera")
                          ? "Unpin video"
                          : "Pin video"
                      }
                      className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                        isTargetPinned(p.identity, "camera")
                          ? "bg-sky-500/80 border-sky-400/50 text-white"
                          : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      {isTargetPinned(p.identity, "camera") ? (
                        <PinOff className="w-3.5 h-3.5" />
                      ) : (
                        <Pin className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTarget({
                          identity: p.identity,
                          kind: p.screenTrack ? "screen" : "camera",
                        })
                      }
                      title={
                        p.screenTrack ? "Expand screen share" : "Expand video"
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06] border border-white/10 text-slate-300 hover:bg-white/15 hover:text-white transition-colors"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                    {p.isLocal && (
                      <>
                        {p.isMicEnabled ? (
                          <Mic className="w-4 h-4 text-[#7eb8aa]" />
                        ) : (
                          <MicOff className="w-4 h-4 text-red-400" />
                        )}
                        {p.isCameraEnabled ? (
                          <Video className="w-4 h-4 text-[#7eb8aa]" />
                        ) : (
                          <VideoOff className="w-4 h-4 text-red-400" />
                        )}
                      </>
                    )}
                    {!p.isLocal && !p.isMicEnabled && (
                      <span title="Participant muted their mic">
                        <MicOff className="w-3.5 h-3.5 text-red-400" />
                      </span>
                    )}
                  </div>
                </div>
              ))}

              {filteredParticipants.length === 0 && (
                <div className="flex items-center justify-between p-3 rounded-2xl border border-dashed border-white/10 text-slate-400 text-xs">
                  <span className="truncate">
                    No participants matching &ldquo;{participantSearch.trim()}&rdquo;
                  </span>
                  <button
                    type="button"
                    onClick={() => setParticipantSearch("")}
                    className="shrink-0 ml-2 text-[#7eb8aa] font-medium hover:underline"
                  >
                    Clear
                  </button>
                </div>
              )}

              {remoteParticipants.length === 0 && (
                <div className="flex items-center justify-between p-3 rounded-2xl border border-dashed border-white/10 text-slate-500 text-xs">
                  <span>Waiting for others to join…</span>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={copyMeetingLink}
                    className="h-auto p-0 text-[#7eb8aa] text-xs font-medium"
                  >
                    {copiedLink ? "Copied" : "Copy link"}
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Live Chat Tab */
          <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
            <ScrollArea className="flex-1 min-h-0">
              <div className="p-4 flex flex-col gap-3 select-text min-h-full">
                {messages.length === 0 ? (
                  <div className="m-auto py-12 text-center text-sm text-slate-500">
                    No messages yet. Start the conversation!
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isMe = msg.senderId === participantId;
                    return (
                      <div
                        key={idx}
                        className={`flex flex-col ${isMe ? "items-end" : "items-start"} max-w-full`}
                      >
                        <span className="text-[10px] text-slate-500 mb-0.5 px-1">
                          {msg.senderName}
                        </span>
                        <div
                          className={`px-3.5 py-2 rounded-2xl max-w-[90%] text-sm break-words ${
                            isMe
                              ? "bg-[#44666C] text-white rounded-br-sm"
                              : "bg-white/[0.08] text-stone-200 rounded-bl-sm"
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>
            </ScrollArea>

            <div className="p-3 bg-[#181c24] border-t border-white/[0.06] shrink-0">
              <form onSubmit={sendMessage} className="flex items-end gap-2">
                <Input
                  type="text"
                  placeholder="Message..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  className="w-full h-10 rounded-full bg-white/[0.05] border-white/10 px-4 text-sm text-white placeholder:text-slate-500 focus-visible:border-white/20 focus-visible:bg-white/[0.08] select-text"
                />
                <Button
                  type="submit"
                  size="icon"
                  disabled={!chatInput.trim()}
                  className="shrink-0 h-10 w-10 rounded-full bg-[#44666C] text-white hover:bg-[#385960]"
                >
                  <Send className="w-4 h-4" />
                </Button>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Expanded Fullscreen View */}
      {expandedTarget && expandedParticipant && (
        <div className="absolute inset-0 z-[120] flex flex-col bg-[#0d1117]">
          {/* Top Bar */}
          <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white shadow-lg">
              {expandedTarget.kind === "screen" ? (
                <MonitorUp className="h-4 w-4 text-[#7eb8aa]" />
              ) : (
                <Video className="h-4 w-4 text-[#7eb8aa]" />
              )}
              <span>
                {expandedTarget.kind === "screen"
                  ? expandedParticipant.isLocal
                    ? "Your screen"
                    : `${expandedParticipant.name}'s screen`
                  : expandedParticipant.isLocal
                    ? `${expandedParticipant.name} (You)`
                    : expandedParticipant.name}
              </span>
              {isTargetPinned(
                expandedParticipant.identity,
                expandedTarget.kind,
              ) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/85 px-2 py-0.5 text-[10px] font-semibold">
                  <Pin className="h-2.5 w-2.5" />
                  Pinned
                </span>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              {!expandedParticipant.isLocal && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      handleToggleLocalAudioMute(expandedParticipant)
                    }
                    className={`rounded-full border px-3 text-xs font-medium backdrop-blur-md ${
                      locallyMutedAudioIds.has(expandedParticipant.identity)
                        ? "bg-[#d93025]/90 border-red-300/40 text-white hover:bg-[#c5221f]"
                        : "bg-black/65 border-white/15 text-white hover:bg-black/80"
                    }`}
                  >
                    {locallyMutedAudioIds.has(expandedParticipant.identity) ? (
                      <>
                        <VolumeX className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Unmute for me</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Mute for me</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      handleToggleLocalVideoMute(expandedParticipant)
                    }
                    className={`rounded-full border px-3 text-xs font-medium backdrop-blur-md ${
                      locallyMutedVideoIds.has(expandedParticipant.identity)
                        ? "bg-[#d93025]/90 border-red-300/40 text-white hover:bg-[#c5221f]"
                        : "bg-black/65 border-white/15 text-white hover:bg-black/80"
                    }`}
                  >
                    {locallyMutedVideoIds.has(expandedParticipant.identity) ? (
                      <>
                        <VideoOff className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Show video</span>
                      </>
                    ) : (
                      <>
                        <Video className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Hide video</span>
                      </>
                    )}
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  togglePinTarget({
                    identity: expandedParticipant.identity,
                    kind: expandedTarget.kind,
                  })
                }
                className={`rounded-full border px-3.5 text-xs font-medium backdrop-blur-md ${
                  isTargetPinned(
                    expandedParticipant.identity,
                    expandedTarget.kind,
                  )
                    ? "bg-sky-500/90 border-sky-300/40 text-white hover:bg-sky-600"
                    : "bg-black/65 border-white/15 text-white hover:bg-black/80"
                }`}
              >
                {isTargetPinned(
                  expandedParticipant.identity,
                  expandedTarget.kind,
                ) ? (
                  <>
                    <PinOff className="h-3.5 w-3.5" />
                    Unpin
                  </>
                ) : (
                  <>
                    <Pin className="h-3.5 w-3.5" />
                    Pin
                  </>
                )}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setExpandedTarget(null)}
                className="rounded-full border-white/15 bg-black/65 text-white hover:bg-black/80 backdrop-blur-md px-3.5 text-xs font-medium"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Collapse
              </Button>
            </div>
          </div>

          {/* Expanded Media */}
          <div className="flex-1 flex items-center justify-center p-2 sm:p-4 min-h-0">
            {expandedTarget.kind === "screen" &&
            expandedParticipant.screenTrack ? (
              <TrackVideo
                track={expandedParticipant.screenTrack}
                muted
                className="w-full h-full object-contain rounded-2xl"
              />
            ) : expandedParticipant.isCameraEnabled &&
              expandedParticipant.cameraTrack &&
              !(!expandedParticipant.isLocal &&
                locallyMutedVideoIds.has(expandedParticipant.identity)) ? (
              <TrackVideo
                track={expandedParticipant.cameraTrack}
                muted={expandedParticipant.isLocal}
                mirror={expandedParticipant.isLocal}
                className="w-full h-full object-contain rounded-2xl"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 text-slate-300">
                <Avatar className="h-24 w-24 ring-1 ring-white/20">
                  {expandedParticipant.avatarUrl ? (
                    <AvatarImage
                      src={expandedParticipant.avatarUrl}
                      alt={expandedParticipant.name}
                      draggable={false}
                    />
                  ) : null}
                  <AvatarFallback className="bg-[#44666C]/35 text-3xl font-semibold text-[#9ad0c2]">
                    {expandedParticipant.name.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <p className="text-sm text-slate-400 flex items-center gap-1.5">
                  <VideoOff className="h-4 w-4" />
                  {!expandedParticipant.isLocal &&
                  locallyMutedVideoIds.has(expandedParticipant.identity)
                    ? "Video muted by you"
                    : "Camera off"}
                </p>
              </div>
            )}
          </div>

          {/* Quick Controls Bar */}
          <div className="pb-5 flex justify-center">
            <div className="flex items-center gap-2 rounded-full bg-[#141820]/80 p-2 backdrop-blur-2xl border border-white/15 shadow-2xl">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => void toggleAudio()}
                aria-label={
                  isAudioEnabled ? "Mute Microphone" : "Unmute Microphone"
                }
                className={`h-10 w-10 rounded-full ${
                  isAudioEnabled
                    ? "bg-white/15 text-white hover:bg-white/25"
                    : "bg-[#d93025] text-white hover:bg-[#c5221f]"
                }`}
              >
                {isAudioEnabled ? (
                  <Mic className="h-4 w-4" />
                ) : (
                  <MicOff className="h-4 w-4" />
                )}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => void toggleVideo()}
                aria-label={
                  isVideoEnabled ? "Turn Camera Off" : "Turn Camera On"
                }
                className={`h-10 w-10 rounded-full ${
                  isVideoEnabled
                    ? "bg-white/15 text-white hover:bg-white/25"
                    : "bg-[#d93025] text-white hover:bg-[#c5221f]"
                }`}
              >
                {isVideoEnabled ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <VideoOff className="h-4 w-4" />
                )}
              </Button>
              {canScreenShare && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => void toggleScreenShare()}
                  disabled={isTogglingScreenShare}
                  aria-label={
                    isScreenSharing ? "Stop Screen Share" : "Share Screen"
                  }
                  className={`h-10 w-10 rounded-full ${
                    isScreenSharing
                      ? "bg-sky-500 text-white hover:bg-sky-600"
                      : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  <MonitorUp className="h-4 w-4" />
                </Button>
              )}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => setExpandedTarget(null)}
                aria-label="Collapse expanded view"
                className="h-10 w-10 rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <Minimize2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Leave Confirmation Modal */}
      <AlertDialog open={showLeaveConfirm} onOpenChange={setShowLeaveConfirm}>
        <AlertDialogContent className="dark z-[300] max-w-sm rounded-2xl border-white/10 bg-[#0c1219] p-6 text-white">
          <AlertDialogHeader className="items-center text-center sm:place-items-center sm:text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 ring-1 ring-red-500/30 mb-1">
              <LogOut className="h-6 w-6 text-red-400" />
            </div>
            <AlertDialogTitle className="text-lg font-semibold text-white">
              Leave Session?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-stone-400 leading-relaxed">
              Are you sure you want to leave this video session? You can rejoin
              using the same link while it remains active.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="bg-transparent border-t-0 mx-0 mb-0 p-0 pt-2 sm:flex-row gap-3">
            <AlertDialogCancel className="flex-1 rounded-xl border-white/10 bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white">
              Stay
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                isLeavingRef.current = true;
                setShowLeaveConfirm(false);
                onLeave();
              }}
              className="flex-1 rounded-xl bg-red-500 text-white hover:bg-red-600"
            >
              Leave Call
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Settings Modal */}
      {showSettings && (
        <DeviceSettingsModal
          onClose={() => setShowSettings(false)}
          onDeviceChange={(id, kind) => void handleDeviceChange(id, kind)}
          selectedAudioInput={selectedAudioInput}
          selectedVideoInput={selectedVideoInput}
          selectedAudioOutput={selectedAudioOutput}
        />
      )}

      {/* Meeting Ended Modal */}
      <Dialog open={isMeetingEnded}>
        <DialogContent
          showCloseButton={false}
          className="dark z-[350] max-w-sm rounded-2xl border-white/10 bg-[#0c1219] p-6 text-white text-center"
        >
          <DialogHeader className="items-center text-center">
            <img
              src="/white-logo.png"
              alt="MindCurePath"
              draggable={false}
              className="h-7 w-auto object-contain mb-1"
            />
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 ring-1 ring-red-500/30 mb-1">
              <Clock className="h-7 w-7 text-red-400" />
            </div>
            <DialogTitle className="text-lg font-semibold text-white">
              Session Ended
            </DialogTitle>
            <DialogDescription className="text-sm text-stone-400 leading-relaxed">
              {meetingEndedMessage || "This video session has ended."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center pt-2">
            <Button
              type="button"
              onClick={() => {
                isLeavingRef.current = true;
                onLeave();
              }}
              className="w-full h-10 rounded-xl bg-[#44666C] text-sm font-semibold text-white hover:bg-[#365a62]"
            >
              Exit Session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
