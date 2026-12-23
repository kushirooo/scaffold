import { buildContentDisposition, sanitiseFileName } from './file-name.js';

describe('sanitiseFileName', () => {
  it('keeps a plain name', () => {
    expect(sanitiseFileName('receipt.jpg')).toBe('receipt.jpg');
  });

  it('drops path parts with / and \\', () => {
    expect(sanitiseFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitiseFileName('C:\\Users\\me\\scan 1.png')).toBe('scan 1.png');
    expect(sanitiseFileName('a/b\\c/d.pdf')).toBe('d.pdf');
  });

  it('removes control characters', () => {
    expect(sanitiseFileName('re\u0000ce\nipt\t.jpg')).toBe('receipt.jpg');
  });

  it('trims spaces', () => {
    expect(sanitiseFileName('   scan.png  ')).toBe('scan.png');
  });

  it('caps the name at 120 characters', () => {
    const name = sanitiseFileName(`${'a'.repeat(200)}.jpg`);
    expect(Array.from(name)).toHaveLength(120);
    expect(name).toBe('a'.repeat(120));
  });

  it('falls back to "file" when nothing is left', () => {
    expect(sanitiseFileName('')).toBe('file');
    expect(sanitiseFileName(undefined)).toBe('file');
    expect(sanitiseFileName('   ')).toBe('file');
    expect(sanitiseFileName('folder/')).toBe('file');
    expect(sanitiseFileName('\u0001\u0002')).toBe('file');
    expect(sanitiseFileName('..')).toBe('file');
  });

  it('keeps non-ASCII names', () => {
    expect(sanitiseFileName('收据 résumé.pdf')).toBe('收据 résumé.pdf');
  });
});

describe('buildContentDisposition', () => {
  it('builds the inline header for an ASCII name', () => {
    expect(buildContentDisposition('receipt.jpg')).toBe(
      `inline; filename="receipt.jpg"; filename*=UTF-8''receipt.jpg`,
    );
  });

  it('gives an ASCII fallback and a percent-encoded UTF-8 name', () => {
    const header = buildContentDisposition('收据 é.pdf');
    expect(header).toBe(
      `inline; filename="__ _.pdf"; filename*=UTF-8''%E6%94%B6%E6%8D%AE%20%C3%A9.pdf`,
    );
    expect(header).toMatch(/^[\x20-\x7e]+$/);
  });

  it('cannot break out of the quoted filename', () => {
    const header = buildContentDisposition('a"b\\c%d\'e.png');
    expect(header).toContain('filename="a_b_c_d\'e.png"');
    expect(header).toContain("filename*=UTF-8''a%22b%5Cc%25d%27e.png");
  });
});
