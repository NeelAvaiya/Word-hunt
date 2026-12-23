// Bootstrapping, screen switching and wiring between speech, game and UI.
import '@fontsource/chakra-petch/latin-500.css';
import '@fontsource/chakra-petch/latin-700.css';
import './style.css';
import { SENTENCES } from './data/sentences';
import { TWIN_PAIRS } from './data/twins';
import { WORDS, wordsForLevel, type Level, type WordEntry } from './data/words';
import { startAttract } from './game/attract';
import { TwinDeck, WordDeck } from './game/deck';
import { Game, type WordSource } from './game/game';
import { accuracy } from './game/rules';
import { Sfx } from './game/sfx';
import { addPractice, loadProgress, markClear, markWeak, saveProgress, streak } from './progress';
import { coach } from './speech/coach';
import { SOUND_MATCH_FINAL, SOUND_MATCH_INTERIM, SOUND_MATCH_RETRY, tokenize } from './speech/matcher';
import { soundSimilarity } from './speech/phonetic';
import { Recognizer, type RecognizerResult } from './speech/recognizer';
import { Speaker } from './speech/speaker';
import { ACCENTS, getHighScore, loadSettings, PLAY_MODES, saveSettings, submitHighScore } from './storage';
import { $ } from './ui/dom';
import { Hints } from './ui/hints';
import { Hud } from './ui/hud';
import { renderGameOver, setPauseVisible, showScreen, type ScreenName } from './ui/screens';
import { InterviewMission } from './ui/interview';
import { TalkRound } from './ui/talk';
import { renderToday } from './ui/today';

type InputMode = 'voice' | 'typing';

const isReady = (word: string) => word === 'already' || soundSimilarity(word, 'ready') >= 0.8;
/** Text that has not changed for this long is treated as finished; browsers can take seconds. */
const SETTLE_MS = 300;
/** Two near misses on one alien within this time count as a hit. */
const RETRY_MS = 7000;
/** A word heard again just after its kill is a late repeat, not a wrong answer. */
const LATE_REPEAT_MS = 3000;

const voiceSupported = Recognizer.isSupported();
const settings = loadSettings();
const sfx = new Sfx();
sfx.enabled = settings.sound;
const speaker = new Speaker();
const recognizer = new Recognizer();
recognizer.lang = settings.accent;
const hud = new Hud();
const hints = new Hints(speaker.supported, settings.fullHints);
hints.onFullWords = (on) => {
  settings.fullHints = on;
  saveSettings(settings);
};
hints.onHear = (word) => speaker.speak(word);
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

// One deck per level for the whole page session, so words do not repeat
// across "Play again" until the level's list is used up.
const decks: Record<Level, WordDeck> = {
  easy: new WordDeck(wordsForLevel('easy')),
  medium: new WordDeck(wordsForLevel('medium')),
  hard: new WordDeck(wordsForLevel('hard')),
};

const twinDeck = new TwinDeck(TWIN_PAIRS);
const sentenceDecks: Record<Level, string[]> = { easy: [], medium: [], hard: [] };

/** A random boss sentence; none repeats until the level's list is used up. */
function nextSentence(): string {
  const pile = sentenceDecks[settings.difficulty];
  if (pile.length === 0) pile.push(...SENTENCES[settings.difficulty]);
  return pile.splice(Math.floor(Math.random() * pile.length), 1)[0];
}

const progress = loadProgress();
const allEntries = new Map<string, WordEntry>([...TWIN_PAIRS.flat(), ...WORDS].map((e) => [e.word, e]));
/** Weak words are mixed with a few others so there is always enough to say. */
const WEAK_DECK_MIN = 10;

function deckFor(): WordSource {
  if (settings.mode === 'twins') {
    twinDeck.reset();
    return twinDeck;
  }
  if (settings.mode === 'weak') {
    const weak = Object.keys(progress.weak).flatMap((w) => allEntries.get(w) ?? []);
    const extra = wordsForLevel(settings.difficulty)
      .filter((e) => !weak.includes(e))
      .sort(() => Math.random() - 0.5)
      .slice(0, Math.max(0, WEAK_DECK_MIN - weak.length));
    if (weak.length > 0) return new WordDeck([...weak, ...extra]);
  }
  return decks[settings.difficulty];
}

