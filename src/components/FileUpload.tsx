import { useCallback, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { validateAudioFile } from "@/lib/audio";

interface FileUploadProps {
  onFileSelect: (file: File) => void;
  isProcessing: boolean;
}

export const FileUpload = ({ onFileSelect, isProcessing }: FileUploadProps) => {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const accept = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const error = validateAudioFile(file);
      if (error) {
        toast.error(error);
        return;
      }
      onFileSelect(file);
    },
    [onFileSelect]
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (!isProcessing) setIsDragging(true);
    },
    [isProcessing]
  );

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (isProcessing) return;
      accept(e.dataTransfer.files?.[0]);
    },
    [accept, isProcessing]
  );

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      accept(e.target.files?.[0]);
      // Reset so selecting the same file again re-triggers analysis.
      if (inputRef.current) inputRef.current.value = "";
    },
    [accept]
  );

  return (
    <div
      className={`relative overflow-hidden rounded-lg border-2 border-dashed transition-all duration-300 ${
        isDragging
          ? "border-primary glow-cyan bg-primary/5"
          : "border-border hover:border-primary/50"
      } ${isProcessing ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".wav,.mp3,.m4a,audio/*"
        onChange={handleFileInput}
        disabled={isProcessing}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        id="file-upload"
      />
      <label
        htmlFor="file-upload"
        className="flex flex-col items-center justify-center p-8 md:p-12 space-y-4 cursor-pointer"
      >
        <div className="p-4 rounded-full bg-primary/10 border border-primary/30">
          <Upload className="w-8 h-8 text-primary" />
        </div>
        <div className="text-center space-y-2">
          <p className="text-lg font-semibold text-foreground">Upload Audio File</p>
          <p className="text-sm text-muted-foreground">Drag & drop or click to select</p>
          <p className="text-xs text-muted-foreground">
            Supports .wav, .mp3, .m4a — up to 25 MB
          </p>
        </div>
      </label>
    </div>
  );
};
