// Interview Mission: questions, the points a good answer covers, and words that show
// each point was made. A trailing * matches any ending ("develop*" -> developer, developed).

export type Track = 'general' | 'frontend';

export interface KeyPoint {
  label: string;
  /** Shown when the point is missed: a sentence starter the player can finish. */
  example: string;
  words: readonly string[];
}

export interface Question {
  ask: string;
  points: readonly KeyPoint[];
}

const p = (label: string, example: string, words: string): KeyPoint => ({ label, example, words: words.split('|') });

export const QUESTIONS: Record<Track, readonly Question[]> = {
  general: [
    {
      ask: 'Tell me about yourself.',
      points: [
        p('Your role now', 'I work as a…', 'work as|working as|i work|i am a|i am an|i m a|i m an|developer|engineer|currently|my role|student'),
        p('Your experience', 'I have … years of experience in…', 'year*|month*|experience*'),
        p('Your skills or an achievement', 'I am good at… / I built…', 'skill*|good at|built|build|created|made|award*|project*|achiev*|specializ*|specialis*|expert*'),
        p('What you want next', 'Now I am looking for…', 'looking for|want to|would like|goal*|next|excited|interested|hope to|future'),
      ],
    },
    {
      ask: 'Why do you want to join our company?',
      points: [
        p('Something about the company', 'Your product… / Your company is known for…', 'your company|your product*|your team|your work|your mission|company s|your culture|your client*|your customer*'),
        p('How your skills fit', 'My experience in… fits this role.', 'my experience|my skill*|fit*|match*|suit*|i can help|my background'),
        p('What you will learn', 'I want to learn…', 'learn*|grow*|improve*|challenge*|develop my'),
        p('What you will give', 'I can help the team by…', 'help*|contribut*|add value|support*|deliver*|bring'),
      ],
    },
    {
      ask: 'What is your biggest strength?',
      points: [
        p('Name one strength', 'My biggest strength is…', 'strength*|good at|strong*|best quality|my quality|i am very'),
        p('Give a real example', 'For example, last year…', 'for example|for instance|last|when i|once|one time|example|recently'),
        p('Show the result', 'Because of that, …', 'result*|because of|saved|faster|increas*|reduc*|improv*|success*|completed|on time|happy'),
      ],
    },
    {
      ask: 'What is your biggest weakness?',
      points: [
        p('Name a real weakness', 'Sometimes I…', 'weakness*|sometimes|struggle*|difficult*|hard for me|used to|not good|nervous|find it'),
        p('What you do about it', 'To improve, I…', 'improv*|working on|practice*|practise*|practic*|now i|started|learning|course*|every day'),
        p('How it is better now', 'Now I am better at…', 'better|progress*|confident*|less|more comfortable|easier'),
      ],
    },
    {
      ask: 'Tell me about a problem you solved at work.',
      points: [
        p('The situation', 'We had a problem with…', 'problem*|issue*|bug*|challenge*|situation|error*|difficult*|slow'),
        p('What you did', 'I checked… and then I…', 'i checked|i found|i fixed|i solved|i decided|i created|i changed|i talked|i wrote|i used|i made|i did|i started|i built|i asked'),
        p('The result', 'After that, …', 'result*|after that|finally|in the end|faster|solved|worked|success*|reduc*|improv*|saved|happy'),
        p('What you learned', 'I learned that…', 'learn*|lesson*|understood|realiz*|realis*|next time'),
      ],
    },
    {
      ask: 'How do you work with a team?',
      points: [
        p('How you communicate', 'I talk to my team every day…', 'communicat*|talk*|meeting*|discuss*|share*|message*|update*|listen*|chat*'),
        p('How you help others', 'I help my teammates when…', 'help*|support*|together|teach*|guide*|review*|teammate*'),
        p('A real example', 'For example, in one project…', 'for example|for instance|project*|once|last|when we|example'),
      ],
    },
    {
      ask: 'How do you handle pressure and deadlines?',
      points: [
        p('How you plan', 'First, I make a list…', 'plan*|priorit*|list*|schedule*|first|organiz*|organis*|small task*|break it|important'),
        p('How you stay calm', 'I stay calm and focus…', 'calm*|focus*|break*|breathe*|relax*|one thing|step by step|positive'),
        p('A real example', 'Last month, we had a deadline…', 'for example|for instance|last|once|deadline*|when we|when i|project*'),
      ],
    },
    {
      ask: 'Where do you see yourself in five years?',
      points: [
        p('A clear goal', 'In five years, I want to be…', 'five years|5 years|want to be|see myself|goal*|become|lead*|senior'),
        p('How you will get there', 'I will learn… and take…', 'learn*|improv*|skill*|practice*|experience*|course*|step*'),
        p('How it helps the company', 'I want to grow with your company…', 'your company|the company|this company|with you|team|contribut*|help*|mentor*'),
      ],
    },
    {
      ask: 'Why should we hire you?',
      points: [
        p('Your best match', 'I have the skills you need…', 'skill*|experience*|you need|match*|fit*|perfect|right person'),
        p('Proof', 'In my last project, I…', 'project*|built|completed|delivered|award*|for example|i have done|worked on|result*'),
        p('Your attitude', 'I learn fast and work hard.', 'learn*|hard working|hardworking|work hard|honest|motivated|passion*|responsib*|ownership|quick*'),
      ],
    },
  ],
  frontend: [
    {
      ask: 'Tell me about a project you built with React.',
      points: [
        p('What it does', 'It is an app that…', 'app*|website*|application*|product*|platform*|dashboard*|user* can|system|game*'),
        p('Your part', 'I was responsible for…', 'responsib*|i built|i created|i developed|i worked|i made|i designed|my role|my part|i added'),
        p('Tools you used', 'I used React, … and …', 'react|redux|typescript|javascript|tailwind|next|node|api*|hook*|css|vite'),
        p('The result', 'As a result, users…', 'result*|faster|user*|improv*|reduc*|increas*|feedback|happy|success*'),
      ],
    },
    {
      ask: 'What is the difference between state and props in React?',
      points: [
        p('Props come from the parent', 'Props are passed from the parent…', 'parent*|pass*|from outside|child*|props are'),
        p('Props cannot be changed', 'A component cannot change its props…', 'cannot change|can t change|cannot be changed|read only|readonly|immutable|not change|do not change|never change|cannot modify'),
        p('State lives inside', 'State is managed inside the component…', 'inside|own|local|internal|within|manage*|usestate|use state|private'),
        p('State change re-renders', 'When state changes, React renders again.', 'render*|re render*|update* the ui|updates the screen|refresh*|state change*'),
      ],
    },
    {
      ask: 'How do you make a React app faster?',
      points: [
        p('Fewer re-renders', 'I use memo, useMemo and…', 'memo*|usememo|use memo|usecallback|use callback|re render*|unnecessary|render*'),
        p('Smaller first load', 'I split the code and load it when needed.', 'lazy*|split*|suspense|bundle*|load*|dynamic import*|chunk*'),
        p('Lighter images and lists', 'I compress images and use virtual lists.', 'image*|compress*|virtual*|pagination|cache*|caching|list*'),
        p('Measure first', 'First I check with the Profiler or Lighthouse.', 'profiler|lighthouse|measure*|dev tools|devtools|test*|check*|monitor*'),
      ],
    },
    {
      ask: 'What happens when you use the useEffect hook?',
      points: [
        p('It runs after render', 'The effect runs after the component renders.', 'after|render*|mount*'),
        p('What it is for', 'I use it for API calls, timers…', 'api*|fetch*|side effect*|timer*|subscri*|event*|data'),
        p('Dependency array', 'The dependency array decides when it runs…', 'depend*|array|second argument|empty array'),
        p('Cleanup', 'I return a cleanup function…', 'clean*|return*|unmount*|remove*|unsubscribe*|clear*'),
      ],
    },
    {
      ask: 'How do you find and fix a bug in the browser?',
      points: [
        p('Repeat the bug', 'First, I try to repeat the problem.', 'reproduc*|repeat*|same problem|again|steps|recreate*'),
        p('Tools', 'I open the console and network tab…', 'console*|network|dev tools|devtools|breakpoint*|debug*|inspect*|react developer|log*'),
        p('Find the cause', 'Then I find which part causes it…', 'cause*|root|reason*|find*|check*|isolate*|which component|line'),
        p('Test the fix', 'After fixing, I test it again…', 'test*|verify*|confirm*|again|fixed|make sure'),
      ],
    },
    {
      ask: 'How do you make a website work well on mobile?',
      points: [
        p('Flexible layout', 'I use flexbox, grid and…', 'flex*|grid|responsive*|percent*|relative|layout*'),
        p('Screen sizes', 'I use media queries for…', 'media quer*|breakpoint*|screen size*|mobile first|small screen*|tablet*|viewport'),
        p('Touch and readability', 'I make buttons big enough to tap…', 'button*|touch*|tap*|font*|text|read*|finger*'),
        p('Real testing', 'I test on real phones…', 'test*|real phone*|real device*|device*|emulator*|simulator*'),
      ],
    },
    {
      ask: 'What is the virtual DOM?',
      points: [
        p('A copy in memory', 'It is a light copy of the real DOM…', 'copy|memory|representation|light*|javascript object*|virtual'),
        p('Compare', 'React compares the new and old version…', 'compar*|diff*|difference*|old|previous|reconcil*'),
        p('Update only the change', 'Then it updates only what changed.', 'only|update*|change*|minimum|necessary|specific'),
        p('Why it helps', 'This keeps the app fast.', 'fast*|performance|quick*|efficien*|slow*|expensive|better'),
      ],
    },
  ],
};