const isStrict = () => !settings.forgiving || settings.mode === 'twins';
const matchMode = () => (settings.mode === 'synonym' ? 'synonym' : 'pronounce');

let screen: ScreenName = 'start';
let inputMode: InputMode = voiceSupported ? 'voice' : 'typing';
let pauseVisible = false;
let pausedByVisibility = false;
let micWasOnWhenHidden = false;

const canvas = $<HTMLCanvasElement>('#game-canvas');
const typeForm = $<HTMLFormElement>('#type-form');
const typeInput = $<HTMLInputElement>('#type-input');

const game = new Game(
  canvas,
  {
    onStats: (s, mult) => hud.setStats(s.lives, s.score, mult, s.wave),
    onLifeLost: (entry, left) => {
      if (entry && settings.mode !== 'synonym') markWeak(progress, entry.word);
      const what = entry ? `missed: ${entry.word}` : 'The boss got away!';
      hud.toast(left > 0 ? what : `${what} Out of lives!`, 'bad');
    },
    onBoss: (b) => showBoss(b),
    // The canvas banner announces the wave.
    onWave: () => hud.clearToast(),
    onFocus: (f) => hints.show(f),
    onGameOver: () => finishGame(),
  },
  sfx,
);

// ------------------------------------------------------------------ misheard words

/** After this many failed tries on one alien, forgiving mode lets the player past. */
const STUCK_TRIES = 3;
let stuck = { id: -1, tries: 0 };
/** Word on the alien -> everything the browser heard instead, for this game. */
const misheard = new Map<string, Set<string>>();

function noteMisheard(entry: WordEntry | undefined, text: string): void {
  if (!entry) return;
  const heard = misheard.get(entry.word) ?? new Set<string>();
  heard.add(text.toLowerCase().slice(0, 40));
  misheard.set(entry.word, heard);
}

const misheardLines = () => [...misheard].map(([word, heard]) => `${word} → heard: ${[...heard].join(', ')}`);

function renderMisheard(): void {
  $('#misheard').hidden = misheard.size === 0;
  $('#btn-copy-misheard').textContent = 'Copy list';
  $('#misheard-list').replaceChildren(
    ...misheardLines().map((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      return li;
    }),
  );
}

$('#btn-copy-misheard').addEventListener('click', () => {
  navigator.clipboard?.writeText(misheardLines().join('\n')).then(
    () => ($('#btn-copy-misheard').textContent = 'Copied'),
    () => ($('#btn-copy-misheard').textContent = 'Could not copy'),
  );
});

// ------------------------------------------------------------------ boss panel

let bossText = '';

function showBoss(b: { words: readonly string[]; hit: readonly boolean[] } | null): void {
  $('#boss').hidden = !b;
  bossText = b ? b.words.join(' ') : '';
  $('#boss-words').replaceChildren(
    ...(b?.words ?? []).flatMap((w, i) => {
      const span = document.createElement('span');
      span.textContent = w;
      if (b?.hit[i]) span.className = 'said';
      return [span, ' '];
    }),
  );
}

$('#boss-hear').hidden = !speaker.supported;
$('#boss-hear').addEventListener('click', () => {
  if (bossText) speaker.speak(bossText);
});

// ------------------------------------------------------------------ practice time

const talk = new TalkRound(recognizer);
const interview = new InterviewMission(recognizer, speaker, reducedMotion?.matches ?? false);
talk.onFinish = interview.onFinish = (words) => {
  if (addPractice(progress, new Date(), 0, words)) celebrateGoal();
  saveProgress(progress);
};

function celebrateGoal(): void {
  sfx.wave();
  const days = streak(progress, new Date());
  hud.toast(`Daily goal done! ${days} ${days === 1 ? 'day' : 'days'} in a row`, 'good', 4000);
}

let unsaved = 0;
setInterval(() => {
  const playing = screen === 'game' && game.isRunning && !game.isPaused;
  if (!playing && !(screen === 'talk' && talk.isTalking) && !(screen === 'interview' && interview.isTalking)) return;
  if (addPractice(progress, new Date(), 1, 0)) celebrateGoal();
  if (++unsaved >= 5) {
    unsaved = 0;
    saveProgress(progress);
  }
}, 1000);

// ------------------------------------------------------------------ navigation

function go(name: ScreenName): void {
  screen = name;
  showScreen(name);
}

