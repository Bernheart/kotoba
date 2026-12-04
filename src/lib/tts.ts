// Japanese text-to-speech via the Web Speech API.
// iOS rules: speech must start inside a user gesture (call speak() synchronously from the tap handler),
// and the voice list is unreliable (ja-JP voices may be missing from getVoices() yet still work via utterance.lang).
// Safari on iOS lists only the built-in voices (not ones downloaded in Settings), and Silent Mode mutes page speech
// on the speaker: speech runs in Safari's own audio session, which the page can't switch to playback.

import { useSyncExternalStore } from 'react'
import { loadRecordings, playClip, RECORDED_VOICES, recordedVoiceFor, stopRecording, unlockRecordings } from './recordings'

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
/** Recorded clips need only an <audio> element; the phone's voice covers text without a clip. */
export const speechSupported = ttsSupported || (typeof window !== 'undefined' && 'Audio' in window)

let allVoices: SpeechSynthesisVoice[] = []
let jaVoices: SpeechSynthesisVoice[] = []
let loaded = false
const listeners = new Set<() => void>()

const PREFERRED = ['Kyoko', 'O-ren', 'Otoya', 'Hattori', 'Google 日本語', 'Nanami', 'Keita', 'Ayumi', 'Haruka', 'Ichiro', 'Sayaka']

function loadVoices() {
  if (!ttsSupported) return
  allVoices = window.speechSynthesis.getVoices()
  jaVoices = allVoices
    .filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ja'))
    .sort((a, b) => score(b) - score(a))
  if (allVoices.length) loaded = true
  snapshot = { voices: jaVoices, loaded, anyVoices: allVoices.length > 0 }
  listeners.forEach((f) => f())
}

type VoiceInfo = Pick<SpeechSynthesisVoice, 'name' | 'voiceURI'>

// iOS names every Kyoko just "Kyoko"; the quality is only in the id (com.apple.voice.compact.ja-JP.Kyoko).
const QUALITIES: [RegExp, string, number][] = [
  [/premium|高品質/i, 'Premium', 60],
  [/enhanced|拡張/i, 'Enhanced', 50],
  [/super-compact/i, 'Super-compact', 0],
  [/compact/i, 'Compact', 10],
]

function quality(v: VoiceInfo): { label: string; bonus: number } | undefined {
  const q = QUALITIES.find(([re]) => re.test(v.name) || re.test(v.voiceURI))
  return q && { label: q[1], bonus: q[2] }
}

function score(v: SpeechSynthesisVoice): number {
  const i = PREFERRED.findIndex((p) => v.name.includes(p))
  let s = i >= 0 ? 100 - i : 0
  s += quality(v)?.bonus ?? 0
  if (v.localService) s += 5
  return s
}

/** The voice's name, plus its quality when another voice in the list has the same name. */
export function voiceLabel(v: VoiceInfo, voices: readonly VoiceInfo[]): string {
  const twins = voices.filter((x) => x.name === v.name)
  if (twins.length < 2) return v.name
  const q = quality(v)?.label
  const unique = twins.filter((x) => quality(x)?.label === q).length === 1
  if (q && unique && !v.name.toLowerCase().includes(q.toLowerCase())) return `${v.name} (${q})`
  return `${v.name} #${twins.indexOf(v) + 1}`
}

let snapshot = { voices: jaVoices, loaded, anyVoices: false }

if (ttsSupported) {
  loadVoices()
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
  // Safari sometimes never fires voiceschanged — poll briefly.
  let tries = 0
  const poll = setInterval(() => {
    loadVoices()
    if (loaded || ++tries > 20) clearInterval(poll)
  }, 250)
  // iOS can leave the synth stuck after the app is backgrounded.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.speechSynthesis.cancel()
  })
}
if (typeof window !== 'undefined') {
  RECORDED_VOICES.forEach((v) => void loadRecordings(v))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopRecording()
  })
}

export function useJapaneseVoices() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => snapshot,
    () => snapshot,
  )
}

export function pickVoice(uri?: string): SpeechSynthesisVoice | undefined {
  if (uri) {
    const v = jaVoices.find((x) => x.voiceURI === uri)
    if (v) return v
  }
  return jaVoices[0]
}

