/**
 * Phase-0 test set: 30 multi-turn chats covering the intents and follow-up
 * shapes the pipeline must handle. Used by:
 * - `store.test.ts` — every chat replays byte-identical from the SQLite log;
 * - `rewrite.test.ts` — marked follow-ups must resolve to the right topic
 *   (pass bar: 9 of 10, per docs/memory-pipeline.md Phase 1);
 * - `classify` tests — each chat's last user turn carries its expected intent.
 */

export type FixtureIntent = 'chat' | 'web_search' | 'memory_recall' | 'tool_action';

export interface FixtureTurn {
  role: 'user' | 'assistant';
  content: string;
  /**
   * Follow-up case: the rewritten standalone query must contain every one of
   * these topic words (lowercased substring match).
   */
  expectedTopicWords?: string[];
}

export interface FixtureChat {
  id: string;
  topic: string;
  intent: FixtureIntent;
  turns: FixtureTurn[];
}

type T = [role: 'user' | 'assistant', content: string, topicWords?: string[]];

function chat(id: string, topic: string, intent: FixtureIntent, turns: T[]): FixtureChat {
  return {
    id,
    topic,
    intent,
    turns: turns.map(([role, content, expectedTopicWords]) => ({
      role,
      content,
      expectedTopicWords,
    })),
  };
}

