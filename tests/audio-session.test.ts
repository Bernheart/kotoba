import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_3 like Mac OS X)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
let session: { type: string }
let audio: { loop: boolean; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }

async function load(userAgent: string, maxTouchPoints = 5) {
  vi.resetModules()
  session = { type: 'auto' }
  audio = { loop: false, play: vi.fn(() => Promise.resolve()), pause: vi.fn() }
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints, audioSession: session })
  vi.stubGlobal('Audio', vi.fn(function () { return audio })) // prettier-ignore
  return import('../src/lib/audio-session')
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('audio session on iPhone', () => {
  it('holds "playback" with a silent loop while speaking, then hands the audio back', async () => {
    const a = await load(IPHONE)
    a.holdPlayback()
    expect(session.type).toBe('playback')
    expect(audio.loop).toBe(true)
    expect(audio.play).toHaveBeenCalledOnce()
    a.releasePlayback()
    expect(session.type).toBe('playback')
    vi.advanceTimersByTime(5000)
    expect(session.type).toBe('auto')
    expect(audio.pause).toHaveBeenCalled()
  })

  it('speaking again right away keeps the session', async () => {
    const a = await load(IPHONE)
    a.holdPlayback()
    a.releasePlayback()
    a.holdPlayback()
    vi.advanceTimersByTime(5000)
    expect(session.type).toBe('playback')
  })

  it('never blocks the microphone: recording drops "playback" and speech leaves it alone until it ends', async () => {
    const a = await load(IPHONE)
    a.holdPlayback()
    a.beginCapture()
    expect(session.type).toBe('auto')
    expect(audio.pause).toHaveBeenCalled()
    a.holdPlayback()
    expect(session.type).toBe('auto')
    expect(audio.play).toHaveBeenCalledOnce()
    a.endCapture()
    a.holdPlayback()
    expect(session.type).toBe('playback')
  })

  it('treats an iPad as iOS and leaves a Mac alone', async () => {
    const ipad = await load(MAC, 5)
    ipad.holdPlayback()
    expect(session.type).toBe('playback')
    const mac = await load(MAC, 0)
    mac.holdPlayback()
    expect(session.type).toBe('auto')
    expect(audio.play).not.toHaveBeenCalled()
  })

  it('the clip is a valid, truly silent WAV', async () => {
    const wav = (await load(IPHONE)).silentWav()
    expect(String.fromCharCode(...wav.slice(0, 4), ...wav.slice(8, 12))).toBe('RIFFWAVE')
    expect(wav.length).toBe(44 + new DataView(wav.buffer).getUint32(40, true))
    expect(wav.slice(44).every((b) => b === 0x80)).toBe(true)
  })
})
