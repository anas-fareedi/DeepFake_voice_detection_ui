import { supabase } from "@/integrations/supabase/client";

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
const ATTEMPT_TIMEOUT = 55000;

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

      const { data, error } = await supabase.functions.invoke<{
        prediction?: unknown;
        confidence?: unknown;
      }>("voice-predict", {
        body: formData,
        signal: controller.signal,
      });

      if (error) {
        if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

        const errorResponse = error.context instanceof Response ? error.context : null;
        const status = errorResponse?.status;
        const contextError = error.context instanceof Error ? error.context : null;
        const isNetworkError =
          error.name === "FunctionsFetchError" ||
          contextError?.name === "AbortError" ||
          contextError?.message.includes("Failed to fetch");

        if ((status === 413)) {
          throw new Error("Audio file is too large for the server.");
        }
        if (((status !== undefined && status >= 500) || isNetworkError) && attempt < retries) {
          onRetry?.(attempt + 1);
          await new Promise((r) => setTimeout(r, delays[attempt + 1]));
          continue;
        }
        const responseBody = errorResponse
          ? await errorResponse
              .clone()
              .json()
              .catch(() => null)
          : null;
        const backendMessage =
          responseBody && typeof responseBody.error === "string"
            ? responseBody.error
            : null;
        throw new Error(
          backendMessage || (status !== undefined
            ? `Detector error (${status}). Please try again.`
            : "Couldn't connect to the detector. Please try again.")
        );
      }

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

/* ---------------------------------------------------------------
 * WAV encoding
 * Mobile browsers (iOS Safari especially) record AAC/MP4 or Opus.
 * Simply re-labelling that blob as "audio/wav" produces a payload the
 * detector cannot decode, which surfaced as a load/analyze error on
 * phones. We decode locally and emit a genuine 16-bit PCM WAV instead.
 * ------------------------------------------------------------- */

export const getAudioContext = (options?: AudioContextOptions): AudioContext => {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) throw new Error("Web Audio is not supported in this browser.");
  return new Ctor(options);
};

const TARGET_SAMPLE_RATE = 16000;

const encodeWav = (samples: Float32Array, sampleRate: number): Blob => {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
};

/** Downmix to mono and resample with linear interpolation. */
const toMonoResampled = (buffer: AudioBuffer, targetRate: number): Float32Array => {
  const channels = buffer.numberOfChannels;
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < buffer.length; i++) mono[i] += data[i] / channels;
  }
  if (Math.abs(buffer.sampleRate - targetRate) < 1) return mono;

  const ratio = buffer.sampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(mono.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = mono[idx] ?? 0;
    const b = mono[idx + 1] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
};

/** Converts any recorded/encoded audio blob into a real 16 kHz mono WAV. */
export async function convertToWav(blob: Blob): Promise<Blob> {
  const arrayBuffer = await blob.arrayBuffer();
  const ctx = getAudioContext();
  try {
    const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
      // Callback form keeps older Safari happy.
      const maybePromise = ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(resolve, reject);
      }
    });
    const samples = toMonoResampled(decoded, TARGET_SAMPLE_RATE);
    if (samples.length === 0) throw new Error("Empty audio");
    return encodeWav(samples, TARGET_SAMPLE_RATE);
  } finally {
    ctx.close().catch(() => undefined);
  }
}