export type SpeakResult = 'ok' | 'unsupported' | 'error' | 'silent'

/** What happened to the last utterance — shown in Settings → Audio to diagnose a silent phone. */
export interface SpeechReport {
  result: SpeakResult
  error?: string
  voice?: string
  /** Credit of the recorded voice, when a recording played instead of the phone's voice. */
  recording?: string
  voices: number
  retried: boolean
}
let lastReport: SpeechReport | null = null
export const lastSpeechReport = () => lastReport

let current: SpeechSynthesisUtterance | null = null

function utter(text: string, rate: number, voice: SpeechSynthesisVoice | undefined) {
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'
  if (voice) u.voice = voice
  u.rate = rate
  return u
}

function play(u: SpeechSynthesisUtterance, onEnd?: () => void): Promise<{ result: SpeakResult; error?: string }> {
  const synth = window.speechSynthesis
  current = u
  return new Promise((resolve) => {
    let started = false
    const timer = setTimeout(() => {
      // No start event in time: either no voice, or the engine is stuck.
      if (!started && current === u) resolve({ result: 'silent' })
    }, 1500)
    u.onstart = () => {
      started = true
      clearTimeout(timer)
      resolve({ result: 'ok' })
    }
    u.onend = () => {
      clearTimeout(timer)
      if (!started) resolve({ result: 'ok' })
      onEnd?.()
    }
    u.onerror = (e) => {
      clearTimeout(timer)
      // "interrupted"/"canceled" happen when we start a new utterance — not a failure.
      if (e.error === 'interrupted' || e.error === 'canceled') resolve({ result: 'ok' })
      else resolve({ result: 'error', error: e.error })
      onEnd?.()
    }
    // A synth left paused (app backgrounded) swallows new utterances on iOS.
    if (synth.paused) synth.resume()
    synth.speak(u)
  })
}

/** Speak Japanese text: a recorded clip when there is one, else the phone's voice. Call it from the tap on iOS. */
export async function speak(
  text: string,
  opts: { rate?: number; voiceURI?: string; onEnd?: () => void } = {},
): Promise<SpeakResult> {
  if (!text || typeof window === 'undefined') return 'unsupported'
  const rate = opts.rate ?? 0.9
  const recorded = recordedVoiceFor(opts.voiceURI)
  if (recorded) {
    if (ttsSupported && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) window.speechSynthesis.cancel()
    // Synchronous up to its first await, so the tap still counts on iOS.
    const clip = playClip(recorded, text, rate, opts.onEnd)
    if (clip && (await clip)) {
      lastReport = { result: 'ok', recording: recorded.credit, voices: jaVoices.length, retried: false }
      return 'ok'
    }
  }
  if (!ttsSupported) return 'unsupported'
  stopRecording()
  const synth = window.speechSynthesis
  // WebKit can drop an utterance queued right after cancel() when nothing was playing — only cancel real speech.
  if (synth.speaking || synth.pending) synth.cancel()
  if (!jaVoices.length) loadVoices()
  const voice = pickVoice(recorded ? undefined : opts.voiceURI)
  let res = await play(utter(text, rate, voice), opts.onEnd)
  let retried = false
  // A voice picked from getVoices() can be stale after an iOS update; fall back to the system's ja-JP voice.
  if (res.result !== 'ok' && voice) {
    retried = true
    synth.cancel()
    if (synth.paused) synth.resume()
    res = await play(utter(text, rate, undefined), opts.onEnd)
  }
  lastReport = { ...res, voice: voice && voiceLabel(voice, jaVoices), voices: jaVoices.length, retried }
  return res.result
}

export function stopSpeaking() {
  stopRecording()
  if (ttsSupported) window.speechSynthesis.cancel()
}

/** iOS only lets speech start from a user gesture; a silent utterance inside a tap unlocks later auto-play. */
export function unlockSpeech() {
  unlockRecordings()
  if (!ttsSupported) return
  const u = new SpeechSynthesisUtterance(' ')
  u.volume = 0
  u.lang = 'ja-JP'
  window.speechSynthesis.speak(u)
}
