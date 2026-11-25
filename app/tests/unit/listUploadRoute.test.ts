import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';

vi.mock('../../src/domain/listStore', () => ({
  createList: vi.fn(),
}));

vi.mock('../../src/domain/listUploadStore', () => ({
  createListUpload: vi.fn(),
  deleteListUpload: vi.fn(),
  getListUpload: vi.fn(),
  getListUploadChunks: vi.fn(),
  listUploadLimits: vi.fn(() => ({
    maxUploadMb: 100,
    maxUploadBytes: 100 * 1024 * 1024,
    maxRows: 100_000,
    chunkMb: 4,
    chunkBytes: 4 * 1024 * 1024,
    totalChunks: 25,
    ttlSeconds: 3600,
  })),
  saveListUploadChunk: vi.fn(),
  expectedUploadChunks: (totalBytes: number, chunkBytes: number) => Math.ceil(totalBytes / chunkBytes),
}));

import { listUploadRoutes } from '../../src/api/routes/listUploads';
import { createList } from '../../src/domain/listStore';
import {
  createListUpload,
  deleteListUpload,
  getListUpload,
  getListUploadChunks,
  listUploadLimits,
  saveListUploadChunk,
} from '../../src/domain/listUploadStore';

const CHUNK_BYTES = 4 * 1024 * 1024;

const createListMock = createList as unknown as ReturnType<typeof vi.fn>;
const createUploadMock = createListUpload as unknown as ReturnType<typeof vi.fn>;
const deleteUploadMock = deleteListUpload as unknown as ReturnType<typeof vi.fn>;
const getUploadMock = getListUpload as unknown as ReturnType<typeof vi.fn>;
const getChunksMock = getListUploadChunks as unknown as ReturnType<typeof vi.fn>;
const saveChunkMock = saveListUploadChunk as unknown as ReturnType<typeof vi.fn>;
const limitsMock = listUploadLimits as unknown as ReturnType<typeof vi.fn>;

const upload = {
  id: 'upload1',
  name: 'Webinar list',
  criteria: 'Intent',
  fileName: 'leads.csv',
  totalBytes: CHUNK_BYTES + 12,
  totalChunks: 2,
  createdAt: 1,
  expiresAt: 2,
};

const list = {
  id: 'list1',
  name: 'Webinar list',
  content: 'Email,Name\nada@example.com,Ada\ngrace@example.com,Grace',
  criteria: 'Intent',
  rowCount: 2,
  createdAt: 1,
  updatedAt: 1,
};

async function build(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 25 * 1024 * 1024 });
  await app.register(listUploadRoutes);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  createUploadMock.mockResolvedValue(upload);
  getUploadMock.mockResolvedValue(upload);
  getChunksMock.mockResolvedValue([
    'Email,Name\nada@example.com,Ada\n',
    'grace@example.com,Grace',
  ]);
  saveChunkMock.mockResolvedValue(undefined);
  deleteUploadMock.mockResolvedValue(undefined);
  createListMock.mockResolvedValue(list);
});

describe('POST /api/list-uploads', () => {
  it('starts an upload when the declared byte size and chunk count agree', async () => {
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/api/list-uploads',
      payload: {
        name: 'Webinar list',
        criteria: 'Intent',
        fileName: 'leads.csv',
        totalBytes: upload.totalBytes,
        totalChunks: upload.totalChunks,
      },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().uploadId).toBe('upload1');
    expect(res.json().chunkBytes).toBe(CHUNK_BYTES);
    expect(createUploadMock).toHaveBeenCalledWith({
      name: 'Webinar list',
      criteria: 'Intent',
      fileName: 'leads.csv',
      totalBytes: upload.totalBytes,
      totalChunks: upload.totalChunks,
    });
    await app.close();
  });

  it('rejects a list above the configured byte ceiling before storing metadata', async () => {
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/api/list-uploads',
      payload: {
        totalBytes: 100 * 1024 * 1024 + 1,
        totalChunks: 26,
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('100 MB');
    expect(createUploadMock).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects a chunk count that does not match the declared bytes', async () => {
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/api/list-uploads',
      payload: { totalBytes: upload.totalBytes, totalChunks: 1 },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('totalChunks must be between 2 and 5');
    expect(createUploadMock).not.toHaveBeenCalled();
    await app.close();
  });

  it('accepts more chunks when a client uses a smaller chunk size', async () => {
    createUploadMock.mockResolvedValue({ ...upload, totalChunks: 5 });
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/api/list-uploads',
      payload: { totalBytes: upload.totalBytes, totalChunks: 5 },
    });

    expect(res.statusCode).toBe(201);
    expect(createUploadMock).toHaveBeenCalledWith(
      expect.objectContaining({ totalBytes: upload.totalBytes, totalChunks: 5 }),
    );
    await app.close();
  });
});