function goStart(): void {
  talk.cancel();
  interview.close();
  saveProgress(progress);
  recognizer.stop();
  game.stop();
  speaker.cancel();
  hidePause();
  go('start');
  refreshStart();
}

const MODE_HINTS = {
  pronounce: 'Say the word shown on each alien.',
  synonym: 'Say a word that means the same (e.g. "big" → "large"). The shown word does not count.',
  twins: 'Two words, one different sound (sheep / ship). Say the marked one. Sounding like the other one is a miss.',
  weak: 'Words you missed before. Say each one clearly 3 times to clear it.',
};

function refreshStart(): void {
  $<HTMLInputElement>(`input[name="mode"][value="${settings.mode}"]`).checked = true;
  $<HTMLInputElement>(`input[name="difficulty"][value="${settings.difficulty}"]`).checked = true;
  $('#mode-hint').textContent =
    MODE_HINTS[settings.mode] +
    (settings.mode === 'weak' && Object.keys(progress.weak).length === 0 ? ' You have none yet, so you will get normal words.' : '');
  renderToday(progress, new Date());
  $('#start-high').textContent = String(getHighScore(settings.mode, settings.difficulty));
  const sound = $('#btn-sound');
  sound.textContent = `Sound: ${settings.sound ? 'on' : 'off'}`;
  sound.setAttribute('aria-pressed', String(settings.sound));
  $<HTMLSelectElement>('#accent').value = settings.accent;
  $<HTMLInputElement>(`input[name="match"][value="${settings.forgiving ? 'forgiving' : 'strict'}"]`).checked = true;
}

// ------------------------------------------------------------------ mic check

function openMicCheck(): void {
  go('mic');
  hideMicError();
  $('#btn-mic-anyway').hidden = true;
  $('#mic-heard').textContent = 'heard: …';
  recognizer.resetError();
  // Called synchronously inside the Start click, so it counts as a user gesture.
  recognizer.start();
  updateMicIndicators();
}

function showMicError(message: string): void {
  $('#mic-error-text').textContent = message;
  $('#mic-error').hidden = false;
  $('#btn-mic-anyway').hidden = true;
}

function hideMicError(): void {
  $('#mic-error').hidden = true;
}

function handleMicCheckResult(r: RecognizerResult): void {
  $('#mic-heard').textContent = `heard: ${r.alternatives[0]}`;
  if (r.alternatives.some((a) => tokenize(a).some(isReady))) {
    sfx.confirm();
    beginGame('voice');
  }
}

// ------------------------------------------------------------------ game flow

/** What has been done so far with one growing recognition result. */
interface Heard {
  consumed: Set<string>;
  kills: number;
  timer?: ReturnType<typeof setTimeout>;
}
const heardByKey = new Map<string, Heard>();
let lastKillAt = -Infinity;
let nearly = { id: -1, at: -Infinity, tries: 0 };

function resetResultTracking(): void {
  for (const h of heardByKey.values()) clearTimeout(h.timer);
  heardByKey.clear();
  lastKillAt = -Infinity;
  nearly = { id: -1, at: -Infinity, tries: 0 };
}

function beginGame(mode: InputMode): void {
  inputMode = mode;
  sfx.setQuiet(mode === 'voice');
  hidePause();
  go('game');
  resetResultTracking();
  misheard.clear();
  stuck = { id: -1, tries: 0 };
  hints.enabled = settings.mode === 'synonym';
  hud.setHeard('');
  hud.clearToast();
  typeForm.hidden = mode !== 'typing';
  typeInput.value = '';
  if (mode === 'voice') {
    if (!recognizer.isWanted) {
      recognizer.resetError();
      recognizer.start();
    }
  } else {
    recognizer.stop();
  }
  game.start(
    {
      mode: matchMode(),
      difficulty: settings.difficulty,
      twins: settings.mode === 'twins',
      nextSentence,
      reducedMotion: reducedMotion?.matches ?? false,
    },
    deckFor(),
  );
  updateMicIndicators();
  if (mode === 'typing') requestAnimationFrame(() => typeInput.focus({ preventScroll: true }));
}

