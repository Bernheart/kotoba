// Pre-recorded Japanese audio (VOICEVOX), played through an <audio> element.
// Unlike page speech, media elements play on iPhone in Silent Mode, and they don't depend on the phone's voices.
// Clips live in public/audio/<voice>/<stem>.m4a; <stem> hashes the exact text the app speaks, so an edited word
// simply has no clip until `npm run voices` re-records it, and speech falls back to the phone's voice.
// No top-level DOM access: tools/voices/cli.ts imports this module in Node.

export interface RecordedVoice {
  id: string
  name: string
  /** Required by the voice's terms wherever the audio is used. */
  credit: string
  /** VOICEVOX style id. */
  speaker: number
  /** Bump to re-record every clip (new file names, so cached old clips are never played). */
  rev: number
}

export const RECORDED_VOICES: RecordedVoice[] = [
  { id: 'aoyama', name: '青山龍星', credit: 'VOICEVOX:青山龍星', speaker: 13, rev: 1 },
  { id: 'no7', name: 'No.7', credit: 'VOICEVOX:No.7', speaker: 30, rev: 1 },
]

/** Clips are recorded at this VOICEVOX speed, so the default speech rate plays them unstretched. */
export const RECORDING_SPEED = 0.9

/** Settings value for a recorded voice (device voices use their voiceURI). */
export const recordedValue = (v: RecordedVoice) => `rec:${v.id}`

/** The recorded voice a voice setting asks for: "" (automatic) means the first one; a device voice means none. */
export function recordedVoiceFor(setting: string | undefined): RecordedVoice | undefined {
  if (!setting) return RECORDED_VOICES[0]
  return RECORDED_VOICES.find((v) => recordedValue(v) === setting)
}

// cyrb53: a fast 53-bit string hash (public domain, bryc).
function cyrb53(str: string): number {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

export function clipStem(voice: RecordedVoice, text: string): string {
  return cyrb53(`${voice.id}:${voice.rev}\n${text.trim()}`).toString(36).padStart(11, '0')
}

/** Playback rate for a clip, given the app's speech rate (1 = the recording as is). */
export function clipRate(rate: number): number {
  return Math.min(2, Math.max(0.5, rate / RECORDING_SPEED))
}

// ---- browser playback ------------------------------------------------------------------------------------------

const CACHE = 'kotoba-audio'
const MAX_BLOBS = 120
const manifests = new Map<string, Set<string>>()
const loadingManifests = new Map<string, Promise<void>>()
const blobs = new Map<string, string>() // clip url → object URL, oldest first
let el: HTMLAudioElement | null = null
let unlocked = false
let playing: { token: number; onEnd?: () => void } | null = null
let token = 0

const base = () => `${import.meta.env.BASE_URL}audio/`

export function loadRecordings(voice: RecordedVoice): Promise<void> {
  let p = loadingManifests.get(voice.id)
  if (!p) {
    p = fetch(`${base()}${voice.id}/index.json`)
      .then((r) => (r.ok ? (r.json() as Promise<string[]>) : []))
      .then((stems) => void manifests.set(voice.id, new Set(stems)))
      .catch(() => void loadingManifests.delete(voice.id))
    loadingManifests.set(voice.id, p)
  }
  return p
}

/** URL of the clip for this text, if the voice has one (and its list has loaded). */
export function clipUrl(voice: RecordedVoice, text: string): string | undefined {
  const stem = clipStem(voice, text)
  return manifests.get(voice.id)?.has(stem) ? `${base()}${voice.id}/${stem}.m4a` : undefined
}

const pending = new Map<string, Promise<string>>()

/** An object URL for the clip: from memory, the offline cache or the network (one request per clip at a time). */
function clipBlob(url: string): Promise<string> {
  const hit = blobs.get(url)
  if (hit) {
    blobs.delete(url)
    blobs.set(url, hit)
    return Promise.resolve(hit)
  }
  let p = pending.get(url)
  if (!p) {
    p = loadBlob(url).finally(() => pending.delete(url))
    pending.set(url, p)
  }
  return p
}

async function loadBlob(url: string): Promise<string> {
  const cache = 'caches' in window ? await caches.open(CACHE).catch(() => undefined) : undefined
  let res = await cache?.match(url)
  if (!res) {
    res = await fetch(url)
    if (!res.ok) throw new Error(`${res.status}`)
    await cache?.put(url, res.clone()).catch(() => {})
  }
  const blob = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'audio/mp4' }))
  blobs.set(url, blob)
  if (blobs.size > MAX_BLOBS) {
    const [oldUrl, oldBlob] = blobs.entries().next().value!
    blobs.delete(oldUrl)
    URL.revokeObjectURL(oldBlob)
  }
  return blob
}

/** Fetch a clip ahead of time (e.g. when a card appears), so the tap plays it at once. */
export function prefetchClip(voice: RecordedVoice | undefined, text: string) {
  const url = voice && clipUrl(voice, text)
  if (url) void clipBlob(url).catch(() => {})
}

function silentWav(): string {
  const n = 800 // 0.1 s at 8 kHz, 8-bit mono
  const b = new Uint8Array(44 + n)
  const v = new DataView(b.buffer)
  const str = (o: number, s: string) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + n, true)
  str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 8000, true)
  v.setUint32(28, 8000, true)
  v.setUint16(32, 1, true)
  v.setUint16(34, 8, true)
  str(36, 'data')
  v.setUint32(40, n, true)
  b.fill(0x80, 44)
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))
}

function audio(): HTMLAudioElement {
  if (!el) {
    el = new Audio()
    el.preload = 'auto'
  }
  return el
}

/**
 * iOS lets a media element play without a tap only after it has played inside one. Call from a tap: later clips,
 * fetched asynchronously or started from a timer, can then play.
 */
export function unlockRecordings() {
  if (unlocked || typeof window === 'undefined') return
  unlocked = true
  const a = audio()
  a.src = silentWav()
  void a.play().catch(() => {})
}

/** Stop the clip that is playing, if any. */
export function stopRecording() {
  el?.pause()
  const prev = playing
  playing = null
  prev?.onEnd?.()
}

/**
 * Play the recorded clip for this text. Returns null when there is no clip (use the phone's voice instead), else
 * whether playback started. Call from the tap itself: the part before the first await unlocks iOS playback.
 */
export function playClip(voice: RecordedVoice, text: string, rate: number, onEnd?: () => void): Promise<boolean> | null {
  const url = clipUrl(voice, text)
  if (!url) return null
  stopRecording()
  const mine = ++token
  playing = { token: mine, onEnd }
  const a = audio()
  const ready = blobs.get(url)
  if (!ready) unlockRecordings()
  const start = (src: string): Promise<boolean> => {
    if (playing?.token !== mine) return Promise.resolve(true) // a newer clip took over
    const end = () => {
      if (playing?.token !== mine) return
      playing = null
      onEnd?.()
    }
    a.onended = end
    // A failed load also rejects play() below, and the caller falls back to the phone's voice (which calls onEnd).
    a.onerror = () => {
      if (playing?.token === mine) playing = null
    }
    a.src = src
    a.defaultPlaybackRate = a.playbackRate = clipRate(rate)
    a.preservesPitch = true
    return a.play().then(
      () => true,
      () => {
        if (playing?.token === mine) playing = null
        return false
      },
    )
  }
  if (ready) return start(ready)
  return clipBlob(url).then(start, () => {
    if (playing?.token === mine) playing = null
    return false
  })
}
