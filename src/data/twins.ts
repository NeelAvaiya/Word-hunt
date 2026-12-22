// Minimal pairs: words that differ by one sound. Used by the Sound Twins mode.
import type { WordEntry } from './words';

interface Group {
  /** How to make the first and the second sound. */
  tips: [string, string];
  /** first word, its meaning, second word, its meaning. */
  pairs: [string, string, string, string][];
}

const GROUPS: Group[] = [
  {
    tips: ['Hold the EE long and smile.', 'Keep the I short and relaxed.'],
    pairs: [
      ['sheep', 'a farm animal with wool', 'ship', 'a large boat'],
      ['seat', 'something to sit on', 'sit', 'to rest on a chair'],
      ['leave', 'to go away', 'live', 'to be alive; to have a home'],
      ['feel', 'to touch or sense', 'fill', 'to make full'],
      ['heat', 'being hot', 'hit', 'to strike'],
      ['week', 'seven days', 'wick', 'the string in a candle'],
      ['reach', 'to arrive at', 'rich', 'having a lot of money'],
      ['eat', 'to have food', 'it', 'that thing'],
    ],
  },
  {
    tips: ['Touch your top teeth to your lower lip and buzz: V.', 'Round your lips for W. No teeth on your lip.'],
    pairs: [
      ['vet', 'an animal doctor', 'wet', 'covered in water'],
      ['vest', 'clothing without sleeves', 'west', 'where the sun sets'],
      ['vine', 'a climbing plant', 'wine', 'a drink made from grapes'],
      ['veil', 'thin cloth over the face', 'whale', 'a huge sea animal'],
    ],
  },
  {
    tips: ['Put your tongue between your teeth and blow: TH.', 'Keep your tongue behind your teeth: T.'],
    pairs: [
      ['three', 'the number after two', 'tree', 'a tall plant'],
      ['thank', 'to say you are grateful', 'tank', 'a large container'],
      ['thin', 'not thick', 'tin', 'a metal can'],
      ['thought', 'an idea', 'taught', 'gave lessons'],
    ],
  },
  {
    tips: ['Keep your mouth half open: short E, as in "bed".', 'Drop your jaw and open wide: A, as in "cat".'],
    pairs: [
      ['pen', 'you write with it', 'pan', 'you cook with it'],
      ['bed', 'you sleep on it', 'bad', 'not good'],
      ['men', 'adult males', 'man', 'one adult male'],
      ['said', 'past of say', 'sad', 'not happy'],
      ['head', 'the top of your body', 'had', 'past of have'],
    ],
  },
  {
    tips: ['Start short and stop: E, as in "get".', 'Slide the sound: AY, as in "day".'],
    pairs: [
      ['wet', 'covered in water', 'wait', 'to stay until later'],
      ['get', 'to receive', 'gate', 'a door in a fence'],
      ['pepper', 'a hot spice', 'paper', 'you write on it'],
      ['test', 'an exam', 'taste', 'flavour in your mouth'],
      ['sell', 'to give for money', 'sail', 'to travel by boat'],
    ],
  },
  {
    tips: ['Close both lips, then pop: P.', 'Top teeth on your lower lip, then blow: F.'],
    pairs: [
      ['copy', 'to make the same', 'coffee', 'a hot drink'],
      ['pan', 'you cook with it', 'fan', 'it moves air'],
      ['pair', 'two of something', 'fair', 'honest and equal'],
      ['past', 'the time before now', 'fast', 'quick'],
    ],
  },
  {
    tips: ['Round your lips and slide: OH.', 'Open your mouth and hold: AW.'],
    pairs: [
      ['whole', 'complete', 'hall', 'a large room'],
      ['bowl', 'a round dish', 'ball', 'you throw and catch it'],
      ['coat', 'a warm jacket', 'caught', 'past of catch'],
    ],
  },
  {
    tips: ['Whisper the ending: a sharp S.', 'Buzz the ending like a bee: Z.'],
    pairs: [
      ['price', 'what it costs', 'prize', 'you win it'],
      ['ice', 'frozen water', 'eyes', 'you see with them'],
      ['place', 'a location', 'plays', 'has fun; performs'],
    ],
  },
  {
    tips: ['Smile and hiss: S.', 'Push your lips out: SH, as in "be quiet".'],
    pairs: [
      ['see', 'to use your eyes', 'she', 'that girl or woman'],
      ['save', 'to keep safe', 'shave', 'to cut a beard'],
      ['sort', 'to put in order', 'short', 'not tall'],
    ],
  },
  {
    tips: ['Stop the ending with no voice, quick and sharp.', 'Use your voice in the ending, and hold the vowel longer.'],
    pairs: [
      ['back', 'behind', 'bag', 'you carry things in it'],
      ['cap', 'a small hat', 'cab', 'a taxi'],
      ['seat', 'something to sit on', 'seed', 'a plant grows from it'],
      ['heart', 'it pumps your blood', 'hard', 'not soft'],
    ],
  },
];

const HOMOPHONES: Record<string, string[]> = {
  week: ['weak'], veil: ['vale', 'vail'], whale: ['wail', 'whales'], whole: ['hole'], hall: ['haul'], wait: ['weight'],
  sail: ['sale'], sell: ['cell'], pair: ['pear', 'pare'], fair: ['fare'], past: ['passed'], see: ['sea', 'c'], seed: ['cede'],
  taught: ['taut'], prize: ['pries'], heart: ['hart'], ball: ['bawl'], bowl: ['bole'],
  three: ['3'], place: ['plaice'], wine: ['whine'], eyes: ['ayes'],
};

const make = (word: string, meaning: string, twin: string, tip: string): WordEntry => ({
  word,
  level: 'medium',
  synonyms: [],
  homophones: HOMOPHONES[word] ?? [],
  meaning,
  twin: { word: twin, tip },
});

export const TWIN_PAIRS: readonly (readonly [WordEntry, WordEntry])[] = GROUPS.flatMap(({ tips, pairs }) =>
  pairs.map(([a, ma, b, mb]) => [make(a, ma, b, tips[0]), make(b, mb, a, tips[1])] as const),
);

/** Every spelling that counts as saying `word`. */
export const twinForms = (word: string): string[] => [word, ...(HOMOPHONES[word] ?? [])];