function handleGameResult(r: RecognizerResult): void {
  // The mic is off while a word is played; this only catches results already on their way.
  if (!game.isAcceptingInput || speaker.isMuting()) return;

  const text = r.alternatives[0].trim();
  hud.setHeard(text);
  let heard = heardByKey.get(r.key);
  if (!heard) {
    heard = { consumed: new Set(), kills: 0 };
    heardByKey.set(r.key, heard);
  }
  clearTimeout(heard.timer);
  if (game.isBossTime) {
    // Reading a sentence: every new word counts, and nothing is ever "wrong".
    const hits = game.submitBoss(r.alternatives);
    if (hits > 0) heard.kills += hits;
    lastKillAt = performance.now();
    if (r.isFinal) heardByKey.delete(r.key);
    return;
  }
  // Interim results are checked too, so a kill lands as soon as the word is heard.
  tryMatch(heard, r.alternatives, r.isFinal ? SOUND_MATCH_FINAL : SOUND_MATCH_INTERIM);

  if (!r.isFinal) {
    const h = heard;
    h.timer = setTimeout(() => tryMatch(h, r.alternatives, SOUND_MATCH_FINAL), SETTLE_MS);
    return;
  }
  heardByKey.delete(r.key);
  if (heard.kills === 0 && tokenize(text).length > 0 && performance.now() - lastKillAt > LATE_REPEAT_MS) {
    const now = performance.now();
    if (settings.mode === 'twins') {
      twinMissed(heard, r.alternatives);
      return;
    }
    const id = settings.forgiving ? game.nearMiss(r.alternatives, SOUND_MATCH_RETRY) : null;
    if (id !== null && id === nearly.id && now - nearly.at < RETRY_MS) {
      // Same alien, second honest try: the recogniser is the problem, not the player.
      tryMatch(heard, r.alternatives, SOUND_MATCH_RETRY);
      nearly = { id: -1, at: -Infinity, tries: 0 };
      if (heard.kills > 0) return;
    }
    if (id !== null) nearly = { id, at: now, tries: 1 };
    const target = game.target;
    noteMisheard(id !== null ? game.entryOf(id) : target?.entry, text);
    if (target && settings.forgiving && settings.mode !== 'synonym') {
      stuck = { id: target.id, tries: stuck.id === target.id ? stuck.tries + 1 : 1 };
      if (stuck.tries >= STUCK_TRIES && game.passTarget(heard.consumed)) {
        markWeak(progress, target.entry.word);
        creditKill(target.entry, false);
        lastKillAt = now;
        hud.toast(`Good effort! “${target.entry.word}” is saved to your weak words`, 'good', 3000);
        return;
      }
    }
    game.registerWrong();
    sfx.wrong();
    const aim = id !== null ? game.entryOf(id) : game.target?.entry;
    // With several aliens up and no near match, any tip would be a guess.
    if (aim && settings.mode !== 'synonym' && (id !== null || game.alienCount === 1)) hud.coach(coach(text, aim), false);
    else hud.toast(id !== null ? `so close! heard '${text}', say it again` : `no match: heard '${text}'`, 'bad');
  }
}

/** After this many misses on one twin, the player moves on. */
const TWIN_TRIES = 3;

const triesOn = (id: number | undefined) => (id === nearly.id ? nearly.tries : 0);

/** The marked twin was not hit: explain the sound, and be kinder on the next try. */
function twinMissed(heard: Heard, alternatives: string[]): void {
  const target = game.target;
  if (!target) return;
  const tries = triesOn(target.id) + 1;
  nearly = { id: target.id, at: performance.now(), tries };
  noteMisheard(target.entry, alternatives[0]);
  markWeak(progress, target.entry.word);
  if (tries >= TWIN_TRIES && game.passTarget(heard.consumed)) {
    creditKill(target.entry, false);
    lastKillAt = performance.now();
    hud.toast(`Good effort! “${target.entry.word}” is saved to your weak words`, 'good', 3000);
    return;
  }
  game.registerWrong();
  sfx.wrong();
  hud.coach(coach(alternatives[0], target.entry), false);
}

/** `clear` means the word itself was heard, not just something close to it. */
function creditKill(entry: WordEntry | undefined, clear: boolean): void {
  addPractice(progress, new Date(), 0, 1);
  if (!entry || !clear || settings.mode === 'synonym') return;
  if (markClear(progress, entry.word)) hud.toast(`“${entry.word}” learned! Off your weak list.`, 'good', 3000);
}

