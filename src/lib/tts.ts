// Japanese text-to-speech via the Web Speech API.
// iOS rules: speech must start inside a user gesture (call speak() synchronously from the tap handler),
// and the voice list is unreliable (ja-JP voices may be missing from getVoices() yet still work via utterance.lang).

import { useSyncExternalStore } from 'react'

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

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

function score(v: SpeechSynthesisVoice): number {
  const i = PREFERRED.findIndex((p) => v.name.includes(p))
  let s = i >= 0 ? 100 - i : 0
  if (/enhanced|premium|拡張|高品質/i.test(v.name)) s += 50
  if (v.localService) s += 5
  return s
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

/**
 * Safari (iOS 17+) mutes page audio with the ring/silent switch unless the page asks for a "playback" audio session,
 * like a music app. Learners usually keep the phone on silent, so ask for it before speaking.
 */
function requestPlaybackSession() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  try {
    if (session && session.type !== 'playback') session.type = 'playback'
  } catch {
    /* older Safari / other browsers */
  }
}

/** Speak Japanese text. Must be called directly from a user gesture on iOS. */
export async function speak(
  text: string,
  opts: { rate?: number; voiceURI?: string; onEnd?: () => void } = {},
): Promise<SpeakResult> {
  if (!ttsSupported || !text) return 'unsupported'
  const synth = window.speechSynthesis
  requestPlaybackSession()
  // WebKit can drop an utterance queued right after cancel() when nothing was playing — only cancel real speech.
  if (synth.speaking || synth.pending) synth.cancel()
  if (!jaVoices.length) loadVoices()
  const rate = opts.rate ?? 0.9
  const voice = pickVoice(opts.voiceURI)
  let res = await play(utter(text, rate, voice), opts.onEnd)
  let retried = false
  // A voice picked from getVoices() can be stale after an iOS update; fall back to the system's ja-JP voice.
  if (res.result !== 'ok' && voice) {
    retried = true
    synth.cancel()
    if (synth.paused) synth.resume()
    res = await play(utter(text, rate, undefined), opts.onEnd)
  }
  lastReport = { ...res, voice: voice?.name, voices: jaVoices.length, retried }
  return res.result
}

export function stopSpeaking() {
  if (ttsSupported) window.speechSynthesis.cancel()
}

/** iOS only lets speech start from a user gesture; a silent utterance inside a tap unlocks later auto-play. */
export function unlockSpeech() {
  if (!ttsSupported) return
  requestPlaybackSession()
  const u = new SpeechSynthesisUtterance(' ')
  u.volume = 0
  u.lang = 'ja-JP'
  window.speechSynthesis.speak(u)
}
