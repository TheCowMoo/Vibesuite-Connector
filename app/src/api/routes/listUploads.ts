import type { FastifyInstance } from 'fastify';
import { createList } from '../../domain/listStore';
import {
  assertListSize,
  listDataRows,
  SegmentationInputError,
} from '../../domain/listSegment';
import { listView } from '../../domain/listView';
import {
  createListUpload,
  deleteListUpload,
  expectedUploadChunks,
  getListUpload,
  getListUploadChunks,
  listUploadLimits,
  saveListUploadChunk,
} from '../../domain/listUploadStore';

function optionalText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function megabytes(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

export async function listUploadRoutes(app: FastifyInstance): Promise<void> {
  /**
   * Start a resumable upload. The browser declares the byte size so the server can reject an
   * oversized list before spending time on chunks; the complete route re-checks the real content.
   */
  app.post('/api/list-uploads', async (req, reply) => {
    const limits = listUploadLimits();
    const b = (req.body || {}) as Record<string, unknown>;
    const totalBytes = Number(b.totalBytes);
    const totalChunks = Number(b.totalChunks);

    if (!Number.isSafeInteger(totalBytes) || totalBytes < 1) {
      reply.code(400).send({ error: 'totalBytes must be a positive integer' });
      return;
    }
    if (totalBytes > limits.maxUploadBytes) {
      reply.code(400).send({
        error: `This list is ${megabytes(totalBytes)} MB. The upload limit is ${limits.maxUploadMb} MB.`,
      });
      return;
    }

    const minimumChunks = expectedUploadChunks(totalBytes, limits.chunkBytes);
    // A browser using a smaller configured chunk size may report more chunks. Chunk PUTs still
    // enforce the server's byte ceiling, and complete checks the assembled byte count exactly.
    const maximumChunks = Math.ceil(totalBytes / (1024 * 1024));
    if (
      !Number.isSafeInteger(totalChunks) ||
      totalChunks < minimumChunks ||
      totalChunks > maximumChunks
    ) {
      reply.code(400).send({
        error: `totalChunks must be between ${minimumChunks} and ${maximumChunks} for a ${megabytes(totalBytes)} MB upload.`,
      });
      return;
    }

    const fileName = optionalText(b.fileName, 500);
    const rec = await createListUpload({
      name: optionalText(b.name, 200) || 'Untitled list',
      criteria: optionalText(b.criteria, 4000),
      ...(fileName ? { fileName } : {}),
      totalBytes,
      totalChunks,
    });
    reply.code(201).send({
      uploadId: rec.id,
      chunkBytes: limits.chunkBytes,
      totalChunks: rec.totalChunks,
      expiresAt: rec.expiresAt,
    });
  });

  /** Store one text chunk. Retries overwrite the same index, so the operation is idempotent. */
  app.put('/api/list-uploads/:id/chunks/:index', async (req, reply) => {
    const { id, index: rawIndex } = req.params as { id: string; index: string };
    const index = Number(rawIndex);
    const rec = await getListUpload(id);
    if (!rec) {
      reply.code(404).send({ error: 'not found' });
      return;
    }
    if (!Number.isSafeInteger(index) || index < 0 || index >= rec.totalChunks) {
      reply.code(400).send({ error: `index must be between 0 and ${rec.totalChunks - 1}` });
      return;
    }

    const b = (req.body || {}) as Record<string, unknown>;
    if (typeof b.data !== 'string') {
      reply.code(400).send({ error: 'data must be a string' });
      return;
    }
    const limits = listUploadLimits();
    const bytes = Buffer.byteLength(b.data, 'utf8');
    if (bytes > limits.chunkBytes) {
      reply.code(400).send({
        error: `This chunk is ${megabytes(bytes)} MB. The chunk limit is ${limits.chunkMb} MB.`,
      });
      return;
    }

    await saveListUploadChunk(rec.id, index, b.data);
    return { ok: true, index, bytes };
  });

  /** Reassemble, validate and turn the upload into a normal list record. */
  app.post('/api/list-uploads/:id/complete', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const rec = await getListUpload(id);
    if (!rec) {
      reply.code(404).send({ error: 'not found' });
      return;
    }

    const chunks = await getListUploadChunks(rec);
    const missingIndex = chunks.findIndex((chunk) => chunk == null);
    if (missingIndex !== -1) {
      await deleteListUpload(id);
      reply.code(400).send({
        error: `Upload is incomplete: chunk ${missingIndex + 1} of ${rec.totalChunks} is missing.`,
      });
      return;
    }

    const content = chunks.join('');
    const limits = listUploadLimits();
    const contentBytes = Buffer.byteLength(content, 'utf8');
    if (contentBytes > limits.maxUploadBytes) {
      await deleteListUpload(id);
      reply.code(400).send({
        error: `This list is ${megabytes(contentBytes)} MB. The upload limit is ${limits.maxUploadMb} MB.`,
      });
      return;
    }
    if (contentBytes !== rec.totalBytes) {
      await deleteListUpload(id);
      reply.code(400).send({
        error:
          `The uploaded text is ${contentBytes} bytes but ${rec.totalBytes} bytes were declared. ` +
          'Save the file as UTF-8 and try again.',
      });
      return;
    }

    const rows = listDataRows(content);
    try {
      assertListSize(rows, content.length, limits.maxRows, limits.maxUploadBytes);
    } catch (err) {
      if (err instanceof SegmentationInputError) {
        await deleteListUpload(id);
        reply.code(400).send({ error: err.message });
        return;
      }
      throw err;
    }

    const created = await createList(rec.name, content, rec.criteria, rows.length);
    await deleteListUpload(id);
    return { list: listView(created, null, null) };
  });

  app.delete('/api/list-uploads/:id', async (req) => {
    const id = (req.params as { id: string }).id;
    await deleteListUpload(id);
    return { ok: true };
  });
}