function tryMatch(heard: Heard, alternatives: string[], minScore: number): void {
  if (!game.isAcceptingInput || game.isBossTime) return;
  let hits = 0;
  if (settings.mode === 'twins') {
    // Text that is still changing must be exact; settled text may be a sound-alike.
    const settled = minScore <= SOUND_MATCH_FINAL && heard.kills < tokenize(alternatives[0]).length;
    for (const m of game.submitTwin(alternatives, heard.consumed, triesOn(game.target?.id), settled)) {
      hits += 1;
      creditKill(game.entryOf(m.id), m.clear);
    }
  } else {
    for (const m of game.submit(alternatives, heard.consumed)) {
      hits += 1;
      creditKill(game.entryOf(m.id), true);
    }
  }
  // One spoken word may only cause one sound-alike kill, however often its text is revised.
  if (hits === 0 && !isStrict() && heard.kills < tokenize(alternatives[0]).length) {
    for (const m of game.submitSoundAlike(alternatives, heard.consumed, minScore)) {
      hits += 1;
      const entry = game.entryOf(m.id);
      creditKill(entry, false);
      if (entry && settings.mode !== 'synonym') hud.coach(coach(m.token, entry), true, 2400);
    }
  }
  if (hits > 0) {
    heard.kills += hits;
    lastKillAt = performance.now();
  }
}

/** Top-left arrow: one step back. A running game is paused first, so a stray tap never ends it. */
function goBack(): void {
  if (screen !== 'game') goStart();
  else if (!pauseVisible) {
    pauseGame();
    $('#pause-title').textContent = 'Leave this game?';
  }
}

for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', goBack);

function pauseGame(errorMessage?: string): void {
  if (screen !== 'game' || !game.isRunning) return;
  game.pause();
  recognizer.stop();
  speaker.cancel();
  pausedByVisibility = false;
  pauseVisible = true;
  $('#pause-title').textContent = 'Paused';
  const err = $('#pause-error');
  err.hidden = !errorMessage;
  $('#pause-error-text').textContent = errorMessage ?? '';
  $('#btn-pause-typing').hidden = inputMode === 'typing';
  setPauseVisible(true);
  updateMicIndicators();
}

function hidePause(): void {
  pauseVisible = false;
  setPauseVisible(false);
}

function resumeGame(): void {
  hidePause();
  if (inputMode === 'voice') {
    recognizer.resetError();
    recognizer.start();
  }
  game.resume();
  updateMicIndicators();
  if (inputMode === 'typing') typeInput.focus({ preventScroll: true });
}

function switchToTyping(): void {
  inputMode = 'typing';
  sfx.setQuiet(false);
  recognizer.stop();
  typeForm.hidden = false;
  hidePause();
  game.resume();
  updateMicIndicators();
  hud.toast('Typing mode: type the word and press Enter', 'info', 2600);
  requestAnimationFrame(() => typeInput.focus({ preventScroll: true }));
}

function finishGame(): void {
  saveProgress(progress);
  recognizer.stop();
  speaker.cancel();
  typeInput.blur();
  const s = game.state;
  const isNewHigh = submitHighScore(settings.mode, settings.difficulty, s.score);
  renderGameOver({
    score: s.score,
    highScore: getHighScore(settings.mode, settings.difficulty),
    isNewHigh,
    accuracy: accuracy(s),
    kills: s.kills,
    wave: s.wave,
    bestStreak: s.bestStreak,
    missed: s.missed,
    canSpeak: speaker.supported,
    onHear: (word) => speaker.speak(word),
  });
  renderMisheard();
  $('#btn-practise').hidden = Object.keys(progress.weak).length === 0;
  go('over');
}

// ------------------------------------------------------------------ speech wiring

function micLabel(status: string): string {
  return status === 'listening' ? 'listening' : status === 'error' ? 'mic error' : status === 'starting' ? 'mic starting' : 'mic off';
}

function updateMicIndicators(): void {
  const status = recognizer.status;
  const micCheck = $('#mic-status');
  micCheck.dataset.status = status;
  $('#mic-status-label').textContent = micLabel(status);
  if (inputMode === 'typing') hud.setMic('typing');
  else if (speaker.isMuting()) hud.setMic('muted');
  else hud.setMic(status);
}

