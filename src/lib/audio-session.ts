// iOS silences page speech on the built-in speaker while the phone is in Silent Mode (headphones still play).
// Media in the "playback" category isn't silenced, so while speaking we ask for that category and loop a silent
// clip: WebKit only switches the category while a media element is really playing. The page can't detect Silent
// Mode, so whether speech follows can only be checked on a phone.

type SessionType = 'auto' | 'playback'
type SessionNavigator = Navigator & { audioSession?: { type: string } }

const RELEASE_MS = 1500

let capturing = false
let silent: HTMLAudioElement | null = null
let releaseTimer: ReturnType<typeof setTimeout> | undefined

/** iPadOS reports itself as a Mac with a touch screen. */
function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
}

function setType(type: SessionType) {
  const session = (navigator as SessionNavigator).audioSession
  try {
    if (session && session.type !== type) session.type = type
  } catch {
    /* older Safari */
  }
}

/** Half a second of 8-bit, 8 kHz mono silence. */
export function silentWav(): Uint8Array<ArrayBuffer> {
  const rate = 8000
  const n = rate / 2
  const bytes = new Uint8Array(44 + n).fill(0x80, 44)
  const v = new DataView(bytes.buffer)
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  ascii(0, 'RIFF')
  v.setUint32(4, 36 + n, true)
  ascii(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate, true)
  v.setUint16(32, 1, true)
  v.setUint16(34, 8, true)
  ascii(36, 'data')
  v.setUint32(40, n, true)
  return bytes
}

/** Call inside the tap, right before speaking. Does nothing while recording: "playback" has no microphone input. */
export function holdPlayback() {
  if (capturing || !isIOS()) return
  clearTimeout(releaseTimer)
  setType('playback')
  if (!silent) {
    silent = new Audio(URL.createObjectURL(new Blob([silentWav()], { type: 'audio/wav' })))
    silent.loop = true
  }
  void silent.play().catch(() => {}) // refused outside a tap (auto-play) until the first tap
}

function stopPlayback() {
  clearTimeout(releaseTimer)
  silent?.pause()
  setType('auto')
}

/** Speech ended: give the audio back to other apps, unless more speech follows right away. */
export function releasePlayback() {
  if (capturing || !isIOS()) return
  clearTimeout(releaseTimer)
  releaseTimer = setTimeout(stopPlayback, RELEASE_MS)
}

/** Call before getUserMedia, and endCapture() once the microphone is released. */
export function beginCapture() {
  capturing = true
  if (isIOS()) stopPlayback()
}

export function endCapture() {
  capturing = false
}
