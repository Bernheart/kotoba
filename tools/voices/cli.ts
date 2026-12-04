/**
 * Record every built-in text the app speaks (words, example sentences, kana, the Settings test) with VOICEVOX.
 *
 *   npm run voices -- [--voice aoyama] [--engine http://127.0.0.1:50021] [--jobs 3] [--check]
 *
 * Needs a running VOICEVOX engine (https://github.com/VOICEVOX/voicevox_engine) and ffmpeg with the AudioToolbox
 * AAC encoder (macOS). Writes public/audio/<voice>/<stem>.m4a plus index.json, records only missing clips and
 * deletes clips no text uses any more. Text is read from its kanji for a better pitch accent; where VOICEVOX reads a
 * kanji differently from our furigana, that part is read from the kana. --check only reports readings.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { toKatakana, toRomaji } from 'wanakana'
import { KANA, kanaOf } from '../../src/lib/jp/kana-table'
import { parseMarkup } from '../../src/lib/jp/markup'
import { clipStem, RECORDED_VOICES, RECORDING_SPEED, type RecordedVoice } from '../../src/lib/recordings'
import { exampleSpeech, SPEECH_TEST, wordSpeech } from '../../src/lib/speech-text'

interface Seg {
  text: string
  /** Kana for a kanji segment, used when VOICEVOX misreads the kanji. */
  reading?: string
}

interface Job {
  /** What the app passes to speak() — the clip's key. */
  text: string
  /** A misread word falls back to its kana as a whole; a sentence only for the misread kanji. */
  kind: 'word' | 'sentence'
  /** What VOICEVOX reads: kanji where we have them, for a better pitch accent. */
  segs: Seg[]
  /** Expected reading, in kana. */
  reading: string
}

interface VocabWord {
  id: string
  japanese: string
  kana: string
  tts?: string
  example?: { ja: string }
}

const root = resolve('.') // npm run voices runs from the repo root
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : undefined
}
const engine = arg('engine') ?? 'http://127.0.0.1:50021'
const jobsAtOnce = Number(arg('jobs') ?? 3)
const checkOnly = process.argv.includes('--check')
const voices = arg('voice') ? RECORDED_VOICES.filter((v) => v.id === arg('voice')) : RECORDED_VOICES
if (!voices.length) throw new Error(`unknown voice; known: ${RECORDED_VOICES.map((v) => v.id).join(', ')}`)

const PLAIN_WORD = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+$/u
const HAS_KANJI = /[\p{Script=Han}々]/u
const sentenceSegs = (ja: string): Seg[] => parseMarkup(ja).segs.map((s) => (s.reading ? { text: s.text, reading: s.reading } : { text: s.text }))

function collectJobs(): Job[] {
  const jobs = new Map<string, Job>()
  const add = (job: Job) => {
    const had = jobs.get(job.text)
    // Homophones (はし: 橋, 箸) share one clip: read the kana, which favours neither.
    if (had && had.segs.map((s) => s.text).join('') !== job.segs.map((s) => s.text).join('')) had.segs = [{ text: had.reading }]
    else if (!had) jobs.set(job.text, job)
  }
  const dir = join(root, 'data/vocab')
  for (const f of readdirSync(dir).filter((f) => /^lesson-\d+\.json$/.test(f)).sort()) {
    const { words } = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { words: VocabWord[] }
    for (const w of words) {
      const text = wordSpeech(w)
      const jp = w.japanese.replace(/[～〜]/g, '')
      const kanji = PLAIN_WORD.test(jp) && HAS_KANJI.test(jp)
      if (text) add({ text, kind: 'word', segs: [kanji ? { text: jp, reading: text } : { text }], reading: text })
      if (w.example) {
        const s = parseMarkup(w.example.ja)
        add({ text: exampleSpeech(w.example.ja), kind: 'sentence', segs: sentenceSegs(w.example.ja), reading: s.kana })
      }
    }
  }
  for (const item of KANA)
    for (const script of ['hira', 'kata'] as const) {
      const text = kanaOf(item, script)
      add({ text, kind: 'word', segs: [{ text }], reading: text })
    }
  const test = 'こんにちは。{日本語|にほんご}の{勉強|べんきょう}、がんばりましょう！'
  if (parseMarkup(test).plain !== SPEECH_TEST) throw new Error('SPEECH_TEST changed: update its markup here')
  add({ text: SPEECH_TEST, kind: 'sentence', segs: sentenceSegs(test), reading: parseMarkup(test).kana })
  return [...jobs.values()]
}

