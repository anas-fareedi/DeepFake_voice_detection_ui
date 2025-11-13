import { useCallback, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";

interface FileUploadProps {
  onFileSelect: (file: File) => void;
  isProcessing: boolean;
}

export const FileUpload = ({ onFileSelect, isProcessing }: FileUploadProps) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);

      const files = Array.from(e.dataTransfer.files);
      const audioFile = files.find((file) =>
        ["audio/wav", "audio/mpeg", "audio/mp4", "audio/x-m4a"].includes(file.type)
      );

      if (audioFile) {
        onFileSelect(audioFile);
      } else {
        toast.error("Please upload a valid audio file (.wav, .mp3, .m4a)");
      }
    },
    [onFileSelect]
  );

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        onFileSelect(file);
      }
    },
    [onFileSelect]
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
          <p className="text-lg font-semibold text-foreground">
            Upload Audio File
          </p>
          <p className="text-sm text-muted-foreground">
            Drag & drop or click to select
          </p>
          <p className="text-xs text-muted-foreground">
            Supports .wav, .mp3, .m4a
          </p>
        </div>
      </label>
    </div>
  );
};
