import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../data/interview';
import { pickQuestions, scoreAnswer, verdict } from './interview';

const about = QUESTIONS.general[0];
const all = Object.values(QUESTIONS).flat();

describe('interview scoring', () => {
  it('finds the points an answer covers and the ones it misses', () => {
    const r = scoreAnswer(about, 'I work as a developer and I have two years of experience in this job', 8);
    expect(r.covered.map((c) => c.label)).toEqual(['Your role now', 'Your experience']);
    expect(r.missed.map((c) => c.label)).toEqual(['Your skills or an achievement', 'What you want next']);
  });

  it('gives a full, clear answer a high score', () => {
    const text =
      "Hello, I'm a frontend developer from Surat. I have two years of experience with React. In my current job I build web apps for " +
      'many customers and I created a new design for our chat product, and my team gave me an award for it. I am good at clean code. ' +
      'Now I am looking for a bigger challenge where I can learn from senior people and work on a product used around the world.';
    const r = scoreAnswer(about, text, 35);
    expect(r.missed).toEqual([]);
    expect(r.score).toBeGreaterThanOrEqual(90);
  });

  it('gives nothing for silence or a few stray words', () => {
    expect(scoreAnswer(about, '', 60).score).toBe(0);
    expect(scoreAnswer(about, 'developer experience project', 60)).toMatchObject({ score: 0, covered: [] });
    expect(verdict(scoreAnswer(about, '', 60))).toMatch(/could not hear/);
  });

  it('tells an off-topic answer apart from a short one', () => {
    const off = scoreAnswer(about, 'the weather is very nice today and the river near the old bridge is blue and calm', 8);
    expect(verdict(off)).toMatch(/did not answer/);
  });

  it('takes marks off for filler words', () => {
    const clean = 'I am a developer with three years of experience and I built many projects and now I want to grow more';
    const messy = `basically like ${clean} like you know actually`;
    expect(scoreAnswer(about, messy, 12).score).toBeLessThan(scoreAnswer(about, clean, 10).score);
  });

  it('does not match a key word inside a different word', () => {
    const own = QUESTIONS.frontend[1];
    const r = scoreAnswer(own, 'we went down town and had known the brown dog for a long time', 8);
    expect(r.covered).toEqual([]);
  });
});

describe('interview questions', () => {
  it('has a key word in every example, so following a hint always counts', () => {
    for (const q of all) {
      for (const pt of q.points) {
        const text = `${pt.example} blue blue blue blue blue blue blue blue`;
        expect(scoreAnswer(q, text, 10).covered.map((c) => c.label), `${q.ask} / ${pt.label}`).toContain(pt.label);
      }
    }
  });

  it('picks different questions', () => {
    const three = pickQuestions(QUESTIONS.general, 3);
    expect(new Set(three).size).toBe(3);
    expect(pickQuestions([1, 2], 5)).toHaveLength(2);
  });
});
