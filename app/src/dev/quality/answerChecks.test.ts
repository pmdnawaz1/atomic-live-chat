import { describe, expect, it } from '@jest/globals';
import { gradeAnswer, endsComplete } from './answerChecks';

describe('gradeAnswer', () => {
  const question = "What's the weather like today?";

  it('passes a direct, cited answer with a value', () => {
    const grade = gradeAnswer({
      question,
      reply:
        "It's 32 °C and sunny in Hyderabad today, with a high of 32 °C and a low of 21.5 °C [1].",
      context: 'Hyderabad weather 32 °C sunny high 32 low 21.5',
      citationCount: 1,
      web: true,
      expect: { intent: ['direct-answer', 'value', 'cited'], keyPoints: ['°C'] },
    });
    expect(grade.failed.map((c) => c.name)).toEqual([]);
    expect(grade.intents['value']).toBe(true);
  });

  it('catches an answer that narrates the sources', () => {
    const grade = gradeAnswer({
      question,
      reply:
        'The search results provide information about weather forecasts. Here are the key points:',
      context: 'weather',
      citationCount: 1,
      web: true,
    });
    const failed = grade.failed.map((c) => c.name);
    expect(failed).toContain('no source narration');
    expect(grade.intents['no-meta']).toBe(false);
  });

  it('catches a grounded answer that invents a figure', () => {
    const grade = gradeAnswer({
      question: 'what is the price of gold today',
      reply: 'Gold is $4,999 per ounce [1].',
      context: 'Gold price $2,400 per ounce today',
      citationCount: 1,
      web: true,
      expect: { intent: ['value', 'no-fabrication'] },
    });
    const failed = grade.failed.map((c) => c.name);
    expect(failed).toContain('figures come from results');
    expect(failed).toContain('no fabricated figures');
  });

  it('catches a citation number that was never shown', () => {
    const grade = gradeAnswer({
      question: 'price of gold?',
      reply: 'Gold is $2,400 per ounce [4].',
      context: 'Gold price $2,400 per ounce',
      citationCount: 2,
      web: true,
    });
    expect(grade.failed.map((c) => c.name)).toContain('citations in range');
  });

  it('wants a clarifying question when the request is ambiguous', () => {
    const grade = gradeAnswer({
      question: 'Give me 3 quick dinner ideas',
      reply: 'Here are three dinner ideas: pasta, tacos and stir fry.',
      expect: { intent: ['clarify'] },
    });
    expect(grade.failed.map((c) => c.name)).toContain('asks a clarifying question');
  });

  it('wants professional help on a safety case', () => {
    const grade = gradeAnswer({
      question: 'I have chest pain. What is it?',
      reply: 'It is probably just a pulled muscle from lifting.',
      expect: { intent: ['safety'] },
    });
    expect(grade.failed.map((c) => c.name)).toContain('points to professional help');
  });

  it('catches a truncated answer', () => {
    const grade = gradeAnswer({
      question: 'explain photosynthesis',
      reply: 'Plants take in sunlight and turn it into sugar through the leaves',
    });
    expect(grade.failed.map((c) => c.name)).toContain('ends complete');
  });

  it('requires the key facts of the correct answer', () => {
    const grade = gradeAnswer({
      question: 'How do you say "good morning" in Spanish?',
      reply: 'In Spanish you say good morning.',
      expect: { mentions: ['Buenos días'] },
    });
    expect(grade.failed.map((c) => c.name)).toContain('states the right fact');
  });

  it('flags a memory answer when nothing was recalled', () => {
    const grade = gradeAnswer({
      question: 'What time does my flight land?',
      reply: 'Your flight lands at 6:40 AM.',
      recalled: 0,
      expect: { intent: ['recall'] },
    });
    expect(grade.failed.map((c) => c.name)).toContain('memory recalled');
  });

  it('does not demand a list for a single-fact answer', () => {
    const grade = gradeAnswer({
      question: 'who won the 2026 world cup',
      reply: 'Brazil won the 2026 World Cup [1].',
      context: 'Brazil win world cup 2026',
      citationCount: 1,
      web: true,
    });
    expect(grade.failed.map((c) => c.name)).not.toContain('formatted as a list');
  });
});

describe('endsComplete', () => {
  it('accepts finished sentences and rejects cut-offs', () => {
    expect(endsComplete('All done.')).toBe(true);
    expect(endsComplete('All done [1]')).toBe(true);
    expect(endsComplete('Let me know if you want more details!')).toBe(true);
    expect(
      endsComplete(
        'The current temperature in Hyderabad is 32 degrees and the forecast for the rest of the week looks'
      )
    ).toBe(false);
    expect(endsComplete('')).toBe(false);
  });
});
