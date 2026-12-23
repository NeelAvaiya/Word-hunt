# Echo Hunter

A voice-controlled English pronunciation game for the browser. Alien ships carrying
English words fly toward your ship; say a word out loud to destroy its alien.

- **Pronounce mode**: say the word shown on the alien (homophones such as "write" for "right" count).
- **Synonym mode**: say a word with the same meaning ("big" → "large"). The shown word does not count.
- **Sound twins**: pairs that differ by one sound (sheep / ship). You must sound closer to the marked word than to its twin.
- **Coach**: after a miss it says what it heard and how to make the right sound.
- **Weak words**: missed words come back until each is said clearly 3 times.
- **Sentence boss**: read a whole sentence aloud at the end of every wave.
- **Interview mission**: an alien captain asks 3 questions (general or React). See your speed, filler words and missed key points.
- **Speaking round**: talk for 45 seconds, then see your speed, variety and filler words.
- **Daily goal**: 5 minutes a day, with a streak and a 7-day chart. Saved in this browser only; there is no server.
- Easy / Medium / Hard word lists (50 words each), 5 lives, combo multiplier up to x5, a new wave every 10 kills.
- **Forgiving listening**: words that sound almost the same as one on screen also count ("pig" for "big").
  Switch to **Strict** for exact words only. Pick your accent: Indian, American, British or Australian.
- **Synonym helper**: a corner panel gives clues with missing letters (`s_m_le`). Tap one to open it, or tick **Full words** to always see the answers.
- **Golden aliens** give triple points and repair a life; 6 kills in a row set off an **Echo Blast**.
- Tap the speaker icon on an alien to hear the word; the game slows down while it plays.
- **Typing mode** for browsers without speech recognition, or if you deny the microphone.

Static site: Vite + TypeScript, Canvas 2D, Web Speech API, Web Audio API, `localStorage`.
No backend, no image or sound files. The font (Chakra Petch) is bundled.

## Run

Requires Node.js 18 or newer.

```bash
npm install
npm run dev       # http://localhost:5173
```

The microphone only works on **HTTPS or `localhost`**. To test on a phone, either deploy
the build to an HTTPS host or open the dev server through an HTTPS tunnel
(for example `npx localtunnel --port 5173` or `cloudflared tunnel --url http://localhost:5173`).
Opening `http://<your-lan-ip>:5173` on a phone works only in typing mode.

## Test

```bash
npm test          # Vitest unit tests: matcher, game rules, word deck, word data
```

## Build and deploy

```bash
npm run build     # type-checks, then writes static files to dist/
npm run preview   # serve dist/ locally to check it
```

`dist/` is plain static files with relative paths, so it can be hosted anywhere that
serves HTTPS: GitHub Pages, Netlify, Vercel, Cloudflare Pages, S3 + CloudFront, or
any web server. Upload the contents of `dist/`; no server configuration is needed.

## Supported browsers

| Browser | Voice | Typing |
| --- | --- | --- |
| Chrome (desktop, Android) | Yes | Yes |
| Edge (desktop) | Yes | Yes |
| Safari (macOS 14.1+, iOS 14.5+) | Yes | Yes |
| Firefox (desktop, Android) | No: falls back to typing mode | Yes |
| Other Chromium browsers (Brave, Opera, Samsung Internet) | Varies; typing mode if unavailable | Yes |

Notes:
- Chrome and Edge send microphone audio to an online speech service, so voice mode
  needs an internet connection. A network error is shown if that service is unreachable.
- On Android, Chrome may play a short beep each time recognition restarts after silence.

## Project structure

```
src/
  main.ts               bootstrapping, screen switching, wiring
  data/words.ts         150 word entries (word, level, synonyms, homophones, meaning)
  data/misheard.ts      what recognisers often write instead of each word
  speech/matcher.ts     pure normalising and matching functions
  speech/phonetic.ts    sound codes and similarity for misheard words
  speech/recognizer.ts  SpeechRecognition wrapper (auto-restart, error mapping)
  speech/speaker.ts     speechSynthesis wrapper (mutes matching while speaking)
  data/twins.ts         sound pairs and how to make each sound
  data/sentences.ts     boss sentences and speaking topics
  progress.ts           weak words, daily minutes and streak
  speech/coach.ts       turns a mishearing into a tip
  data/interview.ts     interview questions and their key points
  speech/interview.ts   scores an answer from its transcript
  speech/talk.ts        measures a short talk
  game/rules.ts         pure rules: lives, score, combo, waves, difficulty curve
  game/deck.ts          no-repeat word deck
  game/game.ts          game loop (requestAnimationFrame + delta time)
  game/entities.ts      ship / alien / laser / particle data and helpers
  game/render.ts        canvas drawing: ships, aliens, weapon, effects
  game/backdrop.ts      nebula, planet, parallax stars, warp
  game/attract.ts       live scene behind the menus
  game/sfx.ts           Web Audio sound effects
  ui/                   HUD, screens, DOM helpers
```
