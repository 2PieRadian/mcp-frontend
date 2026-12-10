import {
  Check,
  Clock,
  Copy,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Send,
  SlidersHorizontal,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { DeviceSettingsModal } from "./DeviceSettingsModal";
import { getInstantMeetingTurnCredentials } from "../lib/api";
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

interface InstantPeerInfo {
  participantId: string;
  name: string;
  avatarUrl?: string | null;
  cameraOn: boolean;
  micOn: boolean;
}

interface InstantWebRTCSessionProps {
  roomCode: string;
  meetingTitle: string;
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
}

export function InstantWebRTCSession({
  roomCode,
  meetingTitle,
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
}: InstantWebRTCSessionProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] =
    useState<MediaStream | null>(null);
  const [remotePeer, setRemotePeer] = useState<InstantPeerInfo | null>(null);

  const [isVideoEnabled, setIsVideoEnabled] = useState(initialVideoEnabled);
  const [isAudioEnabled, setIsAudioEnabled] = useState(initialAudioEnabled);
  const [remoteVideoEnabled, setRemoteVideoEnabled] = useState(true);
  const [remoteAudioEnabled, setRemoteAudioEnabled] = useState(true);

  const [showSettings, setShowSettings] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<{
    message: string;
    type: "join" | "leave";
  } | null>(null);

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

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenSenderRef = useRef<RTCRtpSender | null>(null);
  const remoteScreenStreamIdRef = useRef<string | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ]);

  const [pipPos, setPipPos] = useState({ x: 16, y: 16 });
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });

  const formatTimer = (totalSecs: number) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  useEffect(() => {
    if (toastMessage) {
      const t = setTimeout(() => setToastMessage(null), 3200);
      return () => clearTimeout(t);
    }
  }, [toastMessage]);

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

  // Track elapsed duration while connected or waiting in call
  useEffect(() => {
    if (isMeetingEnded) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isMeetingEnded]);

  useEffect(() => {
    let active = true;
    let currentSocket: Socket | null = null;

    const setupPeerConnection = (
      sock: Socket,
      stream: MediaStream | null,
      iceServers: RTCIceServer[],
    ): RTCPeerConnection => {
      if (peerConnectionRef.current) {
        try {
          peerConnectionRef.current.close();
        } catch {
          // ignore
        }
      }
      pendingCandidatesRef.current = [];
      screenSenderRef.current = null;

      const pc = new RTCPeerConnection({ iceServers });
      peerConnectionRef.current = pc;

      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      if (localScreenStreamRef.current) {
        const screenTrack = localScreenStreamRef.current.getVideoTracks()[0];
        if (screenTrack) {
          screenSenderRef.current = pc.addTrack(
            screenTrack,
            localScreenStreamRef.current,
          );
        }
      }

      pc.ontrack = (event) => {
        const incomingStream = event.streams[0];
        const track = event.track;
        if (!incomingStream) return;

        if (track.kind === "video") {
          track.addEventListener("mute", () => setRemoteVideoEnabled(false));
          track.addEventListener("unmute", () => setRemoteVideoEnabled(true));
        } else if (track.kind === "audio") {
          track.addEventListener("mute", () => setRemoteAudioEnabled(false));
          track.addEventListener("unmute", () => setRemoteAudioEnabled(true));
        }

        if (
          remoteScreenStreamIdRef.current &&
          incomingStream.id === remoteScreenStreamIdRef.current
        ) {
          setRemoteScreenStream(incomingStream);
          return;
        }

        setRemoteStream((prev) => {
          if (!prev) return incomingStream;
          if (prev.id !== incomingStream.id) {
            setRemoteScreenStream(incomingStream);
            return prev;
          }
          return incomingStream;
        });
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sock.emit("instant-webrtc-ice-candidate", {
            roomCode,
            candidate: event.candidate,
            senderId: participantId,
          });
        }
      };

      return pc;
    };

    async function acquireInitialMedia(): Promise<MediaStream | null> {
      const videoConstraint =
        selectedVideoInput !== "default"
          ? { deviceId: { exact: selectedVideoInput } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } };
      const audioConstraint =
        selectedAudioInput !== "default"
          ? { deviceId: { exact: selectedAudioInput } }
          : true;

      try {
        return await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: audioConstraint,
        });
      } catch {
        // Fallback to audio-only if camera is unavailable/denied
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: audioConstraint,
          });
          setIsVideoEnabled(false);
          setMediaWarning(
            "Camera unavailable. Joined with microphone only.",
          );
          return audioOnly;
        } catch {
          setIsVideoEnabled(false);
          setIsAudioEnabled(false);
          setMediaWarning(
            "Camera and microphone access unavailable. You can still view and chat.",
          );
          return null;
        }
      }
    }

    async function init() {
      const stream = await acquireInitialMedia();
      if (!active) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (stream) {
        stream.getVideoTracks().forEach((t) => {
          t.enabled = initialVideoEnabled;
        });
        stream.getAudioTracks().forEach((t) => {
          t.enabled = initialAudioEnabled;
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      }

      const { iceServers } = await getInstantMeetingTurnCredentials(
        roomCode,
        backendUrl,
      );
      if (!active) return;
      iceServersRef.current = iceServers;

      currentSocket = io(backendUrl, { transports: ["websocket"] });
      setSocket(currentSocket);

      let pc = setupPeerConnection(currentSocket, stream, iceServers);

      currentSocket.on(
        "instant-room-state",
        (data: {
          peers?: InstantPeerInfo[];
          remainingSeconds?: number | null;
          totalDurationSeconds?: number | null;
        }) => {
          const peer = data?.peers?.[0] ?? null;
          if (peer) {
            setRemotePeer(peer);
            setRemoteVideoEnabled(peer.cameraOn);
            setRemoteAudioEnabled(peer.micOn);
          }
          if (typeof data?.remainingSeconds === "number") {
            setRemainingSeconds(data.remainingSeconds);
          }
          if (typeof data?.totalDurationSeconds === "number") {
            setTotalDurationSeconds(data.totalDurationSeconds);
          }
        },
      );

      currentSocket.on(
        "instant-peer-joined",
        async (peer: InstantPeerInfo) => {
          setRemotePeer(peer);
          setRemoteVideoEnabled(peer.cameraOn);
          setRemoteAudioEnabled(peer.micOn);
          setToastMessage({
            message: `${peer.name} joined the session`,
            type: "join",
          });

          try {
            if (!peerConnectionRef.current || peerConnectionRef.current.signalingState === "closed") {
              pc = setupPeerConnection(
                currentSocket!,
                localStreamRef.current,
                iceServersRef.current,
              );
            }
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            currentSocket?.emit("instant-webrtc-offer", {
              roomCode,
              offer,
              senderId: participantId,
            });
          } catch (err) {
            console.error("Error creating instant offer:", err);
          }
        },
      );

      currentSocket.on(
        "instant-webrtc-offer",
        async (data: { offer: RTCSessionDescriptionInit }) => {
          try {
            if (!peerConnectionRef.current || peerConnectionRef.current.signalingState === "closed") {
              pc = setupPeerConnection(
                currentSocket!,
                localStreamRef.current,
                iceServersRef.current,
              );
            }
            await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            currentSocket?.emit("instant-webrtc-answer", {
              roomCode,
              answer,
              senderId: participantId,
            });

            for (const candidate of pendingCandidatesRef.current) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              } catch (e) {
                console.error("Error adding queued candidate:", e);
              }
            }
            pendingCandidatesRef.current = [];
          } catch (err) {
            console.error("Error handling instant offer:", err);
          }
        },
      );

      currentSocket.on(
        "instant-webrtc-answer",
        async (data: { answer: RTCSessionDescriptionInit }) => {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
            for (const candidate of pendingCandidatesRef.current) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              } catch (e) {
                console.error("Error adding queued candidate:", e);
              }
            }
            pendingCandidatesRef.current = [];
          } catch (err) {
            console.error("Error handling instant answer:", err);
          }
        },
      );

      currentSocket.on(
        "instant-webrtc-ice-candidate",
        async (data: { candidate: RTCIceCandidateInit }) => {
          try {
            if (pc.remoteDescription && pc.remoteDescription.type) {
              await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
            } else {
              pendingCandidatesRef.current.push(data.candidate);
            }
          } catch (err) {
            console.error("Error adding ICE candidate:", err);
          }
        },
      );

      currentSocket.on(
        "instant-peer-toggled-media",
        (data: { isCameraOn?: boolean; isMuted?: boolean }) => {
          if (typeof data.isCameraOn === "boolean") {
            setRemoteVideoEnabled(data.isCameraOn);
          }
          if (typeof data.isMuted === "boolean") {
            setRemoteAudioEnabled(!data.isMuted);
          }
        },
      );

      currentSocket.on(
        "instant-screen-share-started",
        (data: { streamId?: string }) => {
          if (data?.streamId) {
            remoteScreenStreamIdRef.current = data.streamId;
          }
        },
      );

      currentSocket.on("instant-screen-share-stopped", () => {
        remoteScreenStreamIdRef.current = null;
        setRemoteScreenStream(null);
      });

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
        "instant-peer-left",
        (data: { name?: string }) => {
          setToastMessage({
            message: `${data?.name || "Participant"} left the call`,
            type: "leave",
          });
          setRemotePeer(null);
          setRemoteStream(null);
          setRemoteScreenStream(null);
          remoteScreenStreamIdRef.current = null;
          setRemoteVideoEnabled(true);
          setRemoteAudioEnabled(true);

          if (currentSocket) {
            pc = setupPeerConnection(
              currentSocket,
              localStreamRef.current,
              iceServersRef.current,
            );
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
        "instant-meeting-ended",
        (data: { message?: string }) => {
          setIsMeetingEnded(true);
          setMeetingEndedMessage(
            data?.message || "This 1:1 video session has ended.",
          );
          localStreamRef.current?.getTracks().forEach((t) => t.stop());
          localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
          peerConnectionRef.current?.close();
        },
      );

      currentSocket.on("instant-room-full", (data: { message?: string }) => {
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
        peerConnectionRef.current?.close();
        onRoomFull(
          data?.message ||
            "This 1:1 session already has 2 participants connected.",
        );
      });

      currentSocket.on(
        "instant-room-error",
        (data: { reason?: string; message?: string }) => {
          localStreamRef.current?.getTracks().forEach((t) => t.stop());
          localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
          peerConnectionRef.current?.close();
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
        cameraOn: stream ? initialVideoEnabled && stream.getVideoTracks().length > 0 : false,
        micOn: stream ? initialAudioEnabled && stream.getAudioTracks().length > 0 : false,
      });
    }

    void init();

    return () => {
      active = false;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
      peerConnectionRef.current?.close();
      currentSocket?.emit("leave-instant-room");
      currentSocket?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, participantId, backendUrl]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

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
  }, [selectedAudioOutput, remoteStream]);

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
            : selectedVideoInput !== "default"
              ? { deviceId: { exact: selectedVideoInput } }
              : true,
        audio:
          kind === "audioinput"
            ? { deviceId: { exact: deviceId } }
            : selectedAudioInput !== "default"
              ? { deviceId: { exact: selectedAudioInput } }
              : true,
      });

      const oldStream = localStreamRef.current;
      if (oldStream) {
        oldStream.getTracks().forEach((track) => {
          if (track.kind === "video" && kind === "videoinput") track.stop();
          if (track.kind === "audio" && kind === "audioinput") track.stop();
        });
      }

      const nextVideoTracks =
        kind === "videoinput"
          ? newStream.getVideoTracks()
          : oldStream?.getVideoTracks() || [];
      const nextAudioTracks =
        kind === "audioinput"
          ? newStream.getAudioTracks()
          : oldStream?.getAudioTracks() || [];

      if (kind !== "videoinput") {
        newStream.getVideoTracks().forEach((t) => t.stop());
      }
      if (kind !== "audioinput") {
        newStream.getAudioTracks().forEach((t) => t.stop());
      }

      nextVideoTracks.forEach((t) => {
        t.enabled = isVideoEnabled;
      });
      nextAudioTracks.forEach((t) => {
        t.enabled = isAudioEnabled;
      });

      const combined = new MediaStream([...nextVideoTracks, ...nextAudioTracks]);
      localStreamRef.current = combined;
      setLocalStream(combined);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = combined;
      }

      if (peerConnectionRef.current) {
        const senders = peerConnectionRef.current.getSenders();
        const targetTrack =
          kind === "videoinput" ? nextVideoTracks[0] : nextAudioTracks[0];
        if (targetTrack) {
          const sender = senders.find(
            (s) => s.track?.kind === targetTrack.kind && s !== screenSenderRef.current,
          );
          if (sender) {
            await sender.replaceTrack(targetTrack);
          } else {
            peerConnectionRef.current.addTrack(targetTrack, combined);
          }
        }
      }
    } catch (err) {
      console.error("Error switching device:", err);
    }
  };

  const toggleVideo = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getVideoTracks().length === 0) return;
    const next = !isVideoEnabled;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = next;
    });
    setIsVideoEnabled(next);
    socket?.emit("instant-toggle-media", {
      roomCode,
      senderId: participantId,
      isCameraOn: next,
    });
  };

  const toggleAudio = () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) return;
    const next = !isAudioEnabled;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = next;
    });
    setIsAudioEnabled(next);
    socket?.emit("instant-toggle-media", {
      roomCode,
      senderId: participantId,
      isMuted: !next,
    });
  };

  const toggleScreenShare = async () => {
    const pc = peerConnectionRef.current;
    if (!pc) return;

    try {
      if (isScreenSharing) {
        if (screenSenderRef.current) {
          pc.removeTrack(screenSenderRef.current);
          screenSenderRef.current = null;
        }
        if (localScreenStreamRef.current) {
          localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
          localScreenStreamRef.current = null;
        }
        setIsScreenSharing(false);
        socket?.emit("instant-screen-share-stopped", {
          roomCode,
          userId: participantId,
        });

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket?.emit("instant-webrtc-offer", {
          roomCode,
          offer,
          senderId: participantId,
        });
      } else {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
        });
        const screenTrack = screenStream.getVideoTracks()[0];
        if (!screenTrack) return;

        localScreenStreamRef.current = screenStream;
        screenTrack.onended = () => {
          void toggleScreenShare();
        };

        screenSenderRef.current = pc.addTrack(screenTrack, screenStream);
        setIsScreenSharing(true);
        socket?.emit("instant-screen-share-started", {
          roomCode,
          userId: participantId,
          streamId: screenStream.id,
        });

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket?.emit("instant-webrtc-offer", {
          roomCode,
          offer,
          senderId: participantId,
        });
      }
    } catch (err) {
      console.error("Error toggling screen share:", err);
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

  const remoteName = remotePeer?.name || "Guest";
  const remoteImage = remotePeer?.avatarUrl || undefined;
  const participantCount = remotePeer ? 2 : 1;

  return (
    <div className="relative flex flex-1 flex-col lg:flex-row overflow-hidden bg-[#14181f] select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <Badge
          className={`absolute top-14 left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full text-sm font-medium text-white shadow-lg border-0 ${
            toastMessage.type === "join" ? "bg-[#44666C]" : "bg-red-500"
          }`}
        >
          {toastMessage.message}
        </Badge>
      )}

      {/* Timer Pill (Countdown if duration set, else elapsed timer) */}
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
            {remainingSeconds !== null && remainingSeconds <= 300 && remainingSeconds > 0 && (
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

      {/* Media Warning */}
      {mediaWarning && (
        <Badge className="absolute top-16 left-4 z-40 max-w-sm rounded-xl border border-amber-500/30 bg-amber-950/80 px-3.5 py-2 text-xs font-normal text-amber-200 backdrop-blur-md whitespace-normal">
          {mediaWarning}
        </Badge>
      )}

      {/* Screen Sharing Indicator */}
      {isScreenSharing && (
        <Badge className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full text-sm font-medium text-white shadow-lg bg-blue-500/90 backdrop-blur-sm border border-blue-400/30 gap-2">
          <MonitorUp className="w-4 h-4" />
          You are sharing your screen
        </Badge>
      )}

      {/* Mobile Chat Notification */}
      {chatNotification && (
        <Card
          className="absolute bottom-24 left-4 right-4 lg:hidden z-40 bg-[#121a24] border-[#44666C] rounded-xl shadow-2xl cursor-pointer py-0"
          onClick={() => setShowMobileChat(true)}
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
        <div className="flex-1 flex items-center justify-center relative w-full h-full">
          <div className="relative bg-[#1a1f28] border border-white/[0.08] rounded-2xl sm:rounded-3xl overflow-hidden w-full h-full shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
            {remoteScreenStream ? (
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
            ) : remoteStream && remotePeer ? (
              <>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className={`w-full h-full object-cover ${!remoteVideoEnabled ? "opacity-0" : "opacity-100"}`}
                />
                {!remoteVideoEnabled && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#181d26]">
                    <div className="flex flex-col items-center gap-3">
                      <Avatar className="h-20 w-20 ring-1 ring-white/15">
                        {remoteImage ? (
                          <AvatarImage
                            src={remoteImage}
                            alt={remoteName}
                            draggable={false}
                          />
                        ) : null}
                        <AvatarFallback className="bg-[#44666C]/35 text-2xl font-semibold text-[#9ad0c2]">
                          {remoteName.charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <p className="text-base font-medium text-white">
                        {remoteName}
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
              <div className="flex w-full h-full items-center justify-center flex-col gap-4 px-6 text-center text-slate-400 bg-[#181d26]">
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
                    {remotePeer
                      ? `Connecting video with ${remoteName}…`
                      : "Waiting for the other person to join…"}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Share this link with the person you want to meet. Up to 2 participants can join this 1:1 session.
                  </p>
                </div>
                {!remotePeer && (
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
                )}
              </div>
            )}

            {remotePeer && !remoteAudioEnabled && (
              <Badge className="absolute top-3.5 right-4 gap-1.5 rounded-full bg-[#d93025]/90 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md border-0 shadow-md">
                <MicOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{remoteName} muted</span>
              </Badge>
            )}

            {remotePeer && remoteVideoEnabled && remoteStream && !remoteScreenStream && (
              <span className="pointer-events-none absolute top-3.5 left-4 z-10 text-xs sm:text-sm font-medium text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                {remoteName}
              </span>
            )}

            {/* Local Video PIP */}
            <div
              className="absolute z-40 w-28 sm:w-44 md:w-48 aspect-video rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-[#181d26]/90 backdrop-blur-md cursor-move touch-none"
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
                className="w-full h-full object-cover"
                style={{ transform: isScreenSharing ? "none" : "scaleX(-1)" }}
              />
              {!isVideoEnabled && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#181d26]/95 gap-1">
                  <VideoOff className="w-5 h-5 sm:w-6 sm:h-6 text-slate-400" />
                  <span className="text-[10px] text-slate-400">You</span>
                </div>
              )}
              <span className="pointer-events-none absolute bottom-1.5 left-2.5 text-[10px] sm:text-[11px] font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                You
              </span>
            </div>

            {/* Remote Camera PIP while screen sharing */}
            {remoteScreenStream && remoteStream && (
              <div className="absolute z-30 w-28 sm:w-44 aspect-video rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-[#181d26]/90 top-4 left-4">
                <video
                  autoPlay
                  playsInline
                  className={`w-full h-full object-cover ${!remoteVideoEnabled ? "opacity-0" : "opacity-100"}`}
                  ref={(el) => {
                    if (el && el.srcObject !== remoteStream) {
                      el.srcObject = remoteStream;
                    }
                  }}
                />
                {!remoteVideoEnabled && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#181d26]/95">
                    <VideoOff className="w-5 h-5 text-slate-400" />
                  </div>
                )}
              </div>
            )}

            {/* Floating Glass Pill Controls Bar */}
            <div className="absolute bottom-3.5 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#141820]/60 p-1.5 sm:p-2 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-2xl border border-white/15 max-w-[calc(100%-1.5rem)] justify-center overflow-x-auto whitespace-nowrap">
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
            </div>
          </div>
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

        {/* Participants */}
        <div className="flex flex-col border-b border-white/[0.08] p-4 shrink-0 bg-[#181c24]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Participants ({participantCount}/2)
            </h2>
            <span className="text-[11px] text-slate-500 truncate max-w-[160px]">
              {meetingTitle}
            </span>
          </div>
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
                    {localParticipantName}
                    <span className="text-slate-400 text-xs ml-1.5">(You)</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isAudioEnabled ? (
                  <Mic className="w-4 h-4 text-[#7eb8aa]" />
                ) : (
                  <MicOff className="w-4 h-4 text-red-400" />
                )}
                {isVideoEnabled ? (
                  <Video className="w-4 h-4 text-[#7eb8aa]" />
                ) : (
                  <VideoOff className="w-4 h-4 text-red-400" />
                )}
              </div>
            </div>

            {remotePeer ? (
              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar className="h-8 w-8 shrink-0">
                    {remoteImage ? (
                      <AvatarImage
                        src={remoteImage}
                        alt={remoteName}
                        draggable={false}
                      />
                    ) : null}
                    <AvatarFallback className="bg-[#2d4a52] text-white text-sm font-medium">
                      {remoteName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-stone-200">
                      {remoteName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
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
            ) : (
              <div className="flex items-center justify-between p-3 rounded-2xl border border-dashed border-white/10 text-slate-500 text-xs">
                <span>Waiting for 2nd participant…</span>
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

        {/* Live Chat */}
        <div className="flex flex-1 flex-col overflow-hidden">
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
      </div>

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
              Are you sure you want to leave this 1:1 video session? You can rejoin using the same link while it remains active.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="bg-transparent border-t-0 mx-0 mb-0 p-0 pt-2 sm:flex-row gap-3">
            <AlertDialogCancel className="flex-1 rounded-xl border-white/10 bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white">
              Stay
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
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
              Session Ended
            </DialogTitle>
            <DialogDescription className="text-sm text-stone-400 leading-relaxed">
              {meetingEndedMessage || "This 1:1 video session has ended."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center pt-2">
            <Button
              type="button"
              onClick={onLeave}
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
