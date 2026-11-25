import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const multi = {
    hset: vi.fn(),
    expire: vi.fn(),
    exec: vi.fn(),
  };
  multi.hset.mockReturnValue(multi);
  multi.expire.mockReturnValue(multi);
  multi.exec.mockResolvedValue([]);
  return {
    multi,
    redis: {
      set: vi.fn(),
      get: vi.fn(),
      hmget: vi.fn(),
      del: vi.fn(),
      multi: vi.fn(() => multi),
    },
  };
});

vi.mock('../../src/queue/connection', () => ({ redis: mocks.redis }));

import { REDIS_KEYS } from '../../src/config/constants';
import {
  createListUpload,
  deleteListUpload,
  expectedUploadChunks,
  getListUpload,
  getListUploadChunks,
  listUploadLimits,
  saveListUploadChunk,
} from '../../src/domain/listUploadStore';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.multi.hset.mockReturnValue(mocks.multi);
  mocks.multi.expire.mockReturnValue(mocks.multi);
  mocks.multi.exec.mockResolvedValue([]);
  mocks.redis.multi.mockReturnValue(mocks.multi);
});

describe('expectedUploadChunks', () => {
  it('rounds partial chunks up', () => {
    expect(expectedUploadChunks(8 * 1024 * 1024, 4 * 1024 * 1024)).toBe(2);
    expect(expectedUploadChunks(8 * 1024 * 1024 + 1, 4 * 1024 * 1024)).toBe(3);
  });

  it('returns zero for invalid input', () => {
    expect(expectedUploadChunks(0, 4)).toBe(0);
    expect(expectedUploadChunks(10, 0)).toBe(0);
  });
});

describe('list upload store', () => {
  it('stores metadata with the configured TTL', async () => {
    const record = await createListUpload({
      name: 'Webinar list',
      criteria: 'Intent',
      fileName: 'leads.csv',
      totalBytes: 8,
      totalChunks: 2,
    });

    expect(record.id).toBeTruthy();
    expect(mocks.redis.set).toHaveBeenCalledWith(
      REDIS_KEYS.listUpload(record.id),
      expect.any(String),
      'EX',
      listUploadLimits().ttlSeconds,
    );
    const stored = JSON.parse(mocks.redis.set.mock.calls[0][1] as string);
    expect(stored.totalBytes).toBe(8);
    expect(stored.totalChunks).toBe(2);
  });

  it('refreshes both TTLs when a chunk is saved', async () => {
    await saveListUploadChunk('upload1', 3, 'ada@example.com,Ada');

    expect(mocks.multi.hset).toHaveBeenCalledWith(
      REDIS_KEYS.listUploadChunks('upload1'),
      '3',
      'ada@example.com,Ada',
    );
    expect(mocks.multi.expire).toHaveBeenCalledWith(
      REDIS_KEYS.listUploadChunks('upload1'),
      listUploadLimits().ttlSeconds,
    );
    expect(mocks.multi.expire).toHaveBeenCalledWith(
      REDIS_KEYS.listUpload('upload1'),
      listUploadLimits().ttlSeconds,
    );
  });

  it('reads one slot per declared chunk index', async () => {
    mocks.redis.hmget.mockResolvedValue(['first', null]);
    const chunks = await getListUploadChunks({
      id: 'upload1',
      name: 'List',
      criteria: '',
      totalBytes: 10,
      totalChunks: 2,
      createdAt: 1,
      expiresAt: 2,
    });

    expect(chunks).toEqual(['first', null]);
    expect(mocks.redis.hmget).toHaveBeenCalledWith(
      REDIS_KEYS.listUploadChunks('upload1'),
      '0',
      '1',
    );
  });

  it('ignores corrupt or expired metadata', async () => {
    mocks.redis.get.mockResolvedValue('{not-json');
    await expect(getListUpload('upload1')).resolves.toBeNull();
  });

  it('deletes metadata and chunks together', async () => {
    await deleteListUpload('upload1');
    expect(mocks.redis.del).toHaveBeenCalledWith(
      REDIS_KEYS.listUpload('upload1'),
      REDIS_KEYS.listUploadChunks('upload1'),
    );
  });
});