recognizer.onStatus = (status) => {
  updateMicIndicators();
  talk.status(status);
  interview.status(status);
  if (screen === 'mic' && status === 'listening' && $('#mic-error').hidden) {
    $('#btn-mic-anyway').hidden = false;
  }
};

recognizer.onVoice = (speaking) => {
  game.setVoiceActive(speaking && inputMode === 'voice');
  document.body.classList.toggle('voice-active', speaking);
};

recognizer.onResult = (r) => {
  if (screen === 'mic') handleMicCheckResult(r);
  else if (screen === 'talk') talk.result(r);
  else if (screen === 'interview') interview.result(r);
  else if (screen === 'game' && inputMode === 'voice') handleGameResult(r);
};

recognizer.onError = (e) => {
  let message = e.message;
  if (e.kind === 'permission-denied' && !window.isSecureContext) {
    message += ' Note: the microphone only works on HTTPS pages or on localhost.';
  }
  if (screen === 'mic') {
    if (e.fatal) showMicError(message);
    else $('#mic-heard').textContent = e.kind === 'no-speech' ? 'No speech detected. Say “ready”.' : message;
  } else if (screen === 'game' && inputMode === 'voice') {
    if (e.fatal) pauseGame(message);
    else if (e.kind === 'no-speech') hud.setHeard('no speech detected, still listening…');
    else hud.toast(message, 'info', 2600);
  } else if (screen === 'talk') talk.error(e, message);
  else if (screen === 'interview') interview.error(e, message);
  updateMicIndicators();
};

speaker.onChange = (speaking) => {
  game.setSlowMotion(speaking);
  // Switch the mic off while the game talks, then start a clean session. Otherwise the
  // player's own attempt lands in the same result as the game's voice and is lost.
  if (screen === 'game' && inputMode === 'voice' && game.isAcceptingInput) {
    if (speaking) recognizer.stop();
    else recognizer.start();
  }
  updateMicIndicators();
  if (!speaking) setTimeout(updateMicIndicators, 200);
};

// ------------------------------------------------------------------ UI events

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) {
  input.addEventListener('change', () => {
    settings.mode = PLAY_MODES.find((m) => m === input.value) ?? 'pronounce';
    saveSettings(settings);
    refreshStart();
  });
}

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="difficulty"]')) {
  input.addEventListener('change', () => {
    const v = input.value;
    settings.difficulty = v === 'medium' || v === 'hard' ? v : 'easy';
    saveSettings(settings);
    refreshStart();
  });
}

$<HTMLSelectElement>('#accent').addEventListener('change', (e) => {
  const v = (e.target as HTMLSelectElement).value;
  settings.accent = ACCENTS.find((a) => a === v) ?? 'en-US';
  recognizer.lang = settings.accent;
  saveSettings(settings);
});

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="match"]')) {
  input.addEventListener('change', () => {
    settings.forgiving = input.value === 'forgiving';
    saveSettings(settings);
  });
}

$('#btn-sound').addEventListener('click', () => {
  settings.sound = !settings.sound;
  sfx.enabled = settings.sound;
  saveSettings(settings);
  refreshStart();
});

$('#btn-start').addEventListener('click', () => {
  sfx.unlock();
  speaker.unlock();
  if (!voiceSupported) beginGame('typing');
  else openMicCheck();
});

$('#btn-talk').addEventListener('click', () => {
  go('talk');
  talk.open();
});
$('#btn-interview').addEventListener('click', () => {
  speaker.unlock();
  go('interview');
  interview.open();
});
$('#btn-talk-back').addEventListener('click', goStart);

$('#btn-practise').addEventListener('click', () => {
  settings.mode = 'weak';
  saveSettings(settings);
  sfx.unlock();
  beginGame(inputMode);
});

$('#btn-mic-retry').addEventListener('click', () => {
  hideMicError();
  recognizer.resetError();
  recognizer.start();
});
$('#btn-mic-typing').addEventListener('click', () => beginGame('typing'));
$('#btn-skip-typing').addEventListener('click', () => beginGame('typing'));
$('#btn-mic-anyway').addEventListener('click', () => beginGame('voice'));
$('#btn-mic-back').addEventListener('click', goStart);

$('#btn-pause').addEventListener('click', () => pauseGame());
$('#btn-resume').addEventListener('click', resumeGame);
$('#btn-restart').addEventListener('click', () => beginGame(inputMode));
$('#btn-quit').addEventListener('click', goStart);
$('#btn-pause-typing').addEventListener('click', switchToTyping);