/** Dialogue labels ("A：", "ケン：") are for the eye; the recording skips them. */
const unlabel = (s: string) => s.replace(/(^|[。！？」\s])[^。！？、\s：]{1,10}：/g, '$1')

// Compare readings as sounds: long vowels (こう = こお = こー) and を/お, づ/ず, ぢ/じ are equal; in sentences
// also は/わ and へ/え, which may be particles.
const SAME: Record<string, string> = { ヲ: 'オ', ヅ: 'ズ', ヂ: 'ジ' }
const PARTICLES: Record<string, string> = { ハ: 'ワ', ヘ: 'エ' }
const VOWEL: Record<string, string> = { a: 'ア', i: 'イ', u: 'ウ', e: 'エ', o: 'オ' }
function sound(kana: string, loose: boolean): string {
  let out = ''
  let vowel = ''
  for (const ch of toKatakana(kana).replace(/[^ァ-ヴー]/g, '')) {
    let c = SAME[ch] ?? (loose ? PARTICLES[ch] : undefined) ?? ch
    if (c === 'ー' && vowel) c = vowel
    else if (c === 'ウ' && (vowel === 'オ' || vowel === 'ウ')) c = vowel
    else if (c === 'イ' && vowel === 'エ') c = vowel
    out += c
    const r = c === 'ッ' || c === 'ン' ? '' : toRomaji(c).slice(-1)
    vowel = VOWEL[r] ?? ''
  }
  return out
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = row
  }
  return prev[b.length]
}

interface Query {
  kana: string
  speedScale: number
  prePhonemeLength: number
  postPhonemeLength: number
  outputSamplingRate: number
}

async function query(text: string, voice: RecordedVoice): Promise<Query> {
  const url = `${engine}/audio_query?${new URLSearchParams({ text, speaker: String(voice.speaker) })}`
  const res = await fetch(url, { method: 'POST' })
  if (!res.ok) throw new Error(`audio_query ${res.status}: ${text}`)
  return (await res.json()) as Query
}

/**
 * VOICEVOX's query for a job, read from the kanji when it reads them as we do. Otherwise, in a sentence, swaps in the
 * kana of the kanji segment that helps most (日本 → にほん) until the reading fits, so the rest keeps its kanji; a
 * word is read from hiragana or, when that is misparsed (じゅうはちふん → じゅう・は・ち・ふん), from katakana,
 * which VOICEVOX reads literally.
 */
async function readJob(job: Job, voice: RecordedVoice, report: string[]): Promise<Query> {
  const input = (asKana: Set<number>) => unlabel(job.segs.map((s, i) => (asKana.has(i) && s.reading ? s.reading : s.text)).join(''))
  const goal = sound(unlabel(job.reading), true)
  const first = await query(input(new Set()), voice)
  let q = first
  let d = distance(sound(q.kana, true), goal)
  if (d > 0 && job.kind === 'sentence') {
    const asKana = new Set<number>()
    while (d > 0) {
      let best: { i: number; q: Query; d: number } | undefined
      for (let i = 0; i < job.segs.length; i++) {
        if (!job.segs[i].reading || asKana.has(i)) continue
        const q2 = await query(input(new Set([...asKana, i])), voice)
        const d2 = distance(sound(q2.kana, true), goal)
        if (!best || d2 < best.d) best = { i, q: q2, d: d2 }
      }
      if (!best || best.d >= d) break
      asKana.add(best.i)
      q = best.q
      d = best.d
    }
  } else if (d > 0) {
    // Judged strictly: here は is ha, so a misparsed particle doesn't pass.
    const strict = sound(job.reading, false)
    const phrases = (x: Query) => x.kana.split(/[/、]/).length
    const rank = (x: Query) => distance(sound(x.kana, false), strict) * 100 + phrases(x)
    const options = [first, await query(toKatakana(job.reading), voice)]
    if (job.segs.some((s) => s.reading)) options.push(await query(job.reading, voice))
    q = options.reduce((a, b) => (rank(b) < rank(a) ? b : a))
    d = distance(sound(q.kana, false), strict)
  }
  if (q !== first || d > 0) report.push(`${d > 0 ? '✗' : '✓'} ${job.text}\n    expected ${job.reading}\n    kanji    ${first.kana}\n    used     ${q.kana}`)
  return q
}

