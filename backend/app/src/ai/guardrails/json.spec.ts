import { isOneOf, parseJsonObject } from './json.js';

describe('parseJsonObject', () => {
  it('parses an object', () => {
    expect(parseJsonObject('{"a":1,"b":["F1"]}')).toEqual({ a: 1, b: ['F1'] });
    expect(parseJsonObject('  \n{"a":1}\n ')).toEqual({ a: 1 });
  });

  it.each([
    ['blank', ''],
    ['spaces', '   \n  '],
    ['invalid JSON', '{"a":'],
    ['prose', 'Here is the summary.'],
    ['a code fence', '```json\n{"a":1}\n```'],
    ['an array', '[1,2]'],
    ['a string', '"text"'],
    ['a number', '42'],
    ['null', 'null'],
  ])('returns null for %s', (_label, content) => {
    expect(parseJsonObject(content)).toBeNull();
  });

  it('returns null for a missing value', () => {
    expect(parseJsonObject(undefined)).toBeNull();
    expect(parseJsonObject(null)).toBeNull();
  });
});

describe('isOneOf', () => {
  const list = ['PROGRESS', 'RISKS'] as const;

  it('is true only for a member of the list', () => {
    expect(isOneOf('RISKS', list)).toBe(true);
    expect(isOneOf('DELAYS', list)).toBe(false);
    expect(isOneOf('risks', list)).toBe(false);
  });

  it('is false for a non-string', () => {
    expect(isOneOf(undefined, list)).toBe(false);
    expect(isOneOf(1, list)).toBe(false);
    expect(isOneOf(['RISKS'], list)).toBe(false);
  });
});
