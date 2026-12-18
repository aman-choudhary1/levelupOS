import { describe, expect, it } from 'vitest';
import { analyzeSpeech, nextPhraseReview, practiceScore, practiceStreak, speechTips } from '../src/english.js';

describe('English practice', () => {
  it('counts words, pace, fillers (multi-word first), hedges and repeats', () => {
    const t = 'Um, so basically I I built a web app. You know, it was kind of hard. I guess I learned a lot, like, really a lot.';
    const m = analyzeSpeech(t, 30);
    expect(m.words).toBe(26);
    expect(m.wpm).toBe(52);
    expect(m.fillers).toEqual({ 'you know': 1, 'kind of': 1, basically: 1, like: 1, um: 1 });
    expect(m.fillerCount).toBe(5);
    expect(m.fillersPerMinute).toBe(10);
    expect(m.hedgeCount).toBe(2); // "kind of", "i guess"
    expect(m.repeats).toBe(1);
    expect(m.sentences).toBe(3);
  });

  it('does not count fillers inside other words', () => {
    const m = analyzeSpeech('I liked the umbrella and the actual result was likely good.', 6);
    expect(m.fillerCount).toBe(0);
  });

  it('scores pace, fillers and rating transparently', () => {
    const good = analyzeSpeech(Array.from({ length: 130 }, () => 'word').join(' ').replace(/word/g, (_, i) => `w${i}`), 60);
    const s = practiceScore(good, { fluency: 5, clarity: 5, confidence: 5, structure: 5 });
    expect(s.score).toBe(100);
    expect(practiceScore(null, { fluency: 1, clarity: 1, confidence: 1, structure: 1 }).score).toBe(0);
    expect(practiceScore(null, null).score).toBe(0);
    const fast = analyzeSpeech(Array.from({ length: 220 }, (_, i) => `w${i}`).join(' '), 60);
    expect(practiceScore(fast, null).parts[0]!.points).toBeLessThan(25);
  });

  it('gives concrete tips', () => {
    expect(speechTips(analyzeSpeech('hi', 5))[0]).toMatch(/at least/);
    const tips = speechTips(analyzeSpeech('um um like like you know '.repeat(10) + Array.from({ length: 60 }, (_, i) => `w${i}`).join(' '), 60));
    expect(tips.join(' ')).toMatch(/fillers/);
  });

  it('phrase review and streak', () => {
    expect(nextPhraseReview(0, 'good')).toEqual({ intervalIndex: 1, days: 3 });
    expect(nextPhraseReview(1, 'easy')).toEqual({ intervalIndex: 3, days: 15 });
    expect(nextPhraseReview(4, 'easy')).toEqual({ intervalIndex: 4, days: 30 });
    expect(nextPhraseReview(3, 'again')).toEqual({ intervalIndex: 0, days: 1 });
    expect(practiceStreak(['2026-12-13', '2026-12-14', '2026-12-15'], '2026-12-15')).toBe(3);
    expect(practiceStreak(['2026-12-13', '2026-12-14'], '2026-12-15')).toBe(2);
    expect(practiceStreak(['2026-12-12'], '2026-12-15')).toBe(0);
  });
});
