// Turns "what was heard" and "what was wanted" into one short pronunciation tip.
import { twinForms } from '../data/twins';
import type { WordEntry } from '../data/words';
import { tokenize } from './matcher';
import { soundCode, soundSimilarity } from './phonetic';

/** Key: wanted sound, then the sound heard instead (see soundCode for the letters). */
const SWAPS: Record<string, string> = {
  wv: 'Round your lips for W. No teeth on your lip.',
  vw: 'Touch your top teeth to your lower lip and buzz: V.',
  vb: 'Do not close your lips for V. Teeth on lip, and buzz.',
  bv: 'Close both lips for B, then open.',
  Tt: 'Put your tongue between your teeth: TH.',
  Td: 'Put your tongue between your teeth: TH.',
  Ts: 'Put your tongue between your teeth: TH.',
  Tf: 'Put your tongue between your teeth: TH.',
  tT: 'Keep your tongue behind your teeth for T.',
  dT: 'Keep your tongue behind your teeth for D.',
  pb: 'Add a small puff of air for P.',
  bp: 'Use your voice for B, with no puff of air.',
  td: 'Make the T sharp, with no voice.',
  dt: 'Use your voice for D.',
  kg: 'Make the K sharp, with no voice.',
  gk: 'Use your voice for G.',
  sS: 'Smile for S. Do not push your lips out.',
  Ss: 'Push your lips out for SH.',
  sz: 'Whisper the S. Do not buzz.',
  zs: 'Buzz the Z like a bee.',
  fp: 'Top teeth on your lower lip, then blow: F.',
  pf: 'Close both lips for P, then pop.',
  lr: 'Touch your tongue behind your top teeth for L.',
  rl: 'Curl your tongue back for R. It touches nothing.',
  mn: 'Close your lips for M.',
  nm: 'Keep your lips open for N.',
  AE: 'Open your mouth wider.',
  AI: 'Open your mouth wider.',
  EA: 'Open your mouth a little less.',
  IE: 'Keep the I short and relaxed.',
  OA: 'Round your lips: OH.',
  OU: 'Open your lips a little more: O.',
  UO: 'Push your lips forward more.',
  UA: 'Do not open so wide. Keep the sound short.',
};

/** First place where two sound codes differ, as wanted and heard sounds. */
function firstDifference(want: string, got: string): { want: string; got: string; atEnd: boolean } | null {
  if (want === got) return null;
  let i = 0;
  while (i < want.length && i < got.length && want[i] === got[i]) i++;
  let a = want.length;
  let b = got.length;
  while (a > i && b > i && want[a - 1] === got[b - 1]) {
    a--;
    b--;
  }
  return { want: want.slice(i, a), got: got.slice(i, b), atEnd: a === want.length };
}

export interface CoachNote {
  heard: string;
  tip: string;
}

/** Best tip for this attempt. The recogniser can be wrong too, so callers say "I heard". */
export function coach(heardText: string, entry: WordEntry): CoachNote {
  const words = tokenize(heardText);
  const heard =
    words.reduce((best, w) => (soundSimilarity(w, entry.word) > soundSimilarity(best, entry.word) ? w : best), words[0] ?? '') || '…';
  if (entry.twin && twinForms(entry.twin.word).includes(heard)) return { heard, tip: entry.twin.tip };

  const d = firstDifference(soundCode(entry.word), soundCode(heard));
  if (d) {
    // Long EE is spelled out here because its code is shared with short E.
    if (d.want[0] === 'E' && d.got[0] === 'I' && /ee|ea|e$/.test(entry.word)) return { heard, tip: 'Hold the EE long and smile.' };
    const tip = SWAPS[(d.want[0] ?? '') + (d.got[0] ?? '')];
    if (tip) return { heard, tip };
    if (d.got === '' && d.atEnd) return { heard, tip: 'Finish the word. Make the last sound clear.' };
    if (d.want === '' && d.atEnd) return { heard, tip: 'Stop sooner. There is an extra sound at the end.' };
    if (d.got === '') return { heard, tip: 'One sound is missing. Say it more slowly.' };
  }
  return { heard, tip: 'Tap the speaker, listen, then copy it slowly.' };
}
