import { neutralFileName, toPassages } from './file-reader.service.js';

describe('toPassages', () => {
  it('returns nothing for blank text', () => {
    expect(toPassages('  \n\n ')).toEqual([]);
  });

  it('packs short paragraphs into one passage', () => {
    expect(toPassages('First.\n\nSecond.')).toEqual(['First.\n\nSecond.']);
  });

  it('keeps every passage at 1,000 characters or fewer', () => {
    const passages = toPassages(`${'a'.repeat(2500)}\n\n${'b'.repeat(400)}`);
    expect(passages.length).toBeGreaterThanOrEqual(3);
    expect(passages.every((passage) => passage.length <= 1000)).toBe(true);
    expect(passages.join('').replace(/\s/g, '')).toBe(
      'a'.repeat(2500) + 'b'.repeat(400),
    );
  });
});

describe('toPassages with a smaller limit', () => {
  it('keeps every passage within the limit it is given', () => {
    const passages = toPassages('w'.repeat(900), 300);
    expect(passages).toHaveLength(3);
    expect(passages.every((passage) => passage.length <= 300)).toBe(true);
  });
});

describe('neutralFileName', () => {
  it.each([
    ['image/jpeg', 'file.jpg'],
    ['image/png', 'file.png'],
    ['image/webp', 'file.webp'],
    ['application/pdf', 'file.pdf'],
    ['application/x-unknown', 'file.bin'],
  ])('names a %s file %s', (mime, name) => {
    expect(neutralFileName(mime)).toBe(name);
  });
});
