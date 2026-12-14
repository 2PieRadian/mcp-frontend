import { useCallback, useRef, useState } from "react";
import {
  type RemoteParticipant,
  type RemoteTrackPublication,
  Room,
  Track,
} from "livekit-client";

const AUDIO_SOURCES = [
  Track.Source.Microphone,
  Track.Source.ScreenShareAudio,
] as const;

const VIDEO_SOURCES = [Track.Source.Camera] as const;

function applyMuteToPublication(
  pub: RemoteTrackPublication | undefined,
  muted: boolean,
  isAudio: boolean,
) {
  if (!pub) return;
  if (isAudio && pub.audioTrack) {
    const audioTrack = pub.audioTrack as { setVolume?: (volume: number) => void };
    audioTrack.setVolume?.(muted ? 0 : 1);
  }
  if (typeof pub.setSubscribed === "function") {
    pub.setSubscribed(!muted);
  }
}

/**
 * Manages local-only (per-viewer) audio and video mute state for remote
 * LiveKit participants without affecting other participants in the room.
 */
export function useLocalParticipantMutes() {
  const [locallyMutedAudioIds, setLocallyMutedAudioIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [locallyMutedVideoIds, setLocallyMutedVideoIds] = useState<Set<string>>(
    () => new Set(),
  );

  const mutedAudioIdsRef = useRef<Set<string>>(new Set());
  const mutedVideoIdsRef = useRef<Set<string>>(new Set());

  const applyParticipantMediaMute = useCallback(
    (
      room: Room | null | undefined,
      identity: string,
      kind: "audio" | "video",
      muted: boolean,
    ) => {
      if (!room) return;
      const participant = room.remoteParticipants.get(identity);
      if (!participant) return;

      const sources = kind === "audio" ? AUDIO_SOURCES : VIDEO_SOURCES;
      for (const source of sources) {
        const pub = participant.getTrackPublication(source) as
          | RemoteTrackPublication
          | undefined;
        if (pub && typeof pub.setSubscribed === "function") {
          applyMuteToPublication(pub, muted, kind === "audio");
        }
      }
    },
    [],
  );

  const toggleLocalAudioMute = useCallback(
    (identity: string, room?: Room | null) => {
      const next = new Set(mutedAudioIdsRef.current);
      const shouldMute = !next.has(identity);
      if (shouldMute) {
        next.add(identity);
      } else {
        next.delete(identity);
      }
      mutedAudioIdsRef.current = next;
      setLocallyMutedAudioIds(next);
      applyParticipantMediaMute(room, identity, "audio", shouldMute);
      return shouldMute;
    },
    [applyParticipantMediaMute],
  );

  const toggleLocalVideoMute = useCallback(
    (identity: string, room?: Room | null) => {
      const next = new Set(mutedVideoIdsRef.current);
      const shouldMute = !next.has(identity);
      if (shouldMute) {
        next.add(identity);
      } else {
        next.delete(identity);
      }
      mutedVideoIdsRef.current = next;
      setLocallyMutedVideoIds(next);
      applyParticipantMediaMute(room, identity, "video", shouldMute);
      return shouldMute;
    },
    [applyParticipantMediaMute],
  );

  const enforceLocalMutesOnPublication = useCallback(
    (pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (
        (pub.source === Track.Source.Microphone ||
          pub.source === Track.Source.ScreenShareAudio) &&
        mutedAudioIdsRef.current.has(participant.identity)
      ) {
        applyMuteToPublication(pub, true, true);
      } else if (
        pub.source === Track.Source.Camera &&
        mutedVideoIdsRef.current.has(participant.identity)
      ) {
        applyMuteToPublication(pub, true, false);
      }
    },
    [],
  );

  const resetLocalMutes = useCallback(() => {
    const emptyAudio = new Set<string>();
    const emptyVideo = new Set<string>();
    mutedAudioIdsRef.current = emptyAudio;
    mutedVideoIdsRef.current = emptyVideo;
    setLocallyMutedAudioIds(emptyAudio);
    setLocallyMutedVideoIds(emptyVideo);
  }, []);

  return {
    locallyMutedAudioIds,
    locallyMutedVideoIds,
    toggleLocalAudioMute,
    toggleLocalVideoMute,
    enforceLocalMutesOnPublication,
    resetLocalMutes,
  };
}
