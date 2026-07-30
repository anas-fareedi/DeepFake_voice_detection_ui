export const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25 MB
export const ALLOWED_EXTENSIONS = ["wav", "mp3", "m4a", "webm", "ogg"] as const;

export const getExtension = (name: string) =>
  name.split(".").pop()?.toLowerCase() ?? "";

/** Returns an error message, or null when the file is acceptable. */
export const validateAudioFile = (file: File): string | null => {
  const ext = getExtension(file.name);
  const looksAudio = file.type.startsWith("audio/");
  if (!looksAudio && !ALLOWED_EXTENSIONS.includes(ext as never)) {
    return "Unsupported file type. Use .wav, .mp3 or .m4a";
  }
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_FILE_SIZE) {
    return `File is too large (max ${Math.round(MAX_FILE_SIZE / 1024 / 1024)} MB).`;
  }
  return null;
};

export const extensionForMime = (type: string) =>
  type.includes("mpeg") || type.includes("mp3")
    ? "mp3"
    : type.includes("wav")
    ? "wav"
    : type.includes("mp4") || type.includes("m4a")
    ? "m4a"
    : type.includes("ogg")
    ? "ogg"
    : "webm";

export interface PredictionResult {
  prediction: "real" | "fake";
  confidence: number; // always 0-100
}

const API_URL = "https://deepfake-voice-detection-1.onrender.com/predict";
const ATTEMPT_TIMEOUT = 25000;

const normalizeConfidence = (raw: unknown): number => {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || n < 0) return 0;
  const pct = n <= 1 ? n * 100 : n;
  return Math.min(100, pct);
};

export interface AnalyzeOptions {
  signal?: AbortSignal;
  onRetry?: (attempt: number) => void;
}

export async function analyzeAudio(
  audio: File | Blob,
  fallbackName: string,
  { signal, onRetry }: AnalyzeOptions = {}
): Promise<{ result: PredictionResult; fileName: string }> {
  const isFile = audio instanceof File;
  const type = audio.type || "audio/webm";
  const fileName = isFile
    ? audio.name
    : `${fallbackName.replace(/\s+/g, "_")}.${extensionForMime(type)}`;

  const delays = [0, 1500, 3500];
  const retries = 2;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timeoutId = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT);

    try {
      // FormData must be rebuilt for every attempt: a consumed body can't be reused.
      const formData = new FormData();
      formData.append("file", audio, fileName);

      const response = await fetch(API_URL, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status >= 500 && attempt < retries) {
          onRetry?.(attempt + 1);
          await new Promise((r) => setTimeout(r, delays[attempt + 1]));
          continue;
        }
        throw new Error(
          response.status === 413
            ? "Audio file is too large for the server."
            : `Server error (${response.status}). Please try again.`
        );
      }

      const data = await response.json().catch(() => null);
      const raw = String(data?.prediction ?? "").toLowerCase();
      if (raw !== "real" && raw !== "fake") {
        throw new Error("Unexpected response from the detection service.");
      }

      return {
        result: { prediction: raw, confidence: normalizeConfidence(data?.confidence) },
        fileName,
      };
    } catch (err) {
      lastError = err;
      // User-initiated cancellation should never be retried.
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

      const e = err as { name?: string; message?: string };
      const isNetwork =
        e?.name === "AbortError" || !!e?.message?.includes("Failed to fetch");

      if (attempt < retries && isNetwork) {
        onRetry?.(attempt + 1);
        await new Promise((r) => setTimeout(r, delays[attempt + 1]));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  throw lastError;
}
