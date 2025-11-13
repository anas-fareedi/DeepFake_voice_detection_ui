import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { Card } from "./ui/card";

interface ResultsDisplayProps {
  prediction: "real" | "fake" | null;
  confidence: number | null;
  isProcessing: boolean;
}

export const ResultsDisplay = ({
  prediction,
  confidence,
  isProcessing,
}: ResultsDisplayProps) => {
  if (isProcessing) {
    return (
      <Card className="p-8 md:p-12 cyber-border bg-card/50 backdrop-blur">
        <div className="flex flex-col items-center space-y-6">
          <div className="relative">
            <Loader2 className="w-16 h-16 text-primary animate-spin" />
            <div className="absolute inset-0 animate-ping opacity-20">
              <div className="w-full h-full rounded-full bg-primary" />
            </div>
          </div>
          <div className="text-center space-y-2">
            <p className="text-xl font-bold text-foreground animate-pulse">
              Analyzing Audio...
            </p>
            <p className="text-sm text-muted-foreground">
              Deep learning models processing your voice sample
            </p>
          </div>
          <div className="w-full max-w-xs h-1 bg-secondary rounded-full overflow-hidden">
            <div className="h-full w-1/3 bg-gradient-to-r from-primary to-accent animate-scan" />
          </div>
        </div>
      </Card>
    );
  }

  if (!prediction || confidence === null) {
    return null;
  }

  const isReal = prediction.toLowerCase() === "real";

  return (
    <Card
      className={`p-8 md:p-12 transition-all duration-500 animate-fade-in ${
        isReal ? "cyber-border-green bg-cyber-green/5" : "cyber-border-red bg-cyber-red/5"
      }`}
    >
      <div className="flex flex-col items-center space-y-6">
        <div className={`${isReal ? "glow-green" : "glow-red"} rounded-full p-4`}>
          {isReal ? (
            <CheckCircle2 className="w-16 h-16 md:w-20 md:h-20 text-cyber-green" />
          ) : (
            <XCircle className="w-16 h-16 md:w-20 md:h-20 text-cyber-red" />
          )}
        </div>

        <div className="text-center space-y-4">
          <h2
            className={`text-4xl md:text-6xl font-bold tracking-wider ${
              isReal ? "text-cyber-green" : "text-cyber-red"
            }`}
          >
            {prediction.toUpperCase()}
          </h2>

          <div className="space-y-2">
            <p className="text-sm text-muted-foreground uppercase tracking-wide">
              Confidence Level
            </p>
            <p className="text-3xl md:text-4xl font-bold text-foreground">
              {confidence.toFixed(1)}%
            </p>
          </div>

          <div className="w-full max-w-md h-2 bg-secondary rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-1000 ${
                isReal ? "bg-cyber-green" : "bg-cyber-red"
              }`}
              style={{ width: `${confidence}%` }}
            />
          </div>
        </div>

        <p className="text-sm text-center text-muted-foreground max-w-md">
          {isReal
            ? "This audio sample appears to be authentic human voice"
            : "This audio sample shows characteristics of AI-generated voice"}
        </p>
      </div>
    </Card>
  );
};