async function synthesize(q: Query, voice: RecordedVoice, out: string) {
  const body = { ...q, speedScale: RECORDING_SPEED, prePhonemeLength: 0.05, postPhonemeLength: 0.1, outputSamplingRate: 24000 }
  const res = await fetch(`${engine}/synthesis?speaker=${voice.speaker}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`synthesis ${res.status}`)
  const wav = Buffer.from(await res.arrayBuffer())
  await new Promise<void>((done, fail) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', 'pipe:0', '-c:a', 'aac_at', '-b:a', '32k', '-movflags', '+faststart', '-f', 'mp4', `${out}.part`]
    const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'inherit'] })
    ff.on('error', fail)
    // Written under another name first, so a stopped run never leaves a cut-off clip behind.
    ff.on('close', (code) => (code === 0 ? (renameSync(`${out}.part`, out), done()) : fail(new Error(`ffmpeg exited ${code}`))))
    ff.stdin.end(wav)
  })
}

async function record(voice: RecordedVoice, jobs: Job[]) {
  const dir = join(root, 'public/audio', voice.id)
  mkdirSync(dir, { recursive: true })
  for (const f of readdirSync(dir)) if (f.endsWith('.part')) unlinkSync(join(dir, f)) // left by a stopped run
  const wanted = new Map(jobs.map((j) => [clipStem(voice, j.text), j]))
  const todo = checkOnly ? jobs : jobs.filter((j) => !existsSync(join(dir, `${clipStem(voice, j.text)}.m4a`)))
  const report: string[] = []
  let done = 0
  const queue = [...todo]
  await Promise.all(
    Array.from({ length: jobsAtOnce }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const q = await readJob(job, voice, report)
        if (!checkOnly) await synthesize(q, voice, join(dir, `${clipStem(voice, job.text)}.m4a`))
        if (++done % 200 === 0) console.log(`${voice.id}: ${done}/${todo.length}`)
      }
    }),
  )
  const fixed = report.filter((r) => r.startsWith('✓')).length
  if (checkOnly) {
    console.log(report.join('\n'))
    console.log(`${voice.id}: ${jobs.length} texts, ${fixed} fixed with kana, ${report.length - fixed} still read differently`)
    return
  }
  let removed = 0
  for (const f of readdirSync(dir)) {
    if (f.endsWith('.m4a') && !wanted.has(f.slice(0, -4))) {
      unlinkSync(join(dir, f))
      removed++
    }
  }
  const stems = [...wanted.keys()].filter((s) => existsSync(join(dir, `${s}.m4a`))).sort()
  writeFileSync(join(dir, 'index.json'), JSON.stringify(stems) + '\n')
  if (report.length) console.log(report.join('\n'))
  console.log(`${voice.id}: ${todo.length} recorded (${fixed} fixed with kana, ${report.length - fixed} read differently), ${removed} removed, ${stems.length} clips`)
}

async function main() {
  if (!existsSync(join(root, 'data/vocab'))) throw new Error('run from the repo root: npm run voices')
  const jobs = collectJobs()
  console.log(`${jobs.length} texts`)
  for (const voice of voices) await record(voice, jobs)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
