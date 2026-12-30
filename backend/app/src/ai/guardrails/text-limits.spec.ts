import { cutToSentence, limitWords } from './text-limits.js';

describe('cutToSentence', () => {
  it('returns short text unchanged', () => {
    expect(cutToSentence('Short one.', 50)).toBe('Short one.');
  });

  it('cuts after the last full sentence that fits', () => {
    const text = 'First sentence. Second sentence. Third sentence is long.';
    expect(cutToSentence(text, 40)).toBe('First sentence. Second sentence.');
  });

  it('keeps a sentence that ends exactly at the limit', () => {
    const text = 'First sentence. Second one.';
    expect(cutToSentence(text, 15)).toBe('First sentence.');
  });

  it('handles ? and !', () => {
    expect(cutToSentence('Is it late? Yes! Very very late indeed.', 20)).toBe(
      'Is it late? Yes!',
    );
  });

  it('does not treat the point of a decimal number as a sentence end', () => {
    const text = 'Spent RM 4.5 million so far on the block and more.';
    const result = cutToSentence(text, 12);
    expect(result).not.toBe('Spent RM 4.');
    expect(result.length).toBeLessThanOrEqual(12);
    expect(result.endsWith('…')).toBe(true);
  });

  it('cuts at a word with an ellipsis when no full sentence fits', () => {
    const result = cutToSentence('one two three four five six', 15);
    expect(result).toBe('one two three…');
    expect(result.length).toBeLessThanOrEqual(15);
  });

  it('never returns more than maxChars', () => {
    const text = 'a'.repeat(300);
    expect(cutToSentence(text, 200).length).toBeLessThanOrEqual(200);
  });

  it('does not split on common abbreviations', () => {
    const text = 'Assigned to Mr. Tan at No. 3 Sdn. Bhd. More details follow here.';
    expect(cutToSentence(text, 30)).toBe('Assigned to Mr. Tan at No. 3…');
    expect(cutToSentence(text, 40)).toBe('Assigned to Mr. Tan at No. 3 Sdn. Bhd.…');
    const twoSentences = 'Met Mr. Tan at No. 3 today. Details follow tomorrow morning.';
    expect(cutToSentence(twoSentences, 32)).toBe('Met Mr. Tan at No. 3 today.');
  });

  it('cuts multi-line bullet lists at newline boundaries without leaving a dangling colon', () => {
    const text = 'Open tasks:\n- Pour slab\n- Fit rebar\n- Inspect site';
    expect(cutToSentence(text, 36)).toBe('Open tasks:\n- Pour slab\n- Fit rebar');
    expect(cutToSentence(text, 24)).toBe('Open tasks:\n- Pour slab');
    expect(cutToSentence(text, 12)).not.toBe('Open tasks:');
  });
});

describe('limitWords', () => {
  it('returns text within the limit unchanged', () => {
    expect(limitWords('One two three.', 3)).toBe('One two three.');
  });

  it('cuts after the last full sentence within the word limit', () => {
    const text = 'One two three. Four five six. Seven eight nine ten.';
    expect(limitWords(text, 5)).toBe('One two three.');
    expect(limitWords(text, 7)).toBe('One two three. Four five six.');
  });

  it('keeps a sentence that ends at the word limit', () => {
    expect(limitWords('One two three. Four five.', 3)).toBe('One two three.');
  });

  it('cuts at a word boundary with an ellipsis when there is no full sentence', () => {
    const result = limitWords('one two three four five six', 4);
    expect(result.split(/\s+/).length).toBeLessThanOrEqual(4);
    expect(result.endsWith('…')).toBe(true);
  });

  it('counts words, not characters', () => {
    const result = limitWords(`${'word '.repeat(150)}`.trim(), 120);
    expect(result.split(/\s+/).length).toBeLessThanOrEqual(120);
  });
});
