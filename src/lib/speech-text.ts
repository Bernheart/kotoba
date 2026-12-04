// The exact strings the app speaks. Recorded clips are looked up by these, so tools/voices/cli.ts uses the same ones.
import { stripMarkup } from './jp/markup'

export const SPEECH_TEST = 'こんにちは。日本語の勉強、がんばりましょう！'

export function wordSpeech(w: { kana: string; tts?: string }): string {
  return (w.tts ?? w.kana).replace(/[～〜]/g, '')
}

export function exampleSpeech(ja: string): string {
  return stripMarkup(ja)
}
