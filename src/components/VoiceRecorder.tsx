import { useState, useRef, useCallback } from "react";
import { Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";

interface VoiceRecorderProps {
  onRecordingComplete: (blob: Blob) => void;
  isProcessing: boolean;
}

export const VoiceRecorder = ({
  onRecordingComplete,
  isProcessing,
}: VoiceRecorderProps) => {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        onRecordingComplete(blob);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      toast.success("Recording started");
    } catch (error) {
      toast.error("Failed to access microphone");
      console.error("Recording error:", error);
    }
  }, [onRecordingComplete]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      toast.success("Recording stopped");
    }
  }, [isRecording]);

  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  return (
    <div className="flex flex-col items-center space-y-6">
      <Button
        onClick={handleToggleRecording}
        disabled={isProcessing}
        className={`relative w-24 h-24 md:w-32 md:h-32 rounded-full transition-all duration-300 ${
          isRecording
            ? "bg-cyber-red hover:bg-cyber-red/90 animate-pulse-glow glow-red"
            : "bg-gradient-to-br from-primary to-accent hover:scale-105 glow-cyan"
        }`}
      >
        {isRecording ? (
          <Square className="w-10 h-10 md:w-12 md:h-12" />
        ) : (
          <Mic className="w-10 h-10 md:w-12 md:h-12" />
        )}
        
        {isRecording && (
          <span className="absolute inset-0 rounded-full border-4 border-cyber-red animate-ping opacity-75" />
        )}
      </Button>

      <div className="text-center space-y-2">
        <p className="text-lg font-semibold text-foreground">
          {isRecording ? "Recording..." : "Record Voice"}
        </p>
        <p className="text-sm text-muted-foreground">
          {isRecording
            ? "Click again to stop and analyze"
            : "Click to start recording"}
        </p>
      </div>

      {isRecording && (
        <div className="flex space-x-2 items-center">
          {[...Array(5)].map((_, i) => (
            <div
              key={i}
              className="w-1 bg-cyber-red rounded-full animate-pulse"
              style={{
                height: `${Math.random() * 30 + 20}px`,
                animationDelay: `${i * 0.1}s`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
