// Bootstrapping, screen switching and wiring between speech, game and UI.
import './style.css';
import { wordsForLevel, type Level } from './data/words';
import { WordDeck } from './game/deck';
import { Game } from './game/game';
import { accuracy } from './game/rules';
import { Sfx } from './game/sfx';
import { tokenize } from './speech/matcher';
import { Recognizer, type RecognizerResult } from './speech/recognizer';
import { Speaker } from './speech/speaker';
import { getHighScore, loadSettings, saveSettings, submitHighScore } from './storage';
import { $ } from './ui/dom';
import { Hud } from './ui/hud';
import { renderGameOver, setPauseVisible, showScreen, type ScreenName } from './ui/screens';

type InputMode = 'voice' | 'typing';

const READY_WORDS = new Set(['ready', 'reddy', 'redi', 'readie', 'already']);

const voiceSupported = Recognizer.isSupported();
const settings = loadSettings();
const sfx = new Sfx();
sfx.enabled = settings.sound;
const speaker = new Speaker();
const recognizer = new Recognizer();
const hud = new Hud();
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
    onWave: (w) => hud.toast(`Wave ${w}: faster!`, 'good', 1600),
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
  speaker.cancel();
  game.stop();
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
  if (r.alternatives.some((a) => tokenize(a).some((t) => READY_WORDS.has(t)))) {
    sfx.confirm();
    beginGame('voice');
  }
}

// ------------------------------------------------------------------ game flow

const consumedByKey = new Map<string, Set<string>>();
const matchedKeys = new Set<string>();
const mutedKeys = new Set<string>();

function resetResultTracking(): void {
  consumedByKey.clear();
  matchedKeys.clear();
  mutedKeys.clear();
}

function beginGame(mode: InputMode): void {
  inputMode = mode;
  hidePause();
  go('game');
  resetResultTracking();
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
  if (!game.isAcceptingInput) return;
  // Ignore anything heard while the game is speaking a word (or just after).
  if (speaker.isMuting()) {
    mutedKeys.add(r.key);
    return;
  }
  if (mutedKeys.has(r.key)) {
    if (r.isFinal) mutedKeys.delete(r.key);
    return;
  }

  const text = r.alternatives[0].trim();
  hud.setHeard(text);
  let consumed = consumedByKey.get(r.key);
  if (!consumed) {
    consumed = new Set();
    consumedByKey.set(r.key, consumed);
  }
  // Interim results are checked too, so a kill lands as soon as the word is heard.
  if (game.submit(r.alternatives, consumed).length > 0) matchedKeys.add(r.key);

  if (r.isFinal) {
    if (!matchedKeys.has(r.key) && tokenize(text).length > 0) {
      game.registerWrong();
      sfx.wrong();
      hud.toast(`not recognised: heard '${text}'`, 'bad');
    }
    consumedByKey.delete(r.key);
    matchedKeys.delete(r.key);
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
  else if (speaker.isMuting() && status === 'listening') hud.setMic('muted');
  else hud.setMic(status);
}

recognizer.onStatus = (status) => {
  updateMicIndicators();
  if (screen === 'mic' && status === 'listening' && $('#mic-error').hidden) {
    $('#btn-mic-anyway').hidden = false;
  }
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
  updateMicIndicators();
  if (!speaking) setTimeout(updateMicIndicators, 800);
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

function makeNoiseTexture(): void {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = v * 0.5;
    img.data[i + 1] = v;
    img.data[i + 2] = v * 0.5;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  $('.fx-noise').style.backgroundImage = `url(${c.toDataURL()})`;
}

makeNoiseTexture();
if (!voiceSupported) {
  $('#unsupported').hidden = false;
  $('#btn-start').textContent = 'Start (typing mode)';
}
refreshStart();
go('start');
