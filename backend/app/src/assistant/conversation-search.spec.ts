import { matchedText } from './conversation-search.js';

describe('matchedText', () => {
  it('returns a short message whole', () => {
    expect(matchedText('The slab pour is late.', 'slab')).toBe(
      'The slab pour is late.',
    );
  });

  it('centres about 160 characters on the match, with ellipses', () => {
    const text = `${'a '.repeat(200)}needle${' b'.repeat(200)}`;
    const result = matchedText(text, 'NEEDLE');
    expect(result.startsWith('…')).toBe(true);
    expect(result.endsWith('…')).toBe(true);
    expect(result).toContain('needle');
    const body = result.slice(1, -1);
    expect(body.length).toBeLessThanOrEqual(160);
    expect(body.length).toBeGreaterThan(140);
    expect(body.indexOf('needle')).toBeGreaterThan(60);
    expect(body.indexOf('needle')).toBeLessThan(100);
  });

  it('keeps the start when the match is near it', () => {
    const text = `needle ${'x '.repeat(200)}`;
    const result = matchedText(text, 'needle');
    expect(result.startsWith('needle')).toBe(true);
    expect(result.endsWith('…')).toBe(true);
  });

  it('collapses whitespace', () => {
    expect(matchedText('one\n\n  two', 'two')).toBe('one two');
  });
});
