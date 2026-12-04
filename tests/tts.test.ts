import { describe, expect, it } from 'vitest'
import { voiceLabel } from '../src/lib/tts'

const v = (name: string, voiceURI: string) => ({ name, voiceURI })

describe('voiceLabel', () => {
  it('keeps a unique name as is', () => {
    const kyoko = v('Kyoko', 'com.apple.voice.compact.ja-JP.Kyoko')
    expect(voiceLabel(kyoko, [kyoko, v('Otoya', 'com.apple.voice.compact.ja-JP.Otoya')])).toBe('Kyoko')
  })

  it('tells same-named iPhone voices apart by the quality in their id', () => {
    const small = v('Kyoko', 'com.apple.voice.super-compact.ja-JP.Kyoko')
    const mid = v('Kyoko', 'com.apple.voice.compact.ja-JP.Kyoko')
    const big = v('Kyoko', 'com.apple.voice.enhanced.ja-JP.Kyoko')
    const all = [small, mid, big]
    expect(all.map((x) => voiceLabel(x, all))).toEqual(['Kyoko (Super-compact)', 'Kyoko (Compact)', 'Kyoko (Enhanced)'])
  })

  it('numbers twins it cannot tell apart', () => {
    const a = v('Kyoko', 'com.apple.ttsbundle.Kyoko-compact')
    const b = v('Kyoko', 'com.apple.voice.compact.ja-JP.Kyoko')
    expect([voiceLabel(a, [a, b]), voiceLabel(b, [a, b])]).toEqual(['Kyoko #1', 'Kyoko #2'])
  })
})
