import { Card } from "./ui/card";
import { CheckCircle2, XCircle, Clock, Trash2 } from "lucide-react";
import { Button } from "./ui/button";

export interface HistoryItem {
  id: string;
  timestamp: string; // ISO string, safe to persist
  prediction: "real" | "fake";
  confidence: number;
  fileName?: string;
}

interface HistoryListProps {
  history: HistoryItem[];
  onClear?: () => void;
}

export const HistoryList = ({ history, onClear }: HistoryListProps) => {
  if (history.length === 0) {
    return null;
  }

  return (
    <Card className="p-6 cyber-border bg-card/50 backdrop-blur">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-foreground flex items-center gap-2">
          <Clock className="w-5 h-5 text-primary" />
          Recent Checks
        </h3>
        {onClear && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClear}
            className="text-muted-foreground hover:text-foreground"
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Clear
          </Button>
        )}
      </div>

      <ul className="space-y-3">
        {history.map((item) => {
          const isReal = item.prediction === "real";
          const date = new Date(item.timestamp);
          return (
            <li
              key={item.id}
              className="flex items-center justify-between p-3 rounded-lg bg-secondary/50 border border-border hover:border-primary/30 transition-colors"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {isReal ? (
                  <CheckCircle2 className="w-5 h-5 text-cyber-green flex-shrink-0" />
                ) : (
                  <XCircle className="w-5 h-5 text-cyber-red flex-shrink-0" />
                )}

                <div className="flex-1 min-w-0">
                  <p
                    className={`font-semibold text-sm ${
                      isReal ? "text-cyber-green" : "text-cyber-red"
                    }`}
                  >
                    {item.prediction.toUpperCase()}
                  </p>
                  {item.fileName && (
                    <p className="text-xs text-muted-foreground truncate">
                      {item.fileName}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-end gap-1 flex-shrink-0">
                <span className="text-sm font-bold text-foreground">
                  {item.confidence.toFixed(1)}%
                </span>
                <time
                  dateTime={item.timestamp}
                  className="text-xs text-muted-foreground"
                >
                  {date.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};
