# Kotoba 言葉

A personal Japanese vocabulary trainer that follows **Genki (3rd ed.) lessons 1–23**: the *normal* list is each lesson's vocabulary list (about 1,200 words), the *extended* list (Settings → Word list) adds the rest of the textbook's word index (about 1,700 in total). It is dark-mode first, phone-first and works offline. Progress syncs between Mac and iPhone.

- **Spaced repetition like Anki.** Anki's classic scheduler (SM-2 with Anki's default options: steps 1m → 10m, graduating at 1 day, then intervals grow by the card's ease), with Anki-style session order (a "10m" card really waits 10 minutes). FSRS is available in Settings. Also sibling burying, leech rescue with mnemonics, and new words gated by your current Genki lesson.
- **Practice modes.** Multiple choice, typing (romaji→kana as you type), listening, shadowing with record and compare, cloze, sentence builder, a matching game, a kana trainer, a conjugation trainer, a weak-words deck and a 5-minute session.
- **Word library.** Search kanji, kana, romaji, English or Polish. Filter, group, and sort (gojūon order, weakest first, and more). Furigana can be toggled, and every word and example sentence has audio.
- **EN / PL** interface and meanings.

> The word list follows the Genki 3rd-edition lessons 1–23 (each word in the lesson that introduces it, with reading-section words tagged `reading`). The meanings (EN/PL) and example sentences were **written for this app**; they are **not** copied from the textbook. Entries marked with a yellow dot ("Please verify") are ones I wasn't sure about. They are listed in [`data/VERIFY.md`](data/VERIFY.md) and appear under *Words → Filter → Needs check*. Import your own lesson lists to match your course exactly (see below).

---

## Run it locally

```bash
npm install
npm run dev          # http://localhost:5173 (also reachable from your phone on the same Wi-Fi via the printed network URL)
npm run check        # type check + unit tests (Anki SM-2 + FSRS scheduling, session order, sync merge, importer, conjugations, vocabulary validator)
npm run e2e          # Playwright: iPhone-size WebKit + desktop Chromium, screenshots in e2e/screenshots/
npm run build        # production PWA in dist/
```

## Put it online (GitHub Pages)

The workflow in `.github/workflows/deploy.yml` builds, tests and deploys on every push to `main`. It only needs to be set up once:

```bash
gh repo create Bernheart/kotoba --public --source=. --remote=origin --push
```

```bash
gh api -X POST repos/Bernheart/kotoba/pages -f build_type=workflow
```

```bash
git push
```

After 1–2 minutes the app is live at **https://bernheart.github.io/kotoba/**. You can watch the build in the repo's **Actions** tab.

The repo has to be public for free GitHub Pages. It contains only the code and the generated vocabulary. Your own words and progress stay in the app, never in the repo. For a private repo, use Cloudflare Pages instead: connect the repo, set the build command to `npm run build`, the output folder to `dist`, and the env var `BASE_PATH=/`.

## Install on your iPhone (do this before you start studying)

1. Open **https://bernheart.github.io/kotoba/** in **Safari**.
2. Tap **Share** (□↑), then **Add to Home Screen**, then **Add**.
3. Open Kotoba from the Home Screen. It runs full screen, offline, like a native app.

**Storage on iOS:**
- **Separate storage.** A Home Screen app keeps its data separately from Safari. Progress made in a Safari tab does **not** carry over to the installed app, so install first, or move your data with sync or a backup.
- **Eviction.** Safari can delete website data after about 7 days without visits. Installed Home Screen apps are much safer (the app asks for persistent storage; check *Settings → Data & backup → Storage*).
- **Backups.** Still keep sync on, or export a backup now and then.

On the Mac, any browser works. In Chrome or Edge you can also use *Install app* from the address bar.

## Sync Mac ⇄ iPhone (Supabase, free)

Sync is optional. Without it the app works fully offline on one device. Setup takes about 10 minutes, once:

1. Create a free account and project at <https://supabase.com>. Any region is fine. Save the database password somewhere.
2. Open **SQL Editor**, then **New query**. Paste the contents of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
3. Go to **Authentication → Sign In / Providers → Email**. Keep Email enabled, turn **off "Confirm email"**, and save.
4. Go to **Project Settings → API keys** (older dashboards: **API**). Copy the **Project URL** and the **publishable / anon key**. Never use the `service_role` or secret key in the app.
5. Put both into the app. Either:
   - paste them in **Settings → Sync between devices** on each device, or
   - once, for everyone: add them as repository **variables** `SUPABASE_URL` and `SUPABASE_ANON_KEY` under *GitHub → repo → Settings → Secrets and variables → Actions → Variables*, then re-run the deploy.
6. On the first device: enter your email and a password, then tap **Create account**. On the other device, use **Sign in** with the same details. You stay signed in on both.
7. Optional lock-down once both devices are signed in: in **Authentication → Sign In / Providers**, turn off **"Allow new users to sign up"**, so nobody else can create accounts in your project.

