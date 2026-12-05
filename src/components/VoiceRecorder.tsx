import { useState, useRef, useCallback, useEffect } from "react";
import { Mic, Square, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { getAudioContext } from "@/lib/audio";


interface VoiceRecorderProps {
  onRecordingComplete: (blob: Blob) => void;
  isProcessing: boolean;
  onRecordingStateChange?: (recording: boolean) => void;
}

const MAX_SECONDS = 30;
const MIN_MS = 700;
const BARS = 7;
// Peak RMS below this means the mic captured effectively nothing.
const SILENCE_RMS = 0.008;
// Minimum voiced frames required (guards against a single click/pop).
const MIN_VOICED_FRAMES = 3;
const MIN_BLOB_BYTES = 2000;

export const VoiceRecorder = ({
  onRecordingComplete,
  isProcessing,
  onRecordingStateChange,
}: VoiceRecorderProps) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.15));


  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const peakRmsRef = useRef(0);
  const voicedFramesRef = useRef(0);
  const analysedRef = useRef(false);
  const recordingBusyRef = useRef(false);

  const cleanup = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLevels(Array(BARS).fill(0.15));
    setSeconds(0);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    setIsRecording(false);
  }, []);

  const releaseRecordingLock = useCallback(() => {
    recordingBusyRef.current = false;
    setIsStarting(false);
    setIsRecording(false);
    onRecordingStateChange?.(false);
  }, [onRecordingStateChange]);

  const startRecording = useCallback(async () => {
    if (recordingBusyRef.current || isProcessing) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Recording isn't supported in this browser.");
      return;
    }

    recordingBusyRef.current = true;
    setIsStarting(true);
    onRecordingStateChange?.(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
        },
      });
      streamRef.current = stream;

      const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const mimeType =
        typeof MediaRecorder.isTypeSupported === "function"
          ? candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? ""
          : "";

      const mediaRecorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      peakRmsRef.current = 0;
      voicedFramesRef.current = 0;
      analysedRef.current = false;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const duration = Date.now() - startedAtRef.current;
        // Keep the recorder's native container here; we transcode below.
        const recordedType = mediaRecorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: recordedType });
        const peak = peakRmsRef.current;
        const voiced = voicedFramesRef.current;
        const measured = analysedRef.current;
        cleanup();
        mediaRecorderRef.current = null;

        if (blob.size === 0) {
          toast.error("No audio captured. Please try again.");
          releaseRecordingLock();
          return;
        }
        if (duration < MIN_MS) {
          toast.error("Recording too short — hold for at least a second.");
          releaseRecordingLock();
          return;
        }
        // Reject silent takes locally so we never pay for a slow server round-trip.
        if (measured && (peak < SILENCE_RMS || voiced < MIN_VOICED_FRAMES)) {
          toast.error("No speech detected — check your mic and speak up.");
          releaseRecordingLock();
          return;
        }
        if (blob.size < MIN_BLOB_BYTES) {
          toast.error("Recording is too quiet or too small to analyze.");
          releaseRecordingLock();
          return;
        }

        onRecordingComplete(blob);
        releaseRecordingLock();
      };


      mediaRecorder.onerror = () => {
        toast.error("Recording error occurred.");
        cleanup();
        mediaRecorderRef.current = null;
        releaseRecordingLock();
      };

      // Live input level meter
      try {
        const ctx = getAudioContext();
        // iOS starts contexts suspended until a user gesture resumes them.
        if (ctx.state === "suspended") ctx.resume().catch(() => undefined);
        audioCtxRef.current = ctx;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          if (ctx.state === "running") {
            analysedRef.current = true;
            if (rms > peakRmsRef.current) peakRmsRef.current = rms;
            if (rms >= SILENCE_RMS) voicedFramesRef.current += 1;
          }
          setLevels((prev) => [
            ...prev.slice(1),
            Math.min(1, Math.max(0.12, rms * 4)),
          ]);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Level meter is optional; recording continues without it.
      }

      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_SECONDS) {
          toast.message(`Reached the ${MAX_SECONDS}s limit — analyzing.`);
          stopRecording();
        }
      }, 250);

      mediaRecorder.start(250);
      setIsStarting(false);
      setIsRecording(true);
    } catch (error) {
      cleanup();
      mediaRecorderRef.current = null;
      releaseRecordingLock();
      const name = (error as Error)?.name;
      if (name === "NotAllowedError") {
        toast.error("Microphone access denied. Allow it in your browser settings.");
      } else if (name === "NotFoundError") {
        toast.error("No microphone found.");
      } else if (name === "NotReadableError") {
        toast.error("The microphone is busy or unavailable. Close other apps using it and try again.");
      } else if (name === "OverconstrainedError") {
        toast.error("This microphone doesn't support the requested audio settings.");
      } else if (name === "SecurityError") {
        toast.error("Microphone access requires a secure connection (HTTPS or localhost).");
      } else {
        toast.error("Failed to access microphone.");
      }
    }
  }, [cleanup, isProcessing, onRecordingComplete, onRecordingStateChange, releaseRecordingLock, stopRecording]);

  const handleToggleRecording = useCallback(() => {
    if (isRecording) stopRecording();
    else startRecording();
  }, [isRecording, startRecording, stopRecording]);

  return (
    <div className="flex flex-col items-center gap-3">
      <Button
        type="button"
        onClick={handleToggleRecording}
        disabled={isProcessing || isStarting}
        aria-label={isRecording ? "Stop recording" : "Start recording"}
        aria-pressed={isRecording}
        size="sm"
        className={`relative h-10 gap-2 rounded-full px-5 text-sm font-semibold transition-all duration-300 ${
          isRecording
            ? "bg-cyber-red hover:bg-cyber-red/90 glow-red"
            : "bg-gradient-to-br from-primary to-accent hover:scale-[1.03] glow-cyan"
        }`}
      >
        {isStarting ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : isRecording ? (
          <Square className="w-4 h-4" />
        ) : (
          <Mic className="w-4 h-4" />
        )}
        {isStarting
          ? "Connecting…"
          : isRecording
          ? `Stop · ${seconds}s`
          : "Record voice"}
      </Button>

      <p className="text-xs text-muted-foreground text-center">
        {isStarting
          ? "Waiting for microphone access"
          : isRecording
          ? `Tap to stop and analyze (max ${MAX_SECONDS}s)`
          : `Tap to start — up to ${MAX_SECONDS} seconds`}
      </p>

      {isRecording && (
        <div className="flex h-6 items-end gap-1" aria-hidden="true">
          {levels.map((level, i) => (
            <div
              key={i}
              className="w-1 rounded-full bg-cyber-red transition-[height] duration-100"
              style={{ height: `${Math.max(4, Math.round(level * 24))}px` }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