describe('PUT /api/list-uploads/:id/chunks/:index', () => {
  it('stores a chunk at its declared index', async () => {
    const app = await build();

    const res = await app.inject({
      method: 'PUT',
      url: '/api/list-uploads/upload1/chunks/1',
      payload: { data: 'grace@example.com,Grace' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().index).toBe(1);
    expect(saveChunkMock).toHaveBeenCalledWith('upload1', 1, 'grace@example.com,Grace');
    await app.close();
  });

  it('rejects an out-of-range index', async () => {
    const app = await build();

    const res = await app.inject({
      method: 'PUT',
      url: '/api/list-uploads/upload1/chunks/2',
      payload: { data: 'ignored' },
    });

    expect(res.statusCode).toBe(400);
    expect(saveChunkMock).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects a chunk larger than the configured chunk size', async () => {
    const app = await build();

    const res = await app.inject({
      method: 'PUT',
      url: '/api/list-uploads/upload1/chunks/0',
      payload: { data: 'x'.repeat(CHUNK_BYTES + 1) },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('chunk limit is 4 MB');
    expect(saveChunkMock).not.toHaveBeenCalled();
    await app.close();
  });

  it('returns 404 for an unknown upload', async () => {
    getUploadMock.mockResolvedValue(null);
    const app = await build();

    const res = await app.inject({
      method: 'PUT',
      url: '/api/list-uploads/missing/chunks/0',
      payload: { data: 'ignored' },
    });

    expect(res.statusCode).toBe(404);
    await app.close();
  });
});

describe('POST /api/list-uploads/:id/complete', () => {
  it('joins the chunks, validates and creates the list', async () => {
    const content = 'Email,Name\nada@example.com,Ada\ngrace@example.com,Grace';
    getUploadMock.mockResolvedValue({ ...upload, totalBytes: Buffer.byteLength(content, 'utf8') });
    const app = await build();

    const res = await app.inject({ method: 'POST', url: '/api/list-uploads/upload1/complete' });

    expect(res.statusCode).toBe(200);
    expect(createListMock).toHaveBeenCalledWith(
      'Webinar list',
      'Email,Name\nada@example.com,Ada\ngrace@example.com,Grace',
      'Intent',
      2,
    );
    expect(deleteUploadMock).toHaveBeenCalledWith('upload1');
    expect(res.json().list.rowCount).toBe(2);
    expect(res.json().list.content).toBeUndefined();
    await app.close();
  });

  it('rejects decoded content whose byte count differs from the declared file size', async () => {
    getUploadMock.mockResolvedValue({ ...upload, totalBytes: upload.totalBytes + 100 });
    const app = await build();

    const res = await app.inject({ method: 'POST', url: '/api/list-uploads/upload1/complete' });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('Save the file as UTF-8');
    expect(createListMock).not.toHaveBeenCalled();
    expect(deleteUploadMock).toHaveBeenCalledWith('upload1');
    await app.close();
  });

  it('rejects an assembled list above the row cap', async () => {
    const content = 'ada@example.com\ngrace@example.com\nalan@example.com';
    getUploadMock.mockResolvedValue({
      ...upload,
      totalBytes: Buffer.byteLength(content, 'utf8'),
      totalChunks: 1,
    });
    getChunksMock.mockResolvedValue([content]);
    limitsMock.mockReturnValueOnce({
      maxUploadMb: 100,
      maxUploadBytes: 100 * 1024 * 1024,
      maxRows: 2,
      chunkMb: 4,
      chunkBytes: CHUNK_BYTES,
      ttlSeconds: 3600,
    });
    const app = await build();

    const res = await app.inject({ method: 'POST', url: '/api/list-uploads/upload1/complete' });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('maximum is 2 rows');
    expect(createListMock).not.toHaveBeenCalled();
    expect(deleteUploadMock).toHaveBeenCalledWith('upload1');
    await app.close();
  });

  it('does not create a list when a chunk is missing, and cleans up the upload', async () => {
    getChunksMock.mockResolvedValue(['Email,Name\nada@example.com,Ada\n', null]);
    const app = await build();

    const res = await app.inject({ method: 'POST', url: '/api/list-uploads/upload1/complete' });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('chunk 2 of 2 is missing');
    expect(createListMock).not.toHaveBeenCalled();
    expect(deleteUploadMock).toHaveBeenCalledWith('upload1');
    await app.close();
  });

  it('returns 404 after the upload expired', async () => {
    getUploadMock.mockResolvedValue(null);
    const app = await build();

    const res = await app.inject({ method: 'POST', url: '/api/list-uploads/upload1/complete' });

    expect(res.statusCode).toBe(404);
    expect(createListMock).not.toHaveBeenCalled();
    await app.close();
  });
});

describe('DELETE /api/list-uploads/:id', () => {
  it('discards an upload', async () => {
    const app = await build();

    const res = await app.inject({ method: 'DELETE', url: '/api/list-uploads/upload1' });

    expect(res.statusCode).toBe(200);
    expect(deleteUploadMock).toHaveBeenCalledWith('upload1');
    await app.close();
  });
});

