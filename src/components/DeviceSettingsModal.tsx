import { useEffect, useState } from "react";
import { Mic, Video, Volume2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DeviceSettingsModalProps {
  onClose: () => void;
  onDeviceChange: (
    deviceId: string,
    kind: "audioinput" | "videoinput" | "audiooutput",
  ) => void;
  selectedAudioInput: string;
  selectedVideoInput: string;
  selectedAudioOutput: string;
}

export function DeviceSettingsModal({
  onClose,
  onDeviceChange,
  selectedAudioInput,
  selectedVideoInput,
  selectedAudioOutput,
}: DeviceSettingsModalProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    async function getDevices() {
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        setDevices(devs);
      } catch (err) {
        console.error("Failed to enumerate devices", err);
      }
    }
    void getDevices();
    navigator.mediaDevices.addEventListener("devicechange", getDevices);
    return () => {
      navigator.mediaDevices.removeEventListener("devicechange", getDevices);
    };
  }, []);

  const audioInputs = devices.filter(
    (d) => d.kind === "audioinput" && d.deviceId,
  );
  const videoInputs = devices.filter(
    (d) => d.kind === "videoinput" && d.deviceId,
  );
  const audioOutputs = devices.filter(
    (d) => d.kind === "audiooutput" && d.deviceId,
  );

  const videoInputOptions = videoInputs.map((d, idx) => ({
    value: d.deviceId,
    label: d.label || `Camera ${idx + 1}`,
  }));

  const audioInputOptions = audioInputs.map((d, idx) => ({
    value: d.deviceId,
    label: d.label || `Microphone ${idx + 1}`,
  }));

  const audioOutputOptions = audioOutputs.map((d, idx) => ({
    value: d.deviceId,
    label: d.label || `Speaker ${idx + 1}`,
  }));

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="dark z-[300] sm:max-w-md rounded-2xl border-white/10 bg-[#181c24] text-white p-6">
        <DialogHeader className="text-left">
          <div className="flex items-center gap-2.5 mb-1">
            <img
              src="/white-logo.png"
              alt="MindCurePath"
              draggable={false}
              className="h-5 w-auto object-contain"
            />
            <DialogTitle className="text-lg font-semibold text-white">
              Device Settings
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-stone-400">
            Choose your preferred camera, microphone, and speaker output.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 pt-2">
          {/* Camera Selection */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2 text-sm font-medium text-stone-200">
              <Video className="h-4 w-4 text-[#7eb8aa]" />
              Camera
            </Label>
            <Select
              value={
                videoInputOptions.some((o) => o.value === selectedVideoInput)
                  ? selectedVideoInput
                  : undefined
              }
              onValueChange={(val) => onDeviceChange(val, "videoinput")}
            >
              <SelectTrigger className="w-full h-10 rounded-xl border-white/15 bg-white/5 text-white hover:bg-white/10">
                <SelectValue placeholder="Select Camera" />
              </SelectTrigger>
              <SelectContent className="dark z-[350] border-white/10 bg-[#121a24] text-white">
                {videoInputOptions.length === 0 ? (
                  <div className="px-3 py-2 text-sm text-stone-400">
                    No cameras found
                  </div>
                ) : (
                  videoInputOptions.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      className="text-stone-200 focus:bg-[#44666C]/30 focus:text-white"
                    >
                      {opt.label}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Microphone Selection */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2 text-sm font-medium text-stone-200">
              <Mic className="h-4 w-4 text-[#7eb8aa]" />
              Microphone
            </Label>
            <Select
              value={
                audioInputOptions.some((o) => o.value === selectedAudioInput)
                  ? selectedAudioInput
                  : undefined
              }
              onValueChange={(val) => onDeviceChange(val, "audioinput")}
            >
              <SelectTrigger className="w-full h-10 rounded-xl border-white/15 bg-white/5 text-white hover:bg-white/10">
                <SelectValue placeholder="Select Microphone" />
              </SelectTrigger>
              <SelectContent className="dark z-[350] border-white/10 bg-[#121a24] text-white">
                {audioInputOptions.length === 0 ? (
                  <div className="px-3 py-2 text-sm text-stone-400">
                    No microphones found
                  </div>
                ) : (
                  audioInputOptions.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      className="text-stone-200 focus:bg-[#44666C]/30 focus:text-white"
                    >
                      {opt.label}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Speaker Selection */}
          {audioOutputOptions.length > 0 && (
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-sm font-medium text-stone-200">
                <Volume2 className="h-4 w-4 text-[#7eb8aa]" />
                Speaker
              </Label>
              <Select
                value={
                  audioOutputOptions.some((o) => o.value === selectedAudioOutput)
                    ? selectedAudioOutput
                    : undefined
                }
                onValueChange={(val) => onDeviceChange(val, "audiooutput")}
              >
                <SelectTrigger className="w-full h-10 rounded-xl border-white/15 bg-white/5 text-white hover:bg-white/10">
                  <SelectValue placeholder="Select Speaker" />
                </SelectTrigger>
                <SelectContent className="dark z-[350] border-white/10 bg-[#121a24] text-white">
                  {audioOutputOptions.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      className="text-stone-200 focus:bg-[#44666C]/30 focus:text-white"
                    >
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