const CHATS: FixtureChat[] = [
  chat('chat-01', 'iphone price follow-up', 'web_search', [
    ['user', 'Tell me about the iPhone 17'],
    [
      'assistant',
      'The iPhone 17 has a 6.3-inch display, A19 chip, and starts at Rs 82,900 for 256GB.',
    ],
    ['user', 'what about its price?', ['iphone', '17', 'price']],
  ]),
  chat('chat-02', 'gold then silver', 'web_search', [
    ['user', 'What is the gold rate today?'],
    ['assistant', 'Gold is trading around Rs 7,450 per gram for 24K today.'],
    ['user', 'and silver?', ['silver', 'gold', 'rate']],
  ]),
  chat('chat-03', 'hindi preference', 'chat', [
    ['user', 'Please reply in Hindi from now on'],
    ['assistant', 'Thik hai, main ab se Hindi mein jawab dunga.'],
    ['user', 'Explain photosynthesis'],
    ['assistant', 'Prakash sanshleshan paudhon mein bhojan banane ki prakriya hai.'],
  ]),
  chat('chat-04', 'dog name recall', 'memory_recall', [
    ['user', "My dog's name is Bruno"],
    ['assistant', 'Bruno is a great name for a dog.'],
    ['user', "What is my dog's name?"],
  ]),
  chat('chat-05', 'camus absurd', 'chat', [
    ['user', 'What did Camus mean by the absurd?'],
    ['assistant', 'The absurd is the conflict between our search for meaning and a silent world.'],
  ]),
  chat('chat-06', 'grammar fix', 'chat', [
    ['user', 'Fix the grammar in this paragraph: their going too the store'],
    [
      'assistant',
      "Corrected: They're going to the store yesterday — though the tense still clashes.",
    ],
  ]),
  chat('chat-07', 'hyderabad weather', 'web_search', [
    ['user', 'weather in Hyderabad today'],
    ['assistant', 'Hyderabad is 31°C and humid today with a chance of evening showers.'],
    ['user', 'Will it rain tomorrow?', ['weather', 'hyderabad', 'rain']],
  ]),
  chat('chat-08', 'movies 2026', 'web_search', [
    ['user', 'best movies of 2026'],
    ['assistant', 'Top picks so far: Kokuho, The Long Walk, and Sinners.'],
    ['user', 'Are any of them animated?', ['best', 'movies', '2026', 'animated']],
  ]),
  chat('chat-09', 'tired after lunch', 'chat', [
    ['user', 'Is it normal to feel tired after lunch?'],
    ['assistant', 'Yes, the post-lunch dip is normal — daylight and a short walk help.'],
  ]),
  chat('chat-10', 'exam anxiety', 'chat', [
    ['user', "I've been feeling anxious about exams"],
    [
      'assistant',
      'That is understandable. Breaking study into 25-minute blocks can make it feel manageable.',
    ],
  ]),
  chat('chat-11', 'reverse string python', 'chat', [
    ['user', 'How do I reverse a string in Python?'],
    ['assistant', 'Use slicing: text[::-1].'],
  ]),
  chat('chat-12', 'translate greeting', 'chat', [
    ['user', "Translate 'good morning' to French"],
    ['assistant', "'Good morning' in French is 'Bonjour'."],
  ]),
  chat('chat-13', 'pythagoras discoverer', 'chat', [
    ['user', 'Explain the Pythagorean theorem'],
    ['assistant', 'In a right triangle, a squared plus b squared equals c squared.'],
    ['user', 'Who discovered it?', ['pythagorean', 'theorem', 'discovered']],
  ]),
  chat('chat-14', 'flu news', 'web_search', [
    ['user', 'Latest news on the flu season'],
    ['assistant', 'Flu activity is rising in three states this week, per health officials.'],
  ]),
  chat('chat-15', 'election 2026', 'web_search', [
    ['user', 'Who won the election in 2026?'],
    ['assistant', 'I would need to check current results for the 2026 election.'],
  ]),
  chat('chat-16', 'tesla after apple', 'web_search', [
    ['user', 'Stock price of Apple right now'],
    ['assistant', 'Apple is trading around $232 this morning.'],
    ['user', 'What about Tesla?', ['tesla', 'stock', 'price']],
  ]),
  chat('chat-17', 'small talk', 'chat', [
    ['user', 'hi'],
    ['assistant', 'Hi there! What can I help with?'],
  ]),
  chat('chat-18', 'director follow-up', 'chat', [
    ['user', 'Who directed Kokuho?'],
    ['assistant', 'Kokuho (2025) was directed by Sang-il Lee.'],
    ['user', 'What else did he direct?', ['sang-il lee', 'direct']],
  ]),
  chat('chat-19', 'open in browser', 'tool_action', [
    ['user', 'Open the Croma iPhone page in the browser'],
    ['assistant', 'Opening that page in the browser now.'],
  ]),
  chat('chat-20', 'explicit web search', 'web_search', [
    ['user', 'Search the web for EV scooters under 1 lakh'],
    ['assistant', 'Here is what I found on EV scooters under Rs 1 lakh.'],
  ]),
  chat('chat-21', 'diet recall', 'memory_recall', [
    ['user', "I'm trying to cut down on sugar"],
    ['assistant', 'Cutting sugar gradually works better than quitting all at once.'],
    ['user', 'What did I tell you about my diet?'],
  ]),
  chat('chat-22', 'vegetarian dinner', 'chat', [
    ['user', "I'm vegetarian"],
    ['assistant', 'Noted — I will keep meal ideas vegetarian.'],
    ['user', 'plan dinner'],
    ['assistant', 'How about dal tadka with jeera rice and a side salad?'],
  ]),
  chat('chat-23', 'name recall', 'memory_recall', [
    ['user', 'My name is Sarfaraz'],
    ['assistant', 'Nice to meet you, Sarfaraz.'],
    ['user', "What's my name?"],
  ]),
  chat('chat-24', 'cricket score', 'web_search', [
    ['user', "Who won yesterday's cricket match?"],
    ['assistant', 'India beat Australia by 6 wickets yesterday.'],
    ['user', 'Who scored the most in it?', ['cricket', 'match', 'scored']],
  ]),
  chat('chat-25', 'react after react-native', 'web_search', [
    ['user', 'Latest version of React Native?'],
    ['assistant', 'The latest stable React Native is 0.81.'],
    ['user', 'And React?', ['react', 'version']],
  ]),
  chat('chat-26', 'pasta recipe', 'chat', [
    ['user', 'Give me a pasta recipe'],
    ['assistant', 'Try aglio e olio: garlic, olive oil, chilli flakes, spaghetti.'],
  ]),
  chat('chat-27', 'sleep better', 'chat', [
    ['user', 'How can I sleep better?'],
    ['assistant', 'Keep a fixed wake time, dim lights an hour before bed, skip late caffeine.'],
  ]),
  chat('chat-28', 'simplify black holes', 'chat', [
    ['user', 'Explain black holes'],
    ['assistant', 'Black holes are regions where gravity is so strong that nothing escapes.'],
    ['user', 'Can you explain that more simply?', ['black holes', 'simply']],
  ]),
  chat('chat-29', 'delhi rain', 'web_search', [
    ['user', 'Will it rain in Delhi tomorrow?'],
    ['assistant', 'Delhi expects light rain tomorrow evening.'],
  ]),
];