**Already set up sync before kanji practice?** Run [`supabase/schema.sql`](supabase/schema.sql) once more in the SQL Editor (it is safe to re-run). It lets the server store kanji stats. Until then everything else keeps syncing, and *Settings → Sync* shows a note that kanji stats are waiting.

**Why a password and not an email link?** On iOS the Home Screen app keeps its storage separately from Safari. A login link from an email opens in Safari, so it signs in Safari, not the app. The app also has an **Email code** option (a 6-digit code typed into the app). It only works if you set up **custom SMTP** (Authentication → Emails, e.g. Gmail with an app password, or Resend), because Supabase's built-in mailer no longer lets you edit templates to include `{{ .Token }}`.

**How sync works:**
- **Local-first.** Everything is saved locally first. Sync runs on launch, when you come back online, when the app returns to the foreground, a few seconds after you answer, and when you tap *Sync now*.
- **Conflicts.** For each card, word and setting, the newest edit wins (by timestamp). Review history is append-only, so no answer is ever lost.
- **Free-tier pause.** Supabase pauses free projects after 7 days without activity. Daily use keeps it awake, and so does the *Keep Supabase awake* workflow once the repo variables are set. If it does pause, the app keeps working locally and shows a hint. Click **Restore** in the Supabase dashboard and sync resumes.

## Backup (works without sync)

Go to **Settings → Data & backup → Export backup**.
- **On iPhone:** the share sheet opens. Choose **Save to Files**, then **iCloud Drive**.
- **On Mac:** the backup downloads as a `.json` file.

**Restore from backup** can *merge* the file into the device (newest wins) or *replace* everything on it. The Today screen reminds you to back up after 7 days (30 if sync is working).

## Adding your own words

- **One word:** go to **Words → ＋**. Type romaji and it turns into kana (the iPhone Japanese keyboard works too). Add meanings in EN/PL, and the type is guessed for you. An example sentence is optional.
- **Many words:** go to **Words → ⇧ (Import)**. Paste text or pick a file. The importer understands:
  - TSV or CSV like `だいがく⇥college; university` or `"おかね","money"`
  - kanji lists like `"午前","(ごぜん)\nA. M."`, `"東","higashi (ひがし)\neast"`, `一日（ついたち）` or `一\tいち`
  - lists with an example after the word (`"ありがとう ほんとうに ありがとう","thank you Thank you, really."`)
  - Anki exports with `漢字[かんじ]` furigana, files with a header row (Japanese / Reading / English / Polish / Type / Lesson / Tags), and JSON arrays

  The lesson is taken from the file name (`genki7.csv` → lesson 7). Words you already have are merged instead of duplicated, so a kanji list upgrades your kana entries to their kanji form. Rows without a reading can be fixed inline before importing.
- **Into the built-in data:** edit `data/vocab/lesson-NN.json`. Example sentences use a small markup:
  `{毎日|まいにち} {日本語|にほんご}を *{勉強します|べんきょうします}*。`
  - `{漢字|かな}` adds furigana; okurigana is aligned automatically.
  - Spaces split the sentence into builder tiles.
  - `*…*` marks the word for cloze.

  `npm run check` validates the files.

## Custom decks (e.g. words from a show)

A JSON import whose words carry `"deck": "<id>"` creates a **separate deck**:
- its own tile under *Study* and *Today*, opening `#/review?deck=<id>`;
- new words in `frequency` order (rank 1 first), with no lesson gating;
- its own *New words per day in decks* limit (default 10);
- same scheduler, leech handling and sync as everything else, but never mixed into the main reviews, due counts or the 5-minute session;
- the *Words* filter and every practice mode get a chip for the deck;
- example sentences can carry a `ref` (e.g. `S1E3 · 12:34`), shown under the sentence.

Deck words are stored as your own words, so they live only in your browser and your sync, never in this repo.

[`tools/arcane`](tools/arcane/README.md) mines such a deck from your own subtitle files: frequency ranking, a coverage report, one unique line per word. Subtitles and the generated deck stay outside the repo.

