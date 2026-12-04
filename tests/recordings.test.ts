import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KANA, kanaOf } from '../src/lib/jp/kana-table'
import { clipRate, clipStem, RECORDED_VOICES, recordedValue, recordedVoiceFor } from '../src/lib/recordings'
import { exampleSpeech, SPEECH_TEST, wordSpeech } from '../src/lib/speech-text'

const [first, second] = RECORDED_VOICES

describe('recorded voices', () => {
  it('uses the first recorded voice for "automatic", none for a device voice', () => {
    expect(recordedVoiceFor('')).toBe(first)
    expect(recordedVoiceFor(undefined)).toBe(first)
    expect(recordedVoiceFor(recordedValue(second))).toBe(second)
    expect(recordedVoiceFor('com.apple.voice.compact.ja-JP.Kyoko')).toBeUndefined()
  })

  it('names clips by voice, revision and text', () => {
    expect(clipStem(first, '学校')).toMatch(/^[0-9a-z]{11}$/)
    expect(clipStem(first, ' 学校 ')).toBe(clipStem(first, '学校'))
    expect(clipStem(first, '学校')).not.toBe(clipStem(second, '学校'))
    expect(clipStem(first, '学校')).not.toBe(clipStem({ ...first, rev: first.rev + 1 }, '学校'))
    expect(clipStem(first, 'がっこう')).not.toBe(clipStem(first, '学校'))
  })

  it('plays clips unstretched at the default speech rate', () => {
    expect(clipRate(0.9)).toBeCloseTo(1)
    expect(clipRate(0.6)).toBeCloseTo(2 / 3)
    expect(clipRate(0.1)).toBe(0.5)
    expect(clipRate(5)).toBe(2)
  })
})

// Every built-in text the app speaks, as tools/voices/cli.ts records them.
const vocabDir = join(__dirname, '..', 'data', 'vocab')
const texts = new Set<string>([SPEECH_TEST])
for (const f of readdirSync(vocabDir).filter((f) => /^lesson-\d\d\.json$/.test(f))) {
  for (const w of JSON.parse(readFileSync(join(vocabDir, f), 'utf8')).words) {
    texts.add(wordSpeech(w))
    if (w.example) texts.add(exampleSpeech(w.example.ja))
  }
}
for (const k of KANA) for (const s of ['hira', 'kata'] as const) texts.add(kanaOf(k, s))
texts.delete('')

for (const voice of RECORDED_VOICES) {
  describe(`recordings: ${voice.id}`, () => {
    const dir = join(__dirname, '..', 'public', 'audio', voice.id)
    const index: string[] = existsSync(join(dir, 'index.json')) ? JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) : []
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.m4a')) : []

    it('lists exactly the clip files there are', () => {
      expect(index.length).toBeGreaterThan(0)
      expect([...index].sort()).toEqual(files.map((f) => f.slice(0, -4)).sort())
    })

    it('covers the built-in words and sentences (run `npm run voices` after editing them)', () => {
      const have = new Set(index)
      const missing = [...texts].filter((t) => !have.has(clipStem(voice, t)))
      expect(have.has(clipStem(voice, SPEECH_TEST))).toBe(true)
      // A few edited texts may wait for the next recording run; they fall back to the device's voice meanwhile.
      expect(missing.length, missing.slice(0, 10).join(' / ')).toBeLessThanOrEqual(texts.size * 0.02)
    })
  })
}
