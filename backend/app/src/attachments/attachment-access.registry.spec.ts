import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AttachmentAccessRegistry } from './attachment-access.registry.js';
import type { AttachmentRecord } from './attachment.types.js';

const USER: AuthenticatedUser = {
  id: 'u1',
  email: 'u1@example.test',
  fullName: 'User One',
  role: 'PROJECT_MANAGER',
};

function record(kind: AttachmentRecord['kind']): AttachmentRecord {
  return {
    id: 'a1',
    kind,
    fileName: 'f.png',
    mimeType: 'image/png',
    sizeBytes: 1,
    sha256: '0'.repeat(64),
    caption: null,
    uploadedBy: 'u1',
    uploadedByName: 'User One',
    readStatus: 'PENDING',
    readAt: null,
    createdAt: new Date(),
  };
}

describe('AttachmentAccessRegistry', () => {
  it('denies a kind with no registered check', async () => {
    const registry = new AttachmentAccessRegistry();
    expect(await registry.canAccess(USER, record('RECEIPT'))).toBe(false);
  });

  it('uses the registered check and passes the user and record', async () => {
    const registry = new AttachmentAccessRegistry();
    const check = vi.fn().mockResolvedValue(true);
    registry.register('RECEIPT', check);
    const attachment = record('RECEIPT');

    expect(await registry.canAccess(USER, attachment)).toBe(true);
    expect(check).toHaveBeenCalledWith(USER, attachment);
  });

  it('follows a check that returns false', async () => {
    const registry = new AttachmentAccessRegistry();
    registry.register('RECEIPT', async () => false);
    expect(await registry.canAccess(USER, record('RECEIPT'))).toBe(false);
  });

  it('keeps kinds apart', async () => {
    const registry = new AttachmentAccessRegistry();
    registry.register('RECEIPT', async () => true);
    expect(await registry.canAccess(USER, record('POLICY_IMAGE'))).toBe(false);
  });

  it('throws when a kind is registered twice', () => {
    const registry = new AttachmentAccessRegistry();
    registry.register('RECEIPT', async () => true);
    expect(() => registry.register('RECEIPT', async () => true)).toThrow(
      /already registered/,
    );
  });
});
