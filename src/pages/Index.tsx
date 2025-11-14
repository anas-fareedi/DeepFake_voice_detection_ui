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

    try {
      const formData = new FormData();
      formData.append("file", audioData);

      const response = await fetch("https://deepfake-voice-detection-1.onrender.com/predict", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
      }

      const result = await response.json();
      
      const predictionValue = result.prediction.toLowerCase() as "real" | "fake";
      const confidenceValue = parseFloat(result.confidence);

      setPrediction(predictionValue);
      setConfidence(confidenceValue);

      const newHistoryItem: HistoryItem = {
        id: Date.now().toString(),
        timestamp: new Date(),
        prediction: predictionValue,
        confidence: confidenceValue,
        fileName: fileName,
      };

      setHistory((prev) => [newHistoryItem, ...prev].slice(0, 10));

      toast.success("Analysis complete!");
    } catch (error) {
      console.error("Analysis error:", error);
      toast.error("Failed to analyze audio. Please ensure the backend is running.");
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
