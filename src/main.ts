// Bootstrapping, screen switching and wiring between speech, game and UI.
import '@fontsource/chakra-petch/latin-500.css';
import '@fontsource/chakra-petch/latin-700.css';
import './style.css';
import { wordsForLevel, type Level } from './data/words';
import { startAttract } from './game/attract';
import { WordDeck } from './game/deck';
import { Game } from './game/game';
import { accuracy } from './game/rules';
import { Sfx } from './game/sfx';
import { SOUND_MATCH_FINAL, SOUND_MATCH_INTERIM, SOUND_MATCH_RETRY, tokenize } from './speech/matcher';
import { soundSimilarity } from './speech/phonetic';
import { Recognizer, type RecognizerResult } from './speech/recognizer';
import { Speaker } from './speech/speaker';
import { ACCENTS, getHighScore, loadSettings, saveSettings, submitHighScore } from './storage';
import { $ } from './ui/dom';
import { Hints } from './ui/hints';
import { Hud } from './ui/hud';
import { renderGameOver, setPauseVisible, showScreen, type ScreenName } from './ui/screens';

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
    onLifeLost: (entry, left) =>
      hud.toast(left > 0 ? `missed: ${entry.word}` : `missed: ${entry.word}. Out of lives!`, 'bad'),
    // The canvas banner announces the wave.
    onWave: () => hud.clearToast(),
    onFocus: (f) => hints.show(f),
    onGameOver: () => finishGame(),
  },
  sfx,
);

// ------------------------------------------------------------------ navigation

function go(name: ScreenName): void {
  screen = name;
  showScreen(name);
}

function goStart(): void {
  recognizer.stop();
  game.stop();
  speaker.cancel();
  hidePause();
  go('start');
  refreshStart();
}

function refreshStart(): void {
  $<HTMLInputElement>(`input[name="mode"][value="${settings.mode}"]`).checked = true;
  $<HTMLInputElement>(`input[name="difficulty"][value="${settings.difficulty}"]`).checked = true;
  $('#mode-hint').textContent =
    settings.mode === 'pronounce'
      ? 'Say the word shown on each alien.'
      : 'Say a word that means the same (e.g. "big" → "large"). The shown word does not count.';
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
let nearly = { id: -1, at: -Infinity };

function resetResultTracking(): void {
  for (const h of heardByKey.values()) clearTimeout(h.timer);
  heardByKey.clear();
  lastKillAt = -Infinity;
  nearly = { id: -1, at: -Infinity };
}

function beginGame(mode: InputMode): void {
  inputMode = mode;
  sfx.setQuiet(mode === 'voice');
  hidePause();
  go('game');
  resetResultTracking();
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
    { mode: settings.mode, difficulty: settings.difficulty, reducedMotion: reducedMotion?.matches ?? false },
    decks[settings.difficulty],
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
    const id = settings.forgiving ? game.nearMiss(r.alternatives, SOUND_MATCH_RETRY) : null;
    if (id !== null && id === nearly.id && now - nearly.at < RETRY_MS) {
      // Same alien, second honest try: the recogniser is the problem, not the player.
      tryMatch(heard, r.alternatives, SOUND_MATCH_RETRY);
      nearly = { id: -1, at: -Infinity };
      if (heard.kills > 0) return;
    }
    if (id !== null) nearly = { id, at: now };
    game.registerWrong();
    sfx.wrong();
    hud.toast(id !== null ? `so close! heard '${text}', say it again` : `no match: heard '${text}'`, 'bad');
  }
}

function tryMatch(heard: Heard, alternatives: string[], minScore: number): void {
  if (!game.isAcceptingInput) return;
  let hits = game.submit(alternatives, heard.consumed).length;
  // One spoken word may only cause one sound-alike kill, however often its text is revised.
  if (hits === 0 && settings.forgiving && heard.kills < tokenize(alternatives[0]).length) {
    hits = game.submitSoundAlike(alternatives, heard.consumed, minScore).length;
  }
  if (hits > 0) {
    heard.kills += hits;
    lastKillAt = performance.now();
  }
}

function pauseGame(errorMessage?: string): void {
  if (screen !== 'game' || !game.isRunning) return;
  game.pause();
  recognizer.stop();
  speaker.cancel();
  pausedByVisibility = false;
  pauseVisible = true;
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
  }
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
    settings.mode = input.value === 'synonym' ? 'synonym' : 'pronounce';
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
  if (game.submit([text]).length === 0) {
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
}
refreshStart();
go('start');