**asbplayer:** *Settings → Data & backup → Words for asbplayer* saves all your words as asbplayer's word-list JSON, each with a status:
- **Unknown / Learning:** show-deck words (e.g. Arcane's top 300), not trained / trained.
- **Graduated / Young:** lesson words, your own words and `-known` decks, not trained / trained.
- **Mature:** anything Kotoba counts as known (held 21+ days).
- **Ignored:** names decks and NETFLIX. Grammar decks are left out.

In asbplayer, clear *Settings → Annotation → Word Browser* once, then use *Import Words → Import From File* (Yomitan must be running). asbplayer colours the subtitles by these statuses and shows how much of an episode you know. Re-import every week or two; statuses only move up.

## Single-file version (offline on the Mac)

```bash
npm run build:single   # → dist-single/kotoba.html (≈1.2 MB, everything inlined)
```

Double-click the file to open it in Chrome or Safari on the Mac. What's different in this mode:
- **No service worker or install, no web fonts.** It falls back to the system's Hiragino fonts.
- **Fragile storage.** Pages opened from `file://` get browser storage that some browsers wipe or isolate, so the app shows a warning. Export backups.
- **Sync** works if you're online, but it isn't recommended here.
- **Not for iPhone.** The Files app opens HTML in Quick Look, which won't run the app properly. Use the hosted PWA on the phone.

## Audio

Every built-in word, example sentence and kana has a recording, made with [VOICEVOX](https://voicevox.hiroshiba.jp) (**VOICEVOX:青山龍星**, **VOICEVOX:No.7**; pick one under *Settings → Audio*). Recordings play like any media, so on iPhone they also play in Silent Mode. A clip is fetched the first time it plays and then kept for offline use.

Anything without a recording (your own words, say) uses the Web Speech API. **On iPhone**, Silent Mode mutes it on the speaker, and Safari only offers the built-in voices (e.g. Kyoko), not ones downloaded in Settings. If you hear nothing, go to *Settings → Accessibility → Spoken Content → Voices → Japanese* and download a voice. **On a Mac**, go to *System Settings → Accessibility → Spoken Content → System voice → Manage Voices… → Japanese*. iOS only allows sound after a tap, so the first sound in a session always comes from a button.

To re-record after editing words or sentences, start the [VOICEVOX engine](https://github.com/VOICEVOX/voicevox_engine/releases) (it listens on port 50021) and run `npm run voices`. Only new or changed texts are recorded, and clips no longer used are deleted. Words are read from their kanji, for a better pitch accent; where VOICEVOX reads a kanji differently from the furigana, that part is read from the kana. Recording needs ffmpeg with the macOS AAC encoder.

## Keyboard shortcuts (Mac)

| Key | Action |
|---|---|
| Space | Reveal the answer |
| 1–4 | Again, hard, good, easy |
| ← / → | Again / good |
| P | Play audio |
| F | Toggle furigana |
| Z | Undo |
| / | Search the library |
| Esc | Exit |

## Sharing with classmates

The site is public, so anyone with the link can use it. Each person's progress lives in their own browser, there's no tracking, and nothing is sent anywhere unless they sign in to sync.

- **Sync is private.** It uses the owner's Supabase project, and visitors see a "Private sync" notice instead of a sign-in form. To keep it that way, turn off **Allow new users to sign up** in Supabase (Authentication → Sign In / Providers). A classmate who wants sync can create a free project of their own (steps above) and use **Settings → Sync → Use my own Supabase**.
- **New visitors** get a one-time welcome screen: language, current Genki lesson, how to install, and a reminder to back up.
- **Disclaimer.** The vocabulary and example sentences were written for this app with AI help and proofread, but not by a teacher. They are not official course material and may contain mistakes. The app is not affiliated with Genki or The Japan Times; "Genki" is used only to describe which lessons the words belong to.

## Kanji (Genki I, lessons 3–12)

*Study → Kanji* (or the Kanji section on *Words*) opens the 145 kanji of Genki I's reading-and-writing section, by lesson. Tap a kanji for its readings (on in katakana, kun in hiragana), meaning, every example word from the book (★ = highlighted in the book), a stroke-order animation and writing practice:

- **Kanji quiz:** word → type the reading, word → meaning, kanji → meaning, kanji → reading. Choose lessons, count and question types; *Weak kanji first* puts the ones you miss most at the front. It is a quiz, not spaced repetition: kanji never show up in Flashcards or due counts.
- **Writing:** *Draw & check* checks each stroke's direction and order and shows the correct stroke after a miss; *Free draw* lets you write from memory, compare with the model and grade yourself.
- Right/wrong counts per kanji and per word sync like the rest and are part of the backup.

The kanji data was transcribed from the textbook pages into [`data/kanji/`](data/kanji/). Genki has English meanings only, so the Polish ones were written for the app: see [`data/kanji/VERIFY.md`](data/kanji/VERIFY.md). Stroke data comes from [KanjiVG](https://kanjivg.tagaini.net) (© Ulrich Apel, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)); `node scripts/kanji-strokes.mjs` regenerates `data/kanji/strokes.json` for the kanji in the lesson files.

## How it's built

- Vite, React 19, TypeScript, Tailwind CSS 4 and Motion.
- Dexie (IndexedDB) for local storage, Anki's SM-2 (own implementation, `src/lib/srs/sm2.ts`) or ts-fsrs (FSRS-6) for scheduling, WanaKana for romaji→kana input.
- vite-plugin-pwa (Workbox) for the PWA, and Supabase (lazy-loaded) for sync.

Data model and decisions: see `src/lib/types.ts`, `src/lib/db.ts`, `src/lib/srs/`, `src/lib/sync/` and `supabase/schema.sql`.
