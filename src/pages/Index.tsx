import { useState } from "react";
import { FileUpload } from "@/components/FileUpload";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { ResultsDisplay } from "@/components/ResultsDisplay";
import { HistoryList } from "@/components/HistoryList";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Shield, Waves } from "lucide-react";
import { toast } from "sonner";

interface HistoryItem {
  id: string;
  timestamp: Date;
  prediction: "real" | "fake";
  confidence: number;
  fileName?: string;
}

const Index = () => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [prediction, setPrediction] = useState<"real" | "fake" | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const handleAnalyzeAudio = async (audioData: File | Blob, fileName?: string) => {
    setIsProcessing(true);
    setPrediction(null);
    setConfidence(null);

    // Prepare form data with a safe filename (some backends require it)
    const buildFormData = () => {
      const formData = new FormData();
      const isFile = audioData instanceof File;
      const type = (audioData as Blob).type || "audio/webm";
      const ext = type.includes("mp3")
        ? "mp3"
        : type.includes("wav")
        ? "wav"
        : type.includes("m4a")
        ? "m4a"
        : "webm";
      const safeName = isFile
        ? (audioData as File).name
        : `${(fileName || "recording").replace(/\s+/g, "_")}.${ext}`;

      // Pass filename explicitly for Blobs
      formData.append("file", audioData, safeName);
      return { formData, safeName };
    };

    // Retry helper with exponential backoff and timeout per attempt
    const fetchWithRetry = async (formData: FormData, retries = 2) => {
      const delays = [0, 1500, 3000];
      let lastError: unknown = null;

      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 20000);

          const response = await fetch(
            "https://deepfake-voice-detection-1.onrender.com/predict",
            {
              method: "POST",
              body: formData,
              signal: controller.signal,
            }
          );

          clearTimeout(timeoutId);

          if (!response.ok) {
            // Retry on 5xx
            if (response.status >= 500 && attempt < retries) {
              await new Promise((r) => setTimeout(r, delays[attempt + 1] || 1500));
              continue;
            }
            throw new Error(`Server error: ${response.status}`);
          }

          return response;
        } catch (err: any) {
          lastError = err;
          const isAbort = err?.name === "AbortError";
          const isNetwork = isAbort || err?.message?.includes("Failed to fetch");

          if (attempt < retries && isNetwork) {
            if (attempt === 0) {
              toast.message("Warming up backend...", {
                description: "Retrying request",
              });
            }
            await new Promise((r) => setTimeout(r, delays[attempt + 1] || 1500));
            continue;
          }
          throw err;
        }
      }

      throw lastError;
    };

    try {
      const { formData, safeName } = buildFormData();
      const response = await fetchWithRetry(formData, 2);
      const result = await response.json();

      const rawPrediction = String(result.prediction || "").toLowerCase();
      if (rawPrediction !== "real" && rawPrediction !== "fake") {
        throw new Error("Unexpected response format from server");
      }

      const predictionValue = rawPrediction as "real" | "fake";
      const confidenceValue = Number(result.confidence ?? 0);

      setPrediction(predictionValue);
      setConfidence(isNaN(confidenceValue) ? 0 : confidenceValue);

      const newHistoryItem: HistoryItem = {
        id: Date.now().toString(),
        timestamp: new Date(),
        prediction: predictionValue,
        confidence: isNaN(confidenceValue) ? 0 : confidenceValue,
        fileName: fileName || (audioData instanceof File ? audioData.name : safeName),
      };

      setHistory((prev) => [newHistoryItem, ...prev].slice(0, 10));
      toast.success("Analysis complete!");
    } catch (error: any) {
      console.error("Analysis error:", error);
      const isAbort = error?.name === "AbortError";
      const isNetwork = isAbort || error?.message?.includes("Failed to fetch");
      if (isNetwork) {
        toast.error("Could not reach backend. It may be waking up—please try again.");
      } else {
        toast.error(error?.message || "Failed to analyze audio.");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = (file: File) => {
    handleAnalyzeAudio(file, file.name);
  };

  const handleRecordingComplete = (blob: Blob) => {
    handleAnalyzeAudio(blob, "Voice Recording");
  };

  return (
    <div className="min-h-screen py-8 px-4 md:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="text-center space-y-4 animate-fade-in">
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
        </div>

        {/* Results */}
        {(prediction || isProcessing) && (
          <ResultsDisplay
            prediction={prediction}
            confidence={confidence}
            isProcessing={isProcessing}
          />
        )}

        {/* Main Input Section */}
        <Card className="p-6 md:p-8 cyber-border bg-card/50 backdrop-blur space-y-6">
          <FileUpload
            onFileSelect={handleFileSelect}
            isProcessing={isProcessing}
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
          />
        </Card>

        {/* History */}
        <HistoryList history={history} />

        {/* Footer */}
        <div className="text-center text-sm text-muted-foreground">
          <p>Powered by advanced AI detection technology</p>
        </div>
      </div>
    </div>
  );
};

export default Index;
