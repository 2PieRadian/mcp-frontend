import {
  Bell,
  Clock,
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
  Send,
  SlidersHorizontal,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { DeviceSettingsModal } from "./DeviceSettingsModal";
import { FloatingControlsBar } from "./FloatingControlsBar";
import {
  postAppointmentRecordingConsent,
  uploadAppointmentAudioRecording,
  getTurnCredentials,
  postExternalMeetingLink,
} from "../lib/api";
import { isScreenShareSupported } from "../lib/screenShareSupport";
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

interface WebRTCSessionProps {
  appointmentId: string;
  userId: string;
  localParticipantName: string;
  localParticipantImage?: string;
  remoteParticipantName: string;
  remoteParticipantImage?: string;
  backendUrl: string;
  onLeave: () => void;
  role: "USER" | "EXPERT";
}

// const configuration = {
//   iceServers: [
//     { urls: "stun:stun.l.google.com:19302" },
//     { urls: "stun:stun1.l.google.com:19302" },
//   ],
// };

export function WebRTCSession({
  appointmentId,
  userId,
  localParticipantName,
  localParticipantImage,
  remoteParticipantName,
  remoteParticipantImage,
  backendUrl,
  onLeave,
  role,
}: WebRTCSessionProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [remoteVideoEnabled, setRemoteVideoEnabled] = useState(true);
  const [remoteAudioEnabled, setRemoteAudioEnabled] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [isNotifying, setIsNotifying] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [canScreenShare] = useState(isScreenShareSupported);
  const [localScreenStream, setLocalScreenStream] =
    useState<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] =
    useState<MediaStream | null>(null);
  const [pinnedView, setPinnedView] = useState<
    "remote" | "local" | "remoteScreen" | "localScreen" | null
  >(null);
  const [expandedView, setExpandedView] = useState<
    "remote" | "local" | "remoteScreen" | "localScreen" | null
  >(null);
  const screenSenderRef = useRef<RTCRtpSender | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const isScreenSharingRef = useRef(false);
  const isTogglingScreenShareRef = useRef(false);
  const socketRef = useRef<Socket | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteScreenStreamIdRef = useRef<string | null>(null);

  const [toastMessage, setToastMessage] = useState<{
    message: string;
    type: "join" | "leave";
  } | null>(null);

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [totalDurationSeconds, setTotalDurationSeconds] = useState<
    number | null
  >(null);
  const [isMeetingEnded, setIsMeetingEnded] = useState(false);
  const [meetingEndedMessage, setMeetingEndedMessage] = useState<string>("");

  const formatMeetingTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const [chatNotification, setChatNotification] = useState<{
    senderName: string;
    text: string;
  } | null>(null);

  const [unreadCount, setUnreadCount] = useState(0);

  // Audio Recording with User Consent
  const [showConsentModal, setShowConsentModal] = useState(true);
  const [consentGiven, setConsentGiven] = useState<boolean | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioDestinationRef =
    useRef<MediaStreamAudioDestinationNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const localAudioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const remoteAudioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingStartTimeRef = useRef<number | null>(null);
  const hasUploadedRef = useRef<boolean>(false);

  const startAudioRecording = (
    currentLocal: MediaStream | null,
    currentRemote: MediaStream | null,
  ) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx || typeof MediaRecorder === "undefined") return;

      if (!audioContextRef.current) {
        audioContextRef.current = new AudioCtx();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume();
      }

      if (!audioDestinationRef.current) {
        audioDestinationRef.current = ctx.createMediaStreamDestination();
      }
      const dest = audioDestinationRef.current;

      if (
        currentLocal &&
        currentLocal.getAudioTracks().length > 0 &&
        !localAudioSourceRef.current
      ) {
        try {
          const src = ctx.createMediaStreamSource(currentLocal);
          src.connect(dest);
          localAudioSourceRef.current = src;
        } catch (e) {
          console.warn("Failed to connect local audio to recorder", e);
        }
      }

      if (
        currentRemote &&
        currentRemote.getAudioTracks().length > 0 &&
        !remoteAudioSourceRef.current
      ) {
        try {
          const src = ctx.createMediaStreamSource(currentRemote);
          src.connect(dest);
          remoteAudioSourceRef.current = src;
        } catch (e) {
          console.warn("Failed to connect remote audio to recorder", e);
        }
      }

      if (
        !mediaRecorderRef.current ||
        mediaRecorderRef.current.state === "inactive"
      ) {
        let mimeType = "";
        if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
          mimeType = "audio/webm;codecs=opus";
        } else if (MediaRecorder.isTypeSupported("audio/webm")) {
          mimeType = "audio/webm";
        } else if (MediaRecorder.isTypeSupported("audio/ogg")) {
          mimeType = "audio/ogg";
        }

        const recorder = mimeType
          ? new MediaRecorder(dest.stream, { mimeType })
          : new MediaRecorder(dest.stream);

        audioChunksRef.current = [];
        recordingStartTimeRef.current = Date.now();

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            audioChunksRef.current.push(e.data);
          }
        };

        recorder.start(1000);
        mediaRecorderRef.current = recorder;
      }
    } catch (err) {
      console.error("Failed to start audio recording:", err);
    }
  };

  const stopAndUploadRecording = async () => {
    if (hasUploadedRef.current) return;
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recorder.state !== "inactive") {
      hasUploadedRef.current = true;
      await new Promise<void>((resolve) => {
        recorder.onstop = async () => {
          try {
            const duration = recordingStartTimeRef.current
              ? Math.max(
                1,
                Math.round(
                  (Date.now() - recordingStartTimeRef.current) / 1000,
                ),
              )
              : undefined;
            const blob = new Blob(audioChunksRef.current, {
              type: recorder.mimeType || "audio/webm",
            });
            if (blob.size > 200) {
              await uploadAppointmentAudioRecording(
                Number(appointmentId),
                blob,
                duration,
              );
            }
          } catch (err) {
            console.error("Failed to upload recording on session finish:", err);
          } finally {
            resolve();
          }
        };
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
    }
  };

  const handleAgreeConsent = async () => {
    setShowConsentModal(false);
    setConsentGiven(true);
    try {
      await postAppointmentRecordingConsent(Number(appointmentId), true);
    } catch (err) {
      console.warn("Failed to register recording consent:", err);
    }
    startAudioRecording(localStream, remoteStream);
  };

  const handleDisagreeConsent = async () => {
    setShowConsentModal(false);
    setConsentGiven(false);
    try {
      await postAppointmentRecordingConsent(Number(appointmentId), false);
    } catch (err) {
      console.warn("Failed to register recording refusal:", err);
    }
  };

  useEffect(() => {
    if (
      consentGiven &&
      remoteStream &&
      audioContextRef.current &&
      audioDestinationRef.current &&
      !remoteAudioSourceRef.current
    ) {
      try {
        const src =
          audioContextRef.current.createMediaStreamSource(remoteStream);
        src.connect(audioDestinationRef.current);
        remoteAudioSourceRef.current = src;
      } catch (err) {
        console.warn("Failed to connect remote stream to recorder", err);
      }
    }
  }, [remoteStream, consentGiven]);

  useEffect(() => {
    if (
      consentGiven &&
      localStream &&
      audioContextRef.current &&
      audioDestinationRef.current &&
      !localAudioSourceRef.current
    ) {
      try {
        const src = audioContextRef.current.createMediaStreamSource(localStream);
        src.connect(audioDestinationRef.current);
        localAudioSourceRef.current = src;
      } catch (err) {
        console.warn("Failed to connect local stream to recorder", err);
      }
    }
  }, [localStream, consentGiven]);

  const [showMobileChat, setShowMobileChat] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<"chat" | "participants">("chat");
  const showMobileChatRef = useRef(false);

  useEffect(() => {
    if (showMobileChat) {
      setUnreadCount(0);
      setChatNotification(null);
    }
    showMobileChatRef.current = showMobileChat;
  }, [showMobileChat]);

  useEffect(() => {
    if (chatNotification) {
      const timer = setTimeout(() => setChatNotification(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [chatNotification]);

  const [messages, setMessages] = useState<
    { senderId: string; senderName: string; text: string; timestamp: number }[]
  >([]);
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length > 0) {
      // Only scroll if we're on desktop OR if the mobile chat modal is currently open.
      // This prevents the browser from forcibly scrolling the entire page when the chat is hidden.
      if (window.innerWidth >= 1024 || showMobileChatRef.current) {
        chatEndRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }
    }
  }, [messages, showMobileChat]);

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !socket) return;

    const newMsg = {
      roomId: appointmentId,
      senderId: userId,
      senderName: localParticipantName,
      text: chatInput.trim(),
      timestamp: Date.now(),
    };

    socket.emit("chat-message", newMsg);
    setMessages((prev) => [...prev, newMsg]);
    setChatInput("");
  };

  // PIP dragging state
  const [pipPos, setPipPos] = useState({ x: 16, y: 16 });
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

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
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  // Device IDs
  const [selectedVideoInput, setSelectedVideoInput] =
    useState<string>("default");
  const [selectedAudioInput, setSelectedAudioInput] =
    useState<string>("default");
  const [selectedAudioOutput, setSelectedAudioOutput] =
    useState<string>("default");

  // Fallback to external meeting link (e.g. Google Meet)
  const [externalMeetingLink, setExternalMeetingLink] = useState<string | null>(null);
  const [fallbackToExternalMeeting, setFallbackToExternalMeeting] = useState(false);
  const [externalInput, setExternalInput] = useState("");
  const [isSubmittingExternalLink, setIsSubmittingExternalLink] = useState(false);
  const isPeerConnectedRef = useRef(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);

  // Resize and Drag state for remote video
  const remoteContainerRef = useRef<HTMLDivElement>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  // Initialize Media and Socket
  useEffect(() => {
    let currentStream: MediaStream | null = null;
    let currentSocket: Socket | null = null;
    let currentPc: RTCPeerConnection | null = null;

    async function init() {
      try {
        currentStream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId:
              selectedVideoInput !== "default"
                ? { exact: selectedVideoInput }
                : undefined,
          },
          audio: {
            deviceId:
              selectedAudioInput !== "default"
                ? { exact: selectedAudioInput }
                : undefined,
          },
        });
        setLocalStream(currentStream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = currentStream;
        }

        // Initialize Socket
        currentSocket = io(backendUrl, { transports: ["websocket"] });
        socketRef.current = currentSocket;
        setSocket(currentSocket);

        // Fetch dynamic TURN/STUN ICE servers (Cloudflare TURN)
        const { iceServers, hasTurn } = await getTurnCredentials(backendUrl);

        // Initialize Peer Connection
        currentPc = new RTCPeerConnection({ iceServers });
        peerConnectionRef.current = currentPc;

        currentStream.getTracks().forEach((track) => {
          if (currentStream) currentPc?.addTrack(track, currentStream);
        });

        currentPc.ontrack = (event) => {
          const track = event.track;
          const stream = event.streams[0] ?? new MediaStream([track]);
          const isKnownScreenStream = Boolean(
            remoteScreenStreamIdRef.current &&
              stream.id === remoteScreenStreamIdRef.current,
          );
          const isDifferentFromCamera = Boolean(
            remoteStreamRef.current && remoteStreamRef.current.id !== stream.id,
          );

          if (isKnownScreenStream || isDifferentFromCamera) {
            setRemoteScreenStream(stream);
            const clearIfEmpty = () => {
              setRemoteScreenStream((curr) =>
                curr && curr.id === stream.id ? null : curr,
              );
            };
            track.addEventListener("ended", clearIfEmpty);
            stream.addEventListener("removetrack", () => {
              if (stream.getVideoTracks().length === 0) {
                clearIfEmpty();
              }
            });
            return;
          }

          // Listen for mute/unmute on remote camera/mic tracks so participant icons update
          // even if the socket "peer-toggled-media" event is missed.
          if (track.kind === "video") {
            track.addEventListener("mute", () => setRemoteVideoEnabled(false));
            track.addEventListener("unmute", () => setRemoteVideoEnabled(true));
          } else if (track.kind === "audio") {
            track.addEventListener("mute", () => setRemoteAudioEnabled(false));
            track.addEventListener("unmute", () => setRemoteAudioEnabled(true));
          }

          remoteStreamRef.current = stream;
          setRemoteStream(stream);
        };

        currentPc.onicecandidate = (event) => {
          if (event.candidate) {
            currentSocket?.emit("webrtc-ice-candidate", {
              roomId: appointmentId,
              candidate: event.candidate,
            });
          }
        };

        currentPc.oniceconnectionstatechange = () => {
          const state = currentPc?.iceConnectionState;
          if (state === "connected" || state === "completed") {
            isPeerConnectedRef.current = true;
          } else if (state === "failed" || state === "disconnected") {
            isPeerConnectedRef.current = false;
            if (state === "failed" && !hasTurn) {
              setFallbackToExternalMeeting(true);
            }
          }
        };

        // Socket Events
        currentSocket.on("external-meeting-link", (data: { meetLink: string }) => {
          if (data?.meetLink) {
            setExternalMeetingLink(data.meetLink);
            setFallbackToExternalMeeting(true);
          }
        });

        currentSocket.on("user-joined", async () => {
          const message =
            role === "EXPERT"
              ? "A user joined the session"
              : "An expert joined the session";
          setToastMessage({ message, type: "join" });

          if (!hasTurn) {
            setTimeout(() => {
              if (!isPeerConnectedRef.current) {
                setFallbackToExternalMeeting(true);
              }
            }, 12000);
          }
          // A new user joined, we are the initiator so we create the offer
          try {
            if (localScreenStreamRef.current) {
              currentSocket?.emit("screen-share-started", {
                roomId: appointmentId,
                userId,
                streamId: localScreenStreamRef.current.id,
              });
            }
            const offer = await currentPc!.createOffer();
            await currentPc!.setLocalDescription(offer);
            currentSocket?.emit("webrtc-offer", {
              roomId: appointmentId,
              offer,
            });
          } catch (e) {
            console.error("Error creating offer:", e);
          }
        });

        currentSocket.on(
          "webrtc-offer",
          async (data: { offer: RTCSessionDescriptionInit }) => {
            try {
              await currentPc!.setRemoteDescription(
                new RTCSessionDescription(data.offer),
              );
              const answer = await currentPc!.createAnswer();
              await currentPc!.setLocalDescription(answer);
              currentSocket?.emit("webrtc-answer", {
                roomId: appointmentId,
                answer,
              });
              // Process queued ICE candidates
              pendingCandidatesRef.current.forEach(async (candidate) => {
                try {
                  await currentPc!.addIceCandidate(
                    new RTCIceCandidate(candidate),
                  );
                } catch (e) {
                  console.error("Error adding queued ice candidate:", e);
                }
              });
              pendingCandidatesRef.current = [];
            } catch (e) {
              console.error("Error handling offer:", e);
            }
          },
        );

        currentSocket.on(
          "webrtc-answer",
          async (data: { answer: RTCSessionDescriptionInit }) => {
            try {
              await currentPc!.setRemoteDescription(
                new RTCSessionDescription(data.answer),
              );
              // Process queued ICE candidates
              pendingCandidatesRef.current.forEach(async (candidate) => {
                try {
                  await currentPc!.addIceCandidate(
                    new RTCIceCandidate(candidate),
                  );
                } catch (e) {
                  console.error("Error adding queued ice candidate:", e);
                }
              });
              pendingCandidatesRef.current = [];
            } catch (e) {
              console.error("Error handling answer:", e);
            }
          },
        );

        currentSocket.on(
          "webrtc-ice-candidate",
          async (data: { candidate: RTCIceCandidateInit }) => {
            try {
              if (
                currentPc!.remoteDescription &&
                currentPc!.remoteDescription.type
              ) {
                await currentPc!.addIceCandidate(
                  new RTCIceCandidate(data.candidate),
                );
              } else {
                pendingCandidatesRef.current.push(data.candidate);
              }
            } catch (e) {
              console.error("Error adding ice candidate:", e);
            }
          },
        );

        currentSocket.on(
          "peer-toggled-media",
          (data: {
            senderId: string;
            isCameraOn?: boolean;
            isMuted?: boolean;
          }) => {
            if (data.isCameraOn !== undefined)
              setRemoteVideoEnabled(data.isCameraOn);
            if (data.isMuted !== undefined)
              setRemoteAudioEnabled(!data.isMuted);
          },
        );

        currentSocket.on("screen-share-stopped", () => {
          remoteScreenStreamIdRef.current = null;
          setRemoteScreenStream(null);
        });

        currentSocket.on(
          "screen-share-started",
          (data?: { streamId?: string }) => {
            if (data?.streamId) {
              remoteScreenStreamIdRef.current = data.streamId;
            }
          },
        );

        currentSocket.on(
          "chat-message",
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
              data.senderId !== userId
            ) {
              setUnreadCount((prev) => prev + 1);
              setChatNotification({
                senderName: data.senderName,
                text: data.text,
              });
            }
          },
        );

        currentSocket.on("user-left", () => {
          setToastMessage({ message: "A user left the call", type: "leave" });
          remoteStreamRef.current = null;
          remoteScreenStreamIdRef.current = null;
          setRemoteStream(null);
          setRemoteScreenStream(null);
          setRemoteVideoEnabled(true);
          setRemoteAudioEnabled(true);
        });

        currentSocket.on(
          "meeting-timer-sync",
          (data: { remainingSeconds: number; totalDurationSeconds: number }) => {
            setRemainingSeconds(data.remainingSeconds);
            if (data.totalDurationSeconds) {
              setTotalDurationSeconds(data.totalDurationSeconds);
            }
            if (data.remainingSeconds <= 0) {
              void stopAndUploadRecording();
              setIsMeetingEnded(true);
              setMeetingEndedMessage(
                "The scheduled duration for this meeting has ended.",
              );
              currentStream?.getTracks().forEach((track) => track.stop());
              if (localScreenStreamRef.current) {
                localScreenStreamRef.current
                  .getTracks()
                  .forEach((track) => track.stop());
              }
              currentPc?.close();
            }
          },
        );

        currentSocket.on(
          "meeting-ended",
          (data: { reason: string; message: string }) => {
            void stopAndUploadRecording();
            setIsMeetingEnded(true);
            setMeetingEndedMessage(
              data.message || "The scheduled duration for this meeting has ended.",
            );
            currentStream?.getTracks().forEach((track) => track.stop());
            if (localScreenStreamRef.current) {
              localScreenStreamRef.current
                .getTracks()
                .forEach((track) => track.stop());
            }
            currentPc?.close();
          },
        );

        // Finally, join room
        currentSocket.emit("join-room", appointmentId, userId);
      } catch (err) {
        console.error("Error accessing media devices.", err);
      }
    }

    init();

    return () => {
      void stopAndUploadRecording();
      currentStream?.getTracks().forEach((track) => track.stop());
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current
          .getTracks()
          .forEach((track) => track.stop());
        localScreenStreamRef.current = null;
      }
      isScreenSharingRef.current = false;
      remoteStreamRef.current = null;
      remoteScreenStreamIdRef.current = null;
      socketRef.current = null;
      currentPc?.close();
      currentSocket?.disconnect();
      if (
        audioContextRef.current &&
        audioContextRef.current.state !== "closed"
      ) {
        void audioContextRef.current.close().catch(() => { });
      }
    };
  }, [
    appointmentId,
    userId,
    backendUrl,
    selectedAudioInput,
    selectedVideoInput,
  ]); // Note: re-running on device change is handled separately below

  // Apply remote stream (re-runs when remoteScreenStream or pinnedView changes and remoteVideoRef remounts)
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, remoteScreenStream, pinnedView]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, pinnedView]);

  // Set audio output
  useEffect(() => {
    if (remoteVideoRef.current && selectedAudioOutput !== "default") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const videoEl = remoteVideoRef.current as any;
      if (typeof videoEl.setSinkId === "function") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        videoEl.setSinkId(selectedAudioOutput).catch((err: any) => {
          console.error("Failed to set audio output device", err);
        });
      }
    }
  }, [selectedAudioOutput, remoteStream, remoteScreenStream, pinnedView]);

  // Handle Device Change
  const handleDeviceChange = async (
    deviceId: string,
    kind: "audioinput" | "videoinput" | "audiooutput",
  ) => {
    if (kind === "audiooutput") {
      setSelectedAudioOutput(deviceId);
      return;
    }

    if (kind === "videoinput") setSelectedVideoInput(deviceId);
    if (kind === "audioinput") setSelectedAudioInput(deviceId);

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video:
          kind === "videoinput"
            ? { deviceId: { exact: deviceId } }
            : {
              deviceId:
                selectedVideoInput !== "default"
                  ? { exact: selectedVideoInput }
                  : undefined,
            },
        audio:
          kind === "audioinput"
            ? { deviceId: { exact: deviceId } }
            : {
              deviceId:
                selectedAudioInput !== "default"
                  ? { exact: selectedAudioInput }
                  : undefined,
            },
      });

      if (localStream) {
        localStream.getTracks().forEach((track) => {
          if (track.kind === "video" && kind === "videoinput") track.stop();
          if (track.kind === "audio" && kind === "audioinput") track.stop();
        });
      }

      setLocalStream((prev) => {
        if (!prev) return newStream;
        const tracks = [
          ...prev
            .getTracks()
            .filter(
              (t) => t.kind !== (kind === "videoinput" ? "video" : "audio"),
            ),
          ...newStream
            .getTracks()
            .filter(
              (t) => t.kind === (kind === "videoinput" ? "video" : "audio"),
            ),
        ];
        const combined = new MediaStream(tracks);
        if (localVideoRef.current) localVideoRef.current.srcObject = combined;
        return combined;
      });

      if (peerConnectionRef.current) {
        const senders = peerConnectionRef.current.getSenders();
        newStream.getTracks().forEach((track) => {
          const sender = senders.find((s) => s.track?.kind === track.kind);
          if (sender) sender.replaceTrack(track);
        });
      }
    } catch (err) {
      console.error("Error changing device", err);
    }
  };

  const toggleVideo = () => {
    if (localStream) {
      localStream.getVideoTracks().forEach((track) => {
        track.enabled = !isVideoEnabled;
      });
      setIsVideoEnabled(!isVideoEnabled);
      socket?.emit("toggle-media", {
        roomId: appointmentId,
        senderId: userId,
        isCameraOn: !isVideoEnabled,
      });
    }
  };

  const toggleAudio = () => {
    if (localStream) {
      localStream.getAudioTracks().forEach((track) => {
        track.enabled = !isAudioEnabled;
      });
      setIsAudioEnabled(!isAudioEnabled);
      socket?.emit("toggle-media", {
        roomId: appointmentId,
        senderId: userId,
        isMuted: isAudioEnabled,
      });
    }
  };

  const stopScreenShare = async () => {
    const pc = peerConnectionRef.current;
    const activeSocket = socketRef.current;

    if (screenSenderRef.current && pc) {
      try {
        pc.removeTrack(screenSenderRef.current);
      } catch (err) {
        console.warn("Failed to remove screen sender:", err);
      }
      screenSenderRef.current = null;
    }
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current
        .getTracks()
        .forEach((track) => track.stop());
      localScreenStreamRef.current = null;
    }

    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    setLocalScreenStream(null);
    activeSocket?.emit("screen-share-stopped", { roomId: appointmentId, userId });

    if (pc && pc.signalingState === "stable") {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        activeSocket?.emit("webrtc-offer", { roomId: appointmentId, offer });
      } catch (err) {
        console.error("Error renegotiating after stopping screen share:", err);
      }
    }
  };

  const toggleScreenShare = async () => {
    const pc = peerConnectionRef.current;
    if (!pc || isTogglingScreenShareRef.current) return;

    isTogglingScreenShareRef.current = true;
    try {
      if (isScreenSharingRef.current) {
        await stopScreenShare();
        return;
      }

      if (!navigator.mediaDevices?.getDisplayMedia) {
        setToastMessage({
          message: "Screen sharing is not supported in this browser.",
          type: "leave",
        });
        return;
      }

      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) {
        screenStream.getTracks().forEach((track) => track.stop());
        return;
      }

      localScreenStreamRef.current = screenStream;
      screenTrack.onended = () => {
        void stopScreenShare();
      };

      const sender = pc.addTrack(screenTrack, screenStream);
      screenSenderRef.current = sender;

      isScreenSharingRef.current = true;
      setIsScreenSharing(true);
      setLocalScreenStream(screenStream);

      const activeSocket = socketRef.current;
      activeSocket?.emit("screen-share-started", {
        roomId: appointmentId,
        userId,
        streamId: screenStream.id,
      });

      if (pc.signalingState === "stable") {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        activeSocket?.emit("webrtc-offer", { roomId: appointmentId, offer });
      }
    } catch (e) {
      console.error("Error toggling screen share:", e);
      const errName = e instanceof Error ? e.name : "";
      if (errName === "NotAllowedError") {
        setToastMessage({
          message: "Screen sharing permission was denied.",
          type: "leave",
        });
      } else if (errName !== "AbortError") {
        setToastMessage({
          message: "Unable to start screen sharing.",
          type: "leave",
        });
      }
    } finally {
      isTogglingScreenShareRef.current = false;
    }
  };

  const isViewAvailable = (
    view: "remote" | "local" | "remoteScreen" | "localScreen" | null,
  ) => {
    if (view === "remote") return Boolean(remoteStream);
    if (view === "local") return Boolean(localStream);
    if (view === "remoteScreen") return Boolean(remoteScreenStream);
    if (view === "localScreen") return Boolean(localScreenStream);
    return false;
  };

  useEffect(() => {
    if (pinnedView && !isViewAvailable(pinnedView)) {
      setPinnedView(null);
    }
    if (expandedView && !isViewAvailable(expandedView)) {
      setExpandedView(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteStream, localStream, remoteScreenStream, localScreenStream]);

  useEffect(() => {
    if (!expandedView) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpandedView(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expandedView]);

  const togglePinView = (
    view: "remote" | "local" | "remoteScreen" | "localScreen",
  ) => {
    setPinnedView((prev) => (prev === view ? null : view));
  };

  const activeMainView: "remote" | "local" | "remoteScreen" | "localScreen" | null =
    pinnedView && isViewAvailable(pinnedView)
      ? pinnedView
      : remoteScreenStream
        ? "remoteScreen"
        : remoteStream
          ? "remote"
          : null;

  const handleNotifyPeer = async () => {
    if (isNotifying) return;
    setIsNotifying(true);
    try {
      const token =
        window.localStorage.getItem("auth:token") ||
        window.localStorage.getItem("token");
      const response = await fetch(
        `${backendUrl}/api/v1/appointments/${appointmentId}/notify`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: "include",
        },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setToastMessage({
          message: data.message || "Failed to notify peer",
          type: "leave",
        });
      } else {
        setToastMessage({ message: "Notification sent", type: "join" });
      }
    } catch (error) {
      console.error("Error notifying peer:", error);
      setToastMessage({ message: "Failed to notify peer", type: "leave" });
    } finally {
      setIsNotifying(false);
    }
  };

  return (
    <div className="relative flex flex-1 flex-col lg:flex-row overflow-hidden bg-[#14181f] select-none">
      {/* External Meeting Fallback Overlay */}
      {(fallbackToExternalMeeting || externalMeetingLink) && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#070a0f]/95 p-6 backdrop-blur-md">
          {role === "EXPERT" ? (
            <Card className="w-full max-w-lg rounded-2xl border-white/10 bg-[#121824] text-white shadow-2xl text-center py-0">
              <CardContent className="p-8">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#44666C]/25 border border-[#7eb8aa]/25 p-2.5">
                  <img
                    src="/white-logo.png"
                    alt="MindCurePath"
                    draggable={false}
                    className="h-full w-full object-contain"
                  />
                </div>
                <h2 className="text-xl font-bold text-white mb-2">Session Meeting Link</h2>
                <p className="text-sm text-slate-400 mb-6">
                  Provide an external Google Meet link for your client. They will receive it immediately on this screen, via email, and push notification.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => window.open("https://meet.google.com/new", "_blank")}
                  className="mb-4 w-full rounded-xl bg-slate-800 py-5 text-sm font-semibold text-sky-400 hover:bg-slate-700"
                >
                  Create Google Meet
                </Button>
                <div className="flex gap-2">
                  <Input
                    type="url"
                    placeholder="Paste meeting URL (e.g. meet.google.com/xyz)"
                    value={externalInput}
                    onChange={(e) => setExternalInput(e.target.value)}
                    className="flex-1 h-11 rounded-xl border-white/10 bg-slate-900 px-4 text-sm text-white placeholder:text-slate-500 focus-visible:border-emerald-500 select-text"
                  />
                  <Button
                    type="button"
                    disabled={isSubmittingExternalLink || !externalInput.trim()}
                    onClick={async () => {
                      let url = externalInput.trim();
                      if (!url.startsWith("http://") && !url.startsWith("https://")) url = "https://" + url;
                      setIsSubmittingExternalLink(true);
                      try {
                        await postExternalMeetingLink(appointmentId, url, backendUrl);
                        setExternalMeetingLink(url);
                      } catch (err: any) {
                        alert(err.message || "Failed to save link");
                      } finally {
                        setIsSubmittingExternalLink(false);
                      }
                    }}
                    className="h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-500"
                  >
                    {isSubmittingExternalLink ? "Sending..." : "Send Link"}
                  </Button>
                </div>
                {externalMeetingLink && (
                  <div className="mt-5 text-sm text-emerald-400">
                    Active link:{" "}
                    <a href={externalMeetingLink} target="_blank" rel="noreferrer" className="underline text-sky-400">
                      {externalMeetingLink}
                    </a>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="w-full max-w-lg rounded-2xl border-white/10 bg-[#121824] text-white shadow-2xl text-center py-0">
              <CardContent className="p-8">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#44666C]/25 border border-[#7eb8aa]/25 p-2.5">
                  <img
                    src="/white-logo.png"
                    alt="MindCurePath"
                    draggable={false}
                    className="h-full w-full object-contain"
                  />
                </div>
                <h2 className="text-xl font-bold text-white mb-2">
                  {externalMeetingLink ? "Your Meeting Link is Ready" : "Preparing Your Meeting"}
                </h2>
                <p className="text-sm text-slate-400 mb-6">
                  {externalMeetingLink
                    ? "Your expert has provided the meeting link for your consultation. Click below to join."
                    : "Your expert is setting up the meeting link. It will appear here shortly and has also been emailed to you."}
                </p>
                {externalMeetingLink ? (
                  <Button
                    asChild
                    className="w-full h-11 rounded-xl bg-emerald-600 text-base font-semibold text-white hover:bg-emerald-500 shadow-lg"
                  >
                    <a href={externalMeetingLink} target="_blank" rel="noreferrer">
                      Join Meeting Now
                    </a>
                  </Button>
                ) : (
                  <div className="py-4 text-sm text-slate-500">Waiting for expert...</div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <Badge
          className={`absolute top-14 left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full text-sm font-medium text-white shadow-lg border-0 ${toastMessage.type === "join" ? "bg-emerald-500" : "bg-red-500"}`}
        >
          {toastMessage.message}
        </Badge>
      )}

      {/* Backend Meeting Duration Timer */}
      {remainingSeconds !== null && (
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              className={`absolute top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold backdrop-blur-md border shadow-lg transition-all ${remainingSeconds <= 60
                ? "bg-red-500/30 text-red-200 border-red-500/50"
                : remainingSeconds <= 300
                  ? "bg-amber-500/30 text-amber-200 border-amber-500/50"
                  : "bg-[#121a24]/90 text-stone-200 border-white/15"
                }`}
            >
              <Clock className="w-4 h-4 text-[#7eb8aa]" />
              <span className="font-mono text-sm tracking-wide">
                {formatMeetingTimer(remainingSeconds)}
              </span>
              {remainingSeconds <= 300 && remainingSeconds > 0 && (
                <span className="text-[10px] uppercase font-bold text-amber-400 ml-1">
                  (Ending soon)
                </span>
              )}
            </div>
          </TooltipTrigger>
          <TooltipContent className="dark z-[300]">
            {totalDurationSeconds
              ? `Session time remaining (Total duration: ${Math.round(totalDurationSeconds / 60)}m)`
              : "Session time remaining"}
          </TooltipContent>
        </Tooltip>
      )}

      {/* Screen Sharing Indicator */}
      {isScreenSharing && (
        <Badge className="absolute top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full text-sm font-medium text-white shadow-lg bg-blue-500/90 backdrop-blur-sm border border-blue-400/30 gap-2">
          <MonitorUp className="w-4 h-4" />
          You are sharing your screen
        </Badge>
      )}

      {/* Bottom Chat Notification (Mobile) */}
      {chatNotification && (
        <Card
          className="absolute bottom-24 left-4 right-4 lg:hidden z-40 bg-[#121a24] border-[#44666C] rounded-xl p-4 shadow-2xl cursor-pointer py-0"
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
              {unreadCount > 1 && (
                <span className="absolute -top-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Keep remote audio playing if remote camera/screen is not rendered in main stage or PIP */}
      {remoteStream &&
        activeMainView !== "remote" &&
        activeMainView !== "remoteScreen" && (
          <audio
            autoPlay
            playsInline
            className="hidden"
            ref={(el) => {
              if (el && el.srcObject !== remoteStream) {
                el.srcObject = remoteStream;
              }
            }}
          />
        )}

      {/* Video Area (70%) */}
      <div className="relative flex flex-col flex-1 lg:w-[70%] h-full shrink-0 p-2 sm:p-3 lg:p-4">
        {/* Remote Video Container */}
        <div className="flex-1 flex items-center justify-center relative w-full h-full">
          <div
            ref={remoteContainerRef}
            onDoubleClick={() => {
              if (activeMainView) setExpandedView(activeMainView);
            }}
            className="group relative bg-[#1a1f28] border border-white/[0.08] rounded-2xl sm:rounded-3xl overflow-hidden w-full h-full shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
          >
            {activeMainView === "remoteScreen" && remoteScreenStream ? (
              <video
                autoPlay
                playsInline
                className="w-full h-full object-contain bg-[#11151c]"
                ref={(el) => {
                  if (el && el.srcObject !== remoteScreenStream) {
                    el.srcObject = remoteScreenStream;
                  }
                }}
              />
            ) : activeMainView === "localScreen" && localScreenStream ? (
              <video
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain bg-[#11151c]"
                ref={(el) => {
                  if (el && el.srcObject !== localScreenStream) {
                    el.srcObject = localScreenStream;
                  }
                }}
              />
            ) : activeMainView === "local" && localStream ? (
              <>
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain bg-[#11151c] mirror"
                  style={{ transform: "scaleX(-1)" }}
                />
                {!isVideoEnabled && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#181d26]">
                    <div className="flex flex-col items-center gap-3">
                      <Avatar className="h-20 w-20 ring-1 ring-white/15">
                        {localParticipantImage ? (
                          <AvatarImage
                            src={localParticipantImage}
                            alt={localParticipantName}
                            draggable={false}
                          />
                        ) : null}
                        <AvatarFallback className="bg-[#44666C]/35 text-2xl font-semibold text-[#9ad0c2]">
                          {localParticipantName.charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <p className="text-sm font-medium text-white">
                        {localParticipantName} (You)
                      </p>
                      <p className="text-xs text-slate-400 flex items-center gap-1.5">
                        <VideoOff className="h-3.5 w-3.5" />
                        Camera off
                      </p>
                    </div>
                  </div>
                )}
              </>
            ) : activeMainView === "remote" && remoteStream ? (
              <>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className={`w-full h-full object-contain bg-[#11151c] ${!remoteVideoEnabled ? "opacity-0" : "opacity-100"}`}
                />
                {!remoteVideoEnabled && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#181d26]">
                    <div className="flex flex-col items-center gap-3">
                      <Avatar className="h-20 w-20 ring-1 ring-white/15">
                        {remoteParticipantImage ? (
                          <AvatarImage
                            src={remoteParticipantImage}
                            alt={remoteParticipantName}
                            draggable={false}
                          />
                        ) : null}
                        <AvatarFallback className="bg-[#44666C]/35 text-2xl font-semibold text-[#9ad0c2]">
                          {remoteParticipantName.charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <p className="text-sm font-medium text-white">
                        {remoteParticipantName}
                      </p>
                      <p className="text-xs text-slate-400 flex items-center gap-1.5">
                        <VideoOff className="h-3.5 w-3.5" />
                        Camera off
                      </p>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex w-full h-full items-center justify-center flex-col gap-3.5 text-slate-400 px-6 text-center bg-[#181d26]">
                <div className="w-16 h-16 rounded-2xl bg-[#44666C]/20 border border-[#7eb8aa]/20 p-3 flex items-center justify-center">
                  <img
                    src="/white-logo.png"
                    alt="MindCurePath"
                    draggable={false}
                    className="h-full w-full object-contain opacity-85"
                  />
                </div>
                <p className="text-slate-200 font-medium text-sm sm:text-base">
                  Waiting for the other person to join...
                </p>
                <Button
                  type="button"
                  onClick={handleNotifyPeer}
                  disabled={isNotifying}
                  className="mt-1 px-6 py-5 rounded-full bg-[#44666C] hover:bg-[#385960] text-white font-medium gap-2 shadow-lg shadow-[#44666C]/25"
                >
                  <Bell className="w-4 h-4" />
                  {isNotifying ? "Notifying..." : "Notify them to join"}
                </Button>
              </div>
            )}

            {activeMainView && (
              <>
                <div className="pointer-events-none absolute top-3.5 left-4 z-10 flex items-center gap-2">
                  <span className="rounded-full bg-black/55 backdrop-blur-md px-3 py-1 text-xs sm:text-sm font-medium text-white shadow">
                    {activeMainView === "remoteScreen"
                      ? `${remoteParticipantName}'s screen`
                      : activeMainView === "localScreen"
                        ? "Your screen"
                        : activeMainView === "local"
                          ? `${localParticipantName} (You)`
                          : remoteParticipantName}
                  </span>
                  {pinnedView === activeMainView && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/90 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow">
                      <Pin className="h-3 w-3" />
                      Pinned
                    </span>
                  )}
                </div>

                <div className="absolute top-3.5 right-4 z-20 flex items-center gap-1.5">
                  {remoteStream &&
                    activeMainView === "remote" &&
                    !remoteAudioEnabled && (
                      <div className="flex items-center justify-center h-8 w-8 rounded-full bg-[#d93025]/90 backdrop-blur-md shadow-md">
                        <MicOff className="h-4 w-4 text-white" />
                      </div>
                    )}
                  <button
                    type="button"
                    onClick={() => togglePinView(activeMainView)}
                    title={
                      pinnedView === activeMainView ? "Unpin" : "Pin to stage"
                    }
                    aria-label={
                      pinnedView === activeMainView ? "Unpin" : "Pin to stage"
                    }
                    className={`flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-md border transition-colors ${
                      pinnedView === activeMainView
                        ? "bg-sky-500/90 border-sky-300/40 text-white"
                        : "bg-black/55 border-white/15 text-white/90 hover:bg-black/80"
                    }`}
                  >
                    {pinnedView === activeMainView ? (
                      <PinOff className="h-4 w-4" />
                    ) : (
                      <Pin className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedView(activeMainView)}
                    title="Expand"
                    aria-label="Expand"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white/90 hover:bg-black/80 transition-colors"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}

            {/* Local Video PIP (hidden when local camera is already pinned to main stage) */}
            {activeMainView !== "local" && (
              <div
                onDoubleClick={() => setExpandedView("local")}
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
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain bg-[#11151c] mirror"
                  style={{ transform: "scaleX(-1)" }}
                />
                {!isVideoEnabled && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#181d26]/95">
                    <VideoOff className="w-5 h-5 sm:w-7 sm:h-7 text-slate-400" />
                  </div>
                )}
                <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePinView("local");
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
                      setExpandedView("local");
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

            {/* Remote Camera PIP (shown when remote screen share or local camera is on the main stage) */}
            {remoteStream &&
              (activeMainView === "remoteScreen" ||
                activeMainView === "local" ||
                activeMainView === "localScreen") && (
                <div
                  onDoubleClick={() => setExpandedView("remote")}
                  className="group absolute z-30 w-28 sm:w-44 aspect-video rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-[#181d26]/90 top-14 left-4"
                >
                  <video
                    autoPlay
                    playsInline
                    className={`w-full h-full object-contain bg-[#11151c] ${!remoteVideoEnabled ? "opacity-0" : "opacity-100"}`}
                    ref={(el) => {
                      if (el && el.srcObject !== remoteStream) {
                        el.srcObject = remoteStream;
                      }
                    }}
                  />
                  {!remoteVideoEnabled && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#181d26]/95">
                      <VideoOff className="w-5 h-5 sm:w-6 sm:h-6 text-slate-400" />
                    </div>
                  )}
                  <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => togglePinView("remote")}
                      title="Pin remote video"
                      aria-label="Pin remote video"
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
                    >
                      <Pin className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedView("remote")}
                      title="Expand remote video"
                      aria-label="Expand remote video"
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
                    >
                      <Maximize2 className="h-3 w-3" />
                    </button>
                  </div>
                  <span className="pointer-events-none absolute bottom-1 left-2 truncate max-w-[85%] text-[10px] font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    {remoteParticipantName}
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
                    onClick={toggleAudio}
                    aria-label={isAudioEnabled ? "Mute Microphone" : "Unmute Microphone"}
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
                    onClick={toggleVideo}
                    aria-label={isVideoEnabled ? "Turn Camera Off" : "Turn Camera On"}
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
                      onClick={toggleScreenShare}
                      aria-label={isScreenSharing ? "Stop Screen Share" : "Share Screen"}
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
                    aria-label="Device Settings"
                    className="h-10 w-10 sm:h-11 sm:w-11 rounded-full bg-white/15 text-white hover:bg-white/25 hover:text-white shrink-0 transition-all duration-150"
                  >
                    <SlidersHorizontal className="h-4 w-4 sm:h-5 sm:w-5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="dark z-[300]">
                  Device Settings
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={handleNotifyPeer}
                    disabled={isNotifying}
                    aria-label="Notify Peer"
                    className={`h-10 w-10 sm:h-11 sm:w-11 rounded-full shrink-0 transition-all duration-150 ${
                      isNotifying
                        ? "bg-white/10 text-slate-400"
                        : "bg-white/15 text-white hover:bg-amber-500/25 hover:text-amber-300"
                    }`}
                  >
                    <Bell
                      className={`h-4 w-4 sm:h-5 sm:w-5 ${isNotifying ? "opacity-50" : ""}`}
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="dark z-[300]">
                  Notify Peer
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
      </div>

      {/* Side Panel (Participants & Chat) - 30% */}
      <div
        className={`absolute inset-0 z-50 lg:static flex flex-col w-full lg:w-[30%] bg-[#181c24] lg:border-l border-white/[0.08] transition-transform duration-300 lg:translate-y-0 ${showMobileChat ? "translate-y-0" : "translate-y-full"}`}
      >
        {/* Mobile Header with Close Button */}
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
              <span>Participants (2)</span>
            </button>
          </div>
        </div>

        {/* Participants Tab */}
        {sidebarTab === "participants" ? (
          <div className="flex flex-1 min-h-0 flex-col p-4 bg-[#181c24] overflow-y-auto">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Participants (2)
            </h2>
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar className="h-8 w-8 shrink-0">
                    {localParticipantImage ? (
                      <AvatarImage
                        src={localParticipantImage}
                        alt={localParticipantName}
                        draggable={false}
                      />
                    ) : null}
                    <AvatarFallback className="bg-[#44666C] text-white text-sm font-medium">
                      {localParticipantName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {localParticipantName}{" "}
                      <span className="text-slate-400 text-xs ml-1">(You)</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {localScreenStream && (
                    <button
                      type="button"
                      onClick={() => togglePinView("localScreen")}
                      title={
                        pinnedView === "localScreen"
                          ? "Unpin your screen share"
                          : "Pin your screen share"
                      }
                      className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                        pinnedView === "localScreen"
                          ? "bg-sky-500/80 border-sky-400/50 text-white"
                          : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      <MonitorUp className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {localStream && (
                    <>
                      <button
                        type="button"
                        onClick={() => togglePinView("local")}
                        title={
                          pinnedView === "local" ? "Unpin video" : "Pin video"
                        }
                        className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                          pinnedView === "local"
                            ? "bg-sky-500/80 border-sky-400/50 text-white"
                            : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                        }`}
                      >
                        {pinnedView === "local" ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedView(
                            localScreenStream ? "localScreen" : "local",
                          )
                        }
                        title="Expand"
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06] border border-white/10 text-slate-300 hover:bg-white/15 hover:text-white transition-colors"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {isAudioEnabled ? (
                    <Mic className="w-4 h-4 text-[#7eb8aa]" />
                  ) : (
                    <MicOff className="w-4 h-4 text-red-400" />
                  )}
                  {!isVideoEnabled ? (
                    <VideoOff className="w-4 h-4 text-red-400" />
                  ) : (
                    <Video className="w-4 h-4 text-[#7eb8aa]" />
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar className="h-8 w-8 shrink-0">
                    {remoteParticipantImage ? (
                      <AvatarImage
                        src={remoteParticipantImage}
                        alt={remoteParticipantName}
                        draggable={false}
                      />
                    ) : null}
                    <AvatarFallback className="bg-[#2d4a52] text-white text-sm font-medium">
                      {remoteParticipantName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <span className="truncate text-sm font-medium text-stone-200 block">
                      {remoteParticipantName}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {remoteScreenStream && (
                    <button
                      type="button"
                      onClick={() => togglePinView("remoteScreen")}
                      title={
                        pinnedView === "remoteScreen"
                          ? "Unpin screen share"
                          : "Pin screen share"
                      }
                      className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                        pinnedView === "remoteScreen"
                          ? "bg-sky-500/80 border-sky-400/50 text-white"
                          : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      <MonitorUp className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {remoteStream && (
                    <>
                      <button
                        type="button"
                        onClick={() => togglePinView("remote")}
                        title={
                          pinnedView === "remote" ? "Unpin video" : "Pin video"
                        }
                        className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                          pinnedView === "remote"
                            ? "bg-sky-500/80 border-sky-400/50 text-white"
                            : "bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/15 hover:text-white"
                        }`}
                      >
                        {pinnedView === "remote" ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedView(
                            remoteScreenStream ? "remoteScreen" : "remote",
                          )
                        }
                        title="Expand"
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06] border border-white/10 text-slate-300 hover:bg-white/15 hover:text-white transition-colors"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {remoteAudioEnabled ? (
                    <Mic className="w-4 h-4 text-[#7eb8aa]" />
                  ) : (
                    <MicOff className="w-4 h-4 text-red-400" />
                  )}
                  {remoteVideoEnabled ? (
                    <Video className="w-4 h-4 text-[#7eb8aa]" />
                  ) : (
                    <VideoOff className="w-4 h-4 text-red-400" />
                  )}
                </div>
              </div>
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
                    const isMe = msg.senderId === userId;
                    return (
                      <div
                        key={idx}
                        className={`flex flex-col ${isMe ? "items-end" : "items-start"} max-w-full`}
                      >
                        <span className="text-[10px] text-slate-500 mb-0.5 px-1">
                          {msg.senderName}
                        </span>
                        <div
                          className={`px-3.5 py-2 rounded-2xl max-w-[90%] text-sm break-words ${isMe ? "bg-[#44666C] text-white rounded-br-sm" : "bg-white/[0.08] text-stone-200 rounded-bl-sm"}`}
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
              <form
                onSubmit={sendMessage}
                className="flex items-end gap-2 relative"
              >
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
      {expandedView && isViewAvailable(expandedView) && (
        <div className="absolute inset-0 z-[120] flex flex-col bg-[#0d1117]">
          <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white shadow-lg">
              {expandedView === "remoteScreen" || expandedView === "localScreen" ? (
                <MonitorUp className="h-4 w-4 text-[#7eb8aa]" />
              ) : (
                <Video className="h-4 w-4 text-[#7eb8aa]" />
              )}
              <span>
                {expandedView === "remoteScreen"
                  ? `${remoteParticipantName}'s screen`
                  : expandedView === "localScreen"
                    ? "Your screen"
                    : expandedView === "local"
                      ? `${localParticipantName} (You)`
                      : remoteParticipantName}
              </span>
              {pinnedView === expandedView && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/85 px-2 py-0.5 text-[10px] font-semibold">
                  <Pin className="h-2.5 w-2.5" />
                  Pinned
                </span>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => togglePinView(expandedView)}
                className={`rounded-full border px-3.5 text-xs font-medium backdrop-blur-md ${
                  pinnedView === expandedView
                    ? "bg-sky-500/90 border-sky-300/40 text-white hover:bg-sky-600"
                    : "bg-black/65 border-white/15 text-white hover:bg-black/80"
                }`}
              >
                {pinnedView === expandedView ? (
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
                onClick={() => setExpandedView(null)}
                className="rounded-full border-white/15 bg-black/65 text-white hover:bg-black/80 backdrop-blur-md px-3.5 text-xs font-medium"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Collapse
              </Button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center p-2 sm:p-4 min-h-0">
            {expandedView === "remoteScreen" && remoteScreenStream ? (
              <video
                autoPlay
                playsInline
                className="w-full h-full object-contain rounded-2xl"
                ref={(el) => {
                  if (el && el.srcObject !== remoteScreenStream) {
                    el.srcObject = remoteScreenStream;
                  }
                }}
              />
            ) : expandedView === "localScreen" && localScreenStream ? (
              <video
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain rounded-2xl"
                ref={(el) => {
                  if (el && el.srcObject !== localScreenStream) {
                    el.srcObject = localScreenStream;
                  }
                }}
              />
            ) : expandedView === "local" && localStream ? (
              isVideoEnabled ? (
                <video
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain rounded-2xl"
                  style={{ transform: "scaleX(-1)" }}
                  ref={(el) => {
                    if (el && el.srcObject !== localStream) {
                      el.srcObject = localStream;
                    }
                  }}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 text-slate-300">
                  <VideoOff className="h-12 w-12 text-slate-400" />
                  <p className="text-sm text-slate-400">Camera off</p>
                </div>
              )
            ) : remoteStream ? (
              remoteVideoEnabled ? (
                <video
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain rounded-2xl"
                  ref={(el) => {
                    if (el && el.srcObject !== remoteStream) {
                      el.srcObject = remoteStream;
                    }
                  }}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 text-slate-300">
                  <VideoOff className="h-12 w-12 text-slate-400" />
                  <p className="text-sm text-slate-400">Camera off</p>
                </div>
              )
            ) : null}
          </div>

          <div className="pb-5 flex justify-center">
            <div className="flex items-center gap-2 rounded-full bg-[#141820]/80 p-2 backdrop-blur-2xl border border-white/15 shadow-2xl">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={toggleAudio}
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
                onClick={toggleVideo}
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
                  onClick={toggleScreenShare}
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
                onClick={() => setExpandedView(null)}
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
              onClick={async () => {
                setShowLeaveConfirm(false);
                await stopAndUploadRecording();
                onLeave();
              }}
              className="flex-1 rounded-xl bg-red-500 text-white hover:bg-red-600"
            >
              Leave Meeting
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Settings Modal */}
      {showSettings && (
        <DeviceSettingsModal
          onClose={() => setShowSettings(false)}
          onDeviceChange={handleDeviceChange}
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
              Meeting Ended
            </DialogTitle>
            <DialogDescription className="text-sm text-stone-400 leading-relaxed">
              {meetingEndedMessage ||
                "The scheduled duration for this meeting has ended."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center pt-2">
            <Button
              type="button"
              onClick={async () => {
                await stopAndUploadRecording();
                onLeave();
              }}
              className="w-full h-10 rounded-xl bg-[#44666C] text-sm font-semibold text-white hover:bg-[#365a62]"
            >
              Return to Dashboard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Session Audio Recording Consent Modal */}
      <Dialog open={showConsentModal}>
        <DialogContent
          showCloseButton={false}
          className="dark z-[350] max-w-md rounded-2xl border-white/10 bg-[#0c1219] p-6 text-white text-center"
        >
          <DialogHeader className="items-center text-center">
            <img
              src="/white-logo.png"
              alt="MindCurePath"
              draggable={false}
              className="h-7 w-auto object-contain mb-1"
            />
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-500/15 ring-1 ring-teal-500/30 mb-1">
              <Mic className="h-7 w-7 text-teal-400" />
            </div>
            <DialogTitle className="text-lg font-semibold text-white tracking-tight">
              Session Audio Recording
            </DialogTitle>
            <DialogDescription className="text-sm text-stone-300 leading-relaxed">
              We&apos;d like to record this session to ensure accurate counselling reports and provide better follow-up care. Your consent is appreciated.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row gap-3 pt-2 sm:justify-stretch">
            <Button
              type="button"
              variant="outline"
              onClick={handleDisagreeConsent}
              className="flex-1 h-10 rounded-xl border-white/10 bg-white/5 text-sm font-medium text-stone-300 hover:bg-white/10 hover:text-white"
            >
              Disagree
            </Button>
            <Button
              type="button"
              onClick={handleAgreeConsent}
              className="flex-1 h-10 rounded-xl bg-[#44666C] hover:bg-[#365a62] text-sm font-semibold text-white shadow-sm"
            >
              Agree & Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