const LONG_CHAT_FILLER: [string, string][] = [
  ['What is the capital of France?', 'The capital of France is Paris.'],
  ['How many days are in a leap year?', 'A leap year has 366 days.'],
  ['What is photosynthesis?', 'Photosynthesis is how plants convert sunlight into food.'],
  ['Who wrote Hamlet?', 'William Shakespeare wrote Hamlet.'],
  ['What is the boiling point of water?', 'Water boils at 100°C at sea level.'],
  ['How do airplanes fly?', 'Wings generate lift by moving air faster over the top surface.'],
  ['What is the largest ocean?', 'The Pacific Ocean is the largest.'],
  ['Who painted the Mona Lisa?', 'Leonardo da Vinci painted the Mona Lisa.'],
  ['What is gravity?', 'Gravity is the attraction between objects with mass.'],
  ['How tall is Mount Everest?', 'Mount Everest is 8,849 metres tall.'],
  ['What is the speed of light?', 'Light travels at about 300,000 km per second.'],
  ['Who invented the telephone?', 'Alexander Graham Bell is credited with the telephone.'],
  ['What causes tides?', 'Tides are caused mainly by the pull of the moon.'],
  ['What is the hardest natural material?', 'Diamond is the hardest natural material.'],
  ['How many planets are there?', 'There are eight planets in our solar system.'],
  ['What is DNA?', 'DNA carries the genetic instructions for living things.'],
  ['Who wrote the Ramayana?', 'Valmiki is traditionally credited with the Ramayana.'],
  ['What is an earthquake?', 'An earthquake is shaking caused by moving tectonic plates.'],
  ['How do vaccines work?', 'Vaccines train the immune system to recognize a germ.'],
  ['What is the currency of Japan?', 'The currency of Japan is the yen.'],
  ['Who discovered penicillin?', 'Alexander Fleming discovered penicillin.'],
  ['What is climate change?', 'Climate change is the long-term shift in global weather patterns.'],
  ['How old is the Earth?', 'The Earth is about 4.5 billion years old.'],
  ['What is the smallest prime number?', 'The smallest prime number is 2.'],
];

function buildLongChat(): FixtureChat {
  const turns: FixtureTurn[] = [
    { role: 'user', content: "Hi, let's chat for a while." },
    { role: 'assistant', content: 'Sure, I am here. What is on your mind?' },
    { role: 'user', content: "Remember this: my grandmother's village is called Pileru." },
    { role: 'assistant', content: 'Noted — your grandmother is from Pileru.' },
  ];
  for (const [q, a] of LONG_CHAT_FILLER) {
    turns.push({ role: 'user', content: q });
    turns.push({ role: 'assistant', content: a });
  }
  turns.push({ role: 'user', content: "What was my grandmother's village called?" });
  return { id: 'chat-30', topic: '50-turn recall', intent: 'memory_recall', turns };
}

export const FIXTURE_CHATS: FixtureChat[] = [...CHATS, buildLongChat()];

/** Every marked follow-up: chat id, the turn, and its history (turns before it). */
export function followUpCases(): {
  chat: FixtureChat;
  turn: FixtureTurn;
  history: FixtureTurn[];
}[] {
  const out: { chat: FixtureChat; turn: FixtureTurn; history: FixtureTurn[] }[] = [];
  for (const c of FIXTURE_CHATS) {
    c.turns.forEach((t, i) => {
      if (t.role === 'user' && t.expectedTopicWords) {
        out.push({ chat: c, turn: t, history: c.turns.slice(0, i) });
      }
    });
  }
  return out;
}
