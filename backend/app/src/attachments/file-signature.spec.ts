import {
  ALLOWED_MIME_TYPES,
  detectMimeType,
  isAllowedMimeType,
} from './file-signature.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 '),
]);
const PDF = Buffer.from('%PDF-1.7\n');

describe('detectMimeType', () => {
  it.each([
    ['JPEG', JPEG, 'image/jpeg'],
    ['PNG', PNG, 'image/png'],
    ['WebP', WEBP, 'image/webp'],
    ['PDF', PDF, 'application/pdf'],
  ])('detects %s', (_name, buffer, mime) => {
    expect(detectMimeType(buffer)).toBe(mime);
  });

  it('returns null for text, even when the content looks harmless', () => {
    expect(detectMimeType(Buffer.from('hello world'))).toBeNull();
  });

  it('returns null for an empty or too-short buffer', () => {
    expect(detectMimeType(Buffer.alloc(0))).toBeNull();
    expect(detectMimeType(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(detectMimeType(PNG.subarray(0, 7))).toBeNull();
    expect(detectMimeType(WEBP.subarray(0, 11))).toBeNull();
    expect(detectMimeType(Buffer.from('%PDF'))).toBeNull();
  });

  it('needs WEBP after RIFF and 4 bytes', () => {
    const wave = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WAVEfmt '),
    ]);
    expect(detectMimeType(wave)).toBeNull();
    expect(detectMimeType(Buffer.from('WEBP'))).toBeNull();
  });

  it('ignores the file name: only the bytes count', () => {
    // A PNG is a PNG whatever it is called; text called .png is not an image.
    expect(detectMimeType(PNG)).toBe('image/png');
    expect(detectMimeType(Buffer.from('not an image.png'))).toBeNull();
  });
});

describe('isAllowedMimeType', () => {
  it('lets receipts take JPEG, PNG, WebP and PDF', () => {
    for (const mime of [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ]) {
      expect(isAllowedMimeType('RECEIPT', mime)).toBe(true);
    }
  });

  it('lets policy images take JPEG, PNG and WebP, not PDF', () => {
    expect(isAllowedMimeType('POLICY_IMAGE', 'image/jpeg')).toBe(true);
    expect(isAllowedMimeType('POLICY_IMAGE', 'image/png')).toBe(true);
    expect(isAllowedMimeType('POLICY_IMAGE', 'image/webp')).toBe(true);
    expect(isAllowedMimeType('POLICY_IMAGE', 'application/pdf')).toBe(false);
  });

  it('rejects null and unknown types', () => {
    expect(isAllowedMimeType('RECEIPT', null)).toBe(false);
    expect(isAllowedMimeType('RECEIPT', 'image/gif')).toBe(false);
  });

  it('lists the allowed types per kind', () => {
    expect(ALLOWED_MIME_TYPES.RECEIPT).toHaveLength(4);
    expect(ALLOWED_MIME_TYPES.POLICY_IMAGE).toHaveLength(3);
  });
});
