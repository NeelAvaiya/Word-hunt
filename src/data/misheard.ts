// What speech recognisers commonly write when a player says one of the game's words,
// especially with Indian and other non-US accents. Used by forgiving listening only.
// Phrases are written joined ("powerfull"), as neighbouring heard words are joined too.
// To teach the game a new one, add what the "heard:" line showed after the word.
const TABLE: Record<string, string> = {
  // Easy
  big: 'pig bigg bick beg vig', small: 'mall smell smal smile', fast: 'first past fused fest', happy: 'hippie happi heavy',
  sad: 'said set sat sadd', cold: 'called gold code gould coal', hot: 'at hat hut hurt hart what', start: 'stat star started tart stuart',
  end: 'and hand ent ending ended ant an n yen in hend band', help: 'helped hell held health', look: 'luck lock looks lick', talk: 'tuck talks took dock stock torque',
  smart: 'smart mart smark', angry: 'hungry angri', rich: 'reach ridge richie which', easy: 'izzy ez isit ishe', hard: 'are heart hut had herd',
  old: 'hold gold owed world all', new: 'nu no now you knee', right: 'light ride rights bright white', buy: 'my pie bhai bai by',
  sea: 'c she si say', hear: 'hair he hare year her', road: 'rod load wrote rude roads', pain: 'pen pin paine spain', great: 'grade greet gret',
  weak: 'wick week weekly vic vik vicky vk we wee weed wheat wake wig wiki quick beak leak peak meek with which', pair: 'per par pay fair', whole: 'hall hold wall haul hol hull hell call hole', plain: 'plan played play',
  sore: 'saw so sir shore', bare: 'beer bed bar bay', dear: 'there their dare deal theyear', quiet: 'quite quit kwai', loud: 'cloud laud lord love',
  shut: 'shirt shot shed chat', jump: 'jam jumped dump champ', run: 'ran rum ron one', shout: 'shot chowt shoutout', fix: 'fax fixed six fics',
  pick: 'peak pic peek', gift: 'gifts give gif lift', home: 'hum whom om foam', kind: 'can kinda kite find khan', dirty: 'thirty dirt thet',
  clean: 'cleaned klean green lean', tired: 'tide tyre tyred tire dyed', scared: 'scare squared cared', wet: 'vet what wait bet with', sick: 'seek sik sikh six',
  // Medium
  beautiful: 'beautifully', important: 'imported importance', difficult: 'difficulty', different: 'difference', famous: 'fameus', happen: 'happened',
  answer: 'answers hansa', begin: 'bigin beginning', finish: 'finnish vanish', danger: 'dangerous ginger', journey: 'journy jenny germany', quickly: 'quicklee',
  simple: 'sample symbol', enormous: 'enormously', purchase: 'purchased purposes', powerful: 'powerfull', careful: 'carefully carefull', silent: 'silence',
  delicious: 'delhishes', ancient: 'engine ancients', brilliant: 'brilliance', gather: 'gathered father', discover: 'discovered discovery', protect: 'project protected',
  destroy: 'destroyed thestory', enemy: 'anime enemies anyme', message: 'massage messages', problem: 'problems', remember: 'remembered member', comfort: 'comefor',
  complete: 'completed compete', strange: 'stranger string', honest: 'onthis honestly', ordinary: 'ordinarily', terrible: 'terribly', wonderful: 'wonderfull',
  imagine: 'imagined imaging', explain: 'explained xplane', improve: 'improved', decide: 'decided beside', tremble: 'trouble trembling', wander: 'wonder vendor under',
  allowed: 'aloud', weather: 'leather whatever feather', principal: 'principles', flower: 'floor flowers flavor', cellar: 'sailor sellher seller',
  medal: 'metal middle model', council: 'counselor cancel', metal: 'medal mental middle',
  // Hard
  thorough: 'through borrow tarot therow', comfortable: 'comforttable', entrepreneur: 'entrepreneurs entrepreneurship', schedule: 'scheduled shadow',
  pronunciation: 'pronounciation', vegetable: 'vegetables', specific: 'pacific specifics', temperature: 'temperatures', particularly: 'particular',
  clothes: 'cloth cloths closed', queue: 'cute few you queues', receipt: 'reset receive', island: 'iceland highland ireland', colonel: 'kernels cornell',
  epitome: 'epitomy', mischievous: 'mischief', debris: 'degree thebrie', subtle: 'settle shuttle', recipe: 'recipes', suite: 'suit sweets', genre: 'john jonra shona gender',
  anxiety: 'anxieties society', rhythm: 'rhythms written', jewelry: 'jewellery jewelers', sword: 'sod sort swords saw', muscle: 'muscles mussels', knowledge: 'college',
  foreign: 'foran fourin', height: 'hide hight hate', vehicle: 'vehicles', hierarchy: 'higherkey', anonymous: 'unanimous', ambiguous: 'bigus', picturesque: 'picture',
  bury: 'very barry', choir: 'quire choirs acquire', sew: 'show saw', women: 'woman', honor: 'owner onher', opportunity: 'opportunities', environment: 'environmental',
  necessary: 'necessarily', probably: 'probable', literally: 'literary', awkward: 'awkwardly', strength: 'strengths', chaos: 'cows kiosk', genuine: 'genuinely',
  colleague: 'college colleagues', facade: 'facades',
  // Short synonyms that are easy to mishear
  large: 'lodge', glad: 'glare', aid: 'ed eight', view: 'you few', say: 'see', mad: 'met made', true: 'through two', way: 'we', ache: 'eight ake', set: 'said',
  duo: 'do', leap: 'lip', hop: 'hope hub', dash: 'desh', cry: 'try', mend: 'mint men', ill: 'eel hill', foe: 'four', risk: 'risque', note: 'not', odd: 'od art',
  vast: 'fast west', main: 'men', bud: 'but bird', row: 'raw role', fear: 'fair', beat: 'bit', wise: 'vice', tidy: 'tidie',
};

export const MISHEARD: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  Object.entries(TABLE).map(([word, list]) => [word, new Set(list.split(' '))]),
);