$('#btn-again').addEventListener('click', () => {
  sfx.unlock();
  beginGame(inputMode);
});
$('#btn-menu').addEventListener('click', goStart);

$('#hud-mic').addEventListener('click', () => {
  // Tap the mic indicator to restart listening after an error.
  if (inputMode !== 'voice' || !game.isAcceptingInput) return;
  if (recognizer.status === 'off' || recognizer.status === 'error') {
    recognizer.resetError();
    recognizer.start();
  }
});

typeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = typeInput.value.trim();
  typeInput.value = '';
  if (!text || !game.isAcceptingInput) return;
  hud.setHeard(text);
  if (game.isBossTime) {
    if (game.submitBoss([text]) === 0) sfx.wrong();
    return;
  }
  const typed = game.submit([text]);
  // Typing shows spelling, not pronunciation, so it never clears a weak word.
  for (const m of typed) creditKill(game.entryOf(m.id), false);
  if (typed.length === 0) {
    game.registerWrong();
    sfx.wrong();
    hud.toast(`not recognised: '${text}'`, 'bad');
  }
});

canvas.addEventListener('pointerdown', (e) => {
  // Keep the on-screen keyboard open in typing mode.
  if (inputMode === 'typing') e.preventDefault();
  if (!game.isAcceptingInput) return;
  const rect = canvas.getBoundingClientRect();
  const entry = game.speakerAt(e.clientX - rect.left, e.clientY - rect.top);
  if (entry) {
    e.preventDefault();
    sfx.unlock();
    speaker.speak(entry.word);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || screen !== 'game') return;
  if (pauseVisible) resumeGame();
  else pauseGame();
});

// Pause the game and the microphone while the tab is hidden; resume on return.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (talk.isTalking) talk.open();
    interview.interrupt();
    saveProgress(progress);
    speaker.cancel();
    micWasOnWhenHidden = recognizer.isWanted;
    recognizer.stop();
    if (screen === 'game' && game.isRunning && !game.isPaused) {
      pausedByVisibility = true;
      game.pause();
    }
  } else {
    const resumeMic = micWasOnWhenHidden && (screen === 'mic' || (screen === 'game' && !pauseVisible));
    micWasOnWhenHidden = false;
    if (resumeMic) recognizer.start();
    if (pausedByVisibility && !pauseVisible) game.resume();
    pausedByVisibility = false;
    updateMicIndicators();
  }
});

// ------------------------------------------------------------------ mobile viewport

const app = $('#app');
function applyViewport(): void {
  // Follow the visual viewport so the typing input stays above the on-screen keyboard.
  const vv = window.visualViewport;
  const h = vv ? vv.height : window.innerHeight;
  app.style.height = `${Math.round(h)}px`;
  app.style.transform = vv && vv.offsetTop ? `translateY(${Math.round(vv.offsetTop)}px)` : '';
}
window.visualViewport?.addEventListener('resize', applyViewport);
window.visualViewport?.addEventListener('scroll', applyViewport);
window.addEventListener('resize', applyViewport);
window.addEventListener('orientationchange', () => setTimeout(applyViewport, 250));
applyViewport();

// Block pinch-zoom and page scroll during play.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener(
  'touchmove',
  (e) => {
    if (screen === 'game' || e.touches.length > 1) e.preventDefault();
  },
  { passive: false },
);
document.addEventListener(
  'touchend',
  (() => {
    let last = 0;
    return (e: TouchEvent) => {
      // Prevent double-tap zoom on the game screen.
      const now = Date.now();
      if (screen === 'game' && now - last < 300 && e.target === canvas) e.preventDefault();
      last = now;
    };
  })(),
  { passive: false },
);

// ------------------------------------------------------------------ boot

startAttract($<HTMLCanvasElement>('#bg-canvas'), () => screen !== 'game', reducedMotion?.matches ?? false);
if (!voiceSupported) {
  $('#unsupported').hidden = false;
  $('#btn-start').textContent = 'Start (typing mode)';
  $<HTMLButtonElement>('#btn-talk').disabled = true;
  $<HTMLButtonElement>('#btn-interview').disabled = true;
}
refreshStart();
go('start');
