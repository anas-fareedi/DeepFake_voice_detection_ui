import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'

const MAX_FILE_BYTES = 25 * 1024 * 1024
const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024
const ALLOWED_EXTENSIONS = new Set(['wav', 'mp3', 'm4a', 'webm', 'ogg'])
const DETECTOR_URL = 'https://deepfake-voice-detection-1.onrender.com/predict'
const DETECTOR_TIMEOUT_MS = 45_000
const ALLOWED_ORIGINS = new Set([
  'http://localhost:8080',
  'http://localhost:8081',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:8081',
  'https://id-preview--de56063f-b3ac-4451-8650-08d549ce5f01.lovable.app',
  'https://voice-sentinel-scan.lovable.app',
  'https://voicesentinal.anasfareedi.in',
])
const ALLOWED_PREVIEW_HOST_SUFFIXES = [
  '.lovable.app',
  '.lovableproject.com',
  '.lovableproject-dev.com',
  '.gpt-eng.com',
  '.gptengineer.run',
]

const isAllowedOrigin = (origin: string | null) => {
  if (origin === null || ALLOWED_ORIGINS.has(origin)) return true
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' &&
      ALLOWED_PREVIEW_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix))
  } catch {
    return false
  }
}

const makeCorsHeaders = (request: Request) => {
  const headers = new Headers(corsHeaders)
  const origin = request.headers.get('origin')
  headers.set(
    'Access-Control-Allow-Origin',
    origin === null ? '*' : isAllowedOrigin(origin) ? origin : 'null',
  )
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  headers.set('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type')
  headers.set('Vary', 'Origin')
  return headers
}

const jsonResponse = (request: Request, body: unknown, status = 200) => {
  const headers = makeCorsHeaders(request)
  headers.set('Content-Type', 'application/json')
  return new Response(JSON.stringify(body), { status, headers })
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  if (!isAllowedOrigin(origin)) {
    return jsonResponse(request, { error: 'This app origin is not allowed.' }, 403)
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: makeCorsHeaders(request) })
  }

  if (request.method !== 'POST') {
    return jsonResponse(request, { error: 'Use POST to analyze an audio file.' }, 405)
  }

  const requestLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(requestLength) && requestLength > MAX_REQUEST_BYTES) {
    return jsonResponse(request, { error: 'Audio file is too large (max 25 MB).' }, 413)
  }

  let uploadedFile: File | null = null
  try {
    const form = await request.formData()
    const candidate = form.get('file')
    if (candidate instanceof File) uploadedFile = candidate
  } catch {
    return jsonResponse(request, { error: 'Could not read the audio upload.' }, 400)
  }

  if (!uploadedFile) {
    return jsonResponse(request, { error: 'Choose an audio file to analyze.' }, 400)
  }
  if (uploadedFile.size === 0) {
    return jsonResponse(request, { error: 'The audio file is empty.' }, 400)
  }
  if (uploadedFile.size > MAX_FILE_BYTES) {
    return jsonResponse(request, { error: 'Audio file is too large (max 25 MB).' }, 413)
  }

  const extension = uploadedFile.name.split('.').pop()?.toLowerCase() ?? ''
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return jsonResponse(request, { error: 'Use a WAV, MP3, M4A, WebM, or OGG audio file.' }, 415)
  }

  const safeName = uploadedFile.name.replace(/[\r\n/\\]/g, '_').slice(0, 200)
  const upstreamForm = new FormData()
  upstreamForm.append('file', uploadedFile, safeName || `audio.${extension}`)

  const startedAt = Date.now()
  try {
    const upstream = await fetch(DETECTOR_URL, {
      method: 'POST',
      body: upstreamForm,
      signal: AbortSignal.timeout(DETECTOR_TIMEOUT_MS),
    })
    console.info('Detector response', { status: upstream.status, durationMs: Date.now() - startedAt })

    if (!upstream.ok) {
      if (upstream.status === 413) {
        return jsonResponse(request, { error: 'Audio file is too large for the detector.' }, 413)
      }
      return jsonResponse(
        request,
        { error: 'The detector could not process this audio. Please try again.' },
        upstream.status >= 500 ? 502 : 422,
      )
    }

    const result = await upstream.json().catch(() => null)
    const prediction = String(result?.prediction ?? '').toLowerCase()
    const confidence = Number(result?.confidence)
    if (
      (prediction !== 'real' && prediction !== 'fake') ||
      !Number.isFinite(confidence) ||
      confidence < 0
    ) {
      return jsonResponse(request, { error: 'The detector returned an invalid result.' }, 502)
    }

    return jsonResponse(request, { prediction, confidence })
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    console.error('Detector request failed', {
      name: error instanceof Error ? error.name : 'UnknownError',
      durationMs: Date.now() - startedAt,
    })
    return jsonResponse(
      request,
      { error: timedOut ? 'The detector took too long to respond.' : 'The detector is unavailable.' },
      timedOut ? 504 : 502,
    )
  }
})