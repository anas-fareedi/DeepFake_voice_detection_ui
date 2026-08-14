import { useCallback, useEffect, useRef, useState } from "react";
import { FileUpload } from "@/components/FileUpload";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { ResultsDisplay } from "@/components/ResultsDisplay";
import { HistoryList, type HistoryItem } from "@/components/HistoryList";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Shield, Waves } from "lucide-react";
import { toast } from "sonner";
import { analyzeAudio, convertToWav, getExtension } from "@/lib/audio";

const HISTORY_KEY = "dvd_history_v1";
const MAX_HISTORY = 10;

const loadHistory = (): HistoryItem[] => {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed.slice(0, MAX_HISTORY) as HistoryItem[]) : [];
  } catch {
    return [];
  }
};

const Index = () => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [prediction, setPrediction] = useState<"real" | "fake" | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Storage may be unavailable (private mode); history stays in memory.
    }
  }, [history]);

  const handleAnalyzeAudio = useCallback(
    async (audioData: File | Blob, fallbackName: string) => {
      // Cancel any in-flight analysis before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsProcessing(true);
      setPrediction(null);
      setConfidence(null);

      try {
        // Normalize anything that isn't already WAV (m4a/mp3 from phones, etc.)
        let payload = audioData;
        const name = audioData instanceof File ? audioData.name : "";
        const alreadyWav =
          audioData.type.includes("wav") || getExtension(name) === "wav";
        if (!alreadyWav) {
          try {
            const wav = await convertToWav(audioData);
            payload =
              audioData instanceof File
                ? new File([wav], name.replace(/\.[^.]+$/, "") + ".wav", {
                    type: "audio/wav",
                  })
                : wav;
          } catch {
            // Fall back to the original payload; the server may still handle it.
          }
        }
        if (controller.signal.aborted) return;

        const { result, fileName } = await analyzeAudio(payload, fallbackName, {
          signal: controller.signal,
          onRetry: (attempt) =>
            toast.message("Warming up the detector…", {
              description: `Retrying (attempt ${attempt + 1} of 3)`,
            }),
        });

        if (!mountedRef.current || controller.signal.aborted) return;

        setPrediction(result.prediction);
        setConfidence(result.confidence);
        setHistory((prev) =>
          [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              timestamp: new Date().toISOString(),
              prediction: result.prediction,
              confidence: result.confidence,
              fileName,
            },
            ...prev,
          ].slice(0, MAX_HISTORY)
        );
        toast.success("Analysis complete");
      } catch (error) {
        const err = error as { name?: string; message?: string };
        if (err?.name === "AbortError" && controller.signal.aborted && !mountedRef.current) {
          return;
        }
        if (!mountedRef.current) return;

        if (err?.name === "AbortError" || err?.message?.includes("Failed to fetch")) {
          toast.error("Couldn't reach the detector. It may be waking up — try again.");
        } else {
          toast.error(err?.message || "Failed to analyze audio.");
        }
      } finally {
        if (mountedRef.current && abortRef.current === controller) {
          setIsProcessing(false);
          abortRef.current = null;
        }
      }
    },
    []
  );

  const handleCancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsProcessing(false);
    toast.message("Analysis cancelled");
  }, []);

  const handleFileSelect = useCallback(
    (file: File) => handleAnalyzeAudio(file, file.name),
    [handleAnalyzeAudio]
  );

  const handleRecordingComplete = useCallback(
    (blob: Blob) => handleAnalyzeAudio(blob, "Voice Recording"),
    [handleAnalyzeAudio]
  );

  return (
    <main className="min-h-screen py-8 px-4 md:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <header className="text-center space-y-4 animate-fade-in">
          <div className="flex items-center justify-center gap-3 mb-4">
            <Shield className="w-10 h-10 md:w-12 md:h-12 text-primary glow-cyan" />
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight bg-gradient-to-r from-primary via-accent to-primary bg-clip-text text-transparent">
              Deepfake Voice Detector
            </h1>
          </div>
          <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto">
            Upload or record a voice sample to check if it is AI-generated
          </p>
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Waves className="w-4 h-4 text-primary" />
            <span>Powered by advanced deep learning models</span>
          </div>
        </header>

        <section aria-live="polite" aria-busy={isProcessing}>
          {(prediction || isProcessing) && (
            <div className="space-y-3">
              <ResultsDisplay
                prediction={prediction}
                confidence={confidence}
                isProcessing={isProcessing}
              />
              {isProcessing && (
                <div className="flex justify-center">
                  <Button variant="ghost" size="sm" onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>

        <Card className="p-6 md:p-8 cyber-border bg-card/50 backdrop-blur space-y-6">
          <FileUpload
            onFileSelect={handleFileSelect}
            isProcessing={isProcessing || isRecording}
          />

          <div className="flex items-center gap-4">
            <Separator className="flex-1" />
            <span className="text-sm text-muted-foreground uppercase tracking-wider">
              or
            </span>
            <Separator className="flex-1" />
          </div>

          <VoiceRecorder
            onRecordingComplete={handleRecordingComplete}
            isProcessing={isProcessing}
            onRecordingStateChange={setIsRecording}
          />
        </Card>

        <HistoryList history={history} onClear={() => setHistory([])} />

        <footer className="text-center text-sm text-muted-foreground">
          <p>Results are probabilistic — treat them as a signal, not proof.</p>
        </footer>
      </div>
    </main>
  );
};

export default Index;
