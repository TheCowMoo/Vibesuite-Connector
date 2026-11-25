import { randomUUID } from 'node:crypto';
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { currentWorkspaceId, recordVisible, workspaceForWrite } from './workspaceContext';

export interface KnowledgeDoc {
  id: string;
  workspaceId?: string;
  name: string;
  content: string;
  createdAt: number;
}

export interface KnowledgeSummary {
  id: string;
  name: string;
  size: number;
  createdAt: number;
  snippet: string;
}

function knowledgeIndexKey(workspaceId = currentWorkspaceId()): string {
  return workspaceId ? REDIS_KEYS.workspaceKnowledgeIndex(workspaceId) : REDIS_KEYS.knowledgeIndex();
}

function knowledgeDocKey(id: string, workspaceId = currentWorkspaceId()): string {
  return workspaceId ? REDIS_KEYS.workspaceKnowledgeDoc(workspaceId, id) : REDIS_KEYS.knowledgeDoc(id);
}

async function knowledgeIds(): Promise<string[]> {
  const workspaceId = currentWorkspaceId();
  let ids = await redis.smembers(knowledgeIndexKey(workspaceId));
  if (workspaceId === 'default') {
    ids = await redis.smembers(REDIS_KEYS.knowledgeIndex());
  }
  return ids;
}

async function readKnowledgeDoc(id: string, workspaceId = currentWorkspaceId()): Promise<string | null> {
  let raw = await redis.get(knowledgeDocKey(id, workspaceId));
  if (!raw && workspaceId === 'default') raw = await redis.get(REDIS_KEYS.knowledgeDoc(id));
  return raw;
}

export async function addKnowledge(name: string, content: string): Promise<KnowledgeDoc> {
  const workspaceId = workspaceForWrite();
  const doc: KnowledgeDoc = {
    id: randomUUID(),
    workspaceId,
    name,
    content,
    createdAt: Date.now(),
  };
  await redis
    .multi()
    .sadd(knowledgeIndexKey(workspaceId), doc.id)
    .set(knowledgeDocKey(doc.id, workspaceId), JSON.stringify(doc))
    .exec();
  return doc;
}

export async function listKnowledge(): Promise<KnowledgeSummary[]> {
  const ids = await knowledgeIds();
  const workspaceId = currentWorkspaceId();
  const docs = await Promise.all(
    ids.map(async (id) => {
      const raw = await readKnowledgeDoc(id, workspaceId);
      if (!raw) return null;
      try {
        const d = JSON.parse(raw) as KnowledgeDoc;
        if (!recordVisible(d.workspaceId)) return null;
        return { id: d.id, name: d.name, size: d.content.length, createdAt: d.createdAt, snippet: d.content.slice(0, 160).replace(/\s+/g, ' ').trim() };
      } catch {
        return null;
      }
    })
  );
  return docs.filter((d): d is KnowledgeSummary => d !== null);
}

export async function getAllKnowledge(): Promise<KnowledgeDoc[]> {
  const ids = await knowledgeIds();
  const workspaceId = currentWorkspaceId();
  const docs = await Promise.all(
    ids.map(async (id) => {
      const raw = await readKnowledgeDoc(id, workspaceId);
      if (!raw) return null;
      try {
        const doc = JSON.parse(raw) as KnowledgeDoc;
        return recordVisible(doc.workspaceId) ? doc : null;
      } catch {
        return null;
      }
    })
  );
  return docs.filter((d): d is KnowledgeDoc => d !== null);
}

export async function deleteKnowledge(id: string): Promise<void> {
  const workspaceId = currentWorkspaceId();
  const raw = await readKnowledgeDoc(id, workspaceId);
  let doc: KnowledgeDoc | null = null;
  if (raw) {
    try {
      doc = JSON.parse(raw) as KnowledgeDoc;
    } catch {
      doc = null;
    }
  }
  if (doc && !recordVisible(doc.workspaceId)) return;
  const multi = redis
    .multi()
    .srem(REDIS_KEYS.knowledgeIndex(), id)
    .del(REDIS_KEYS.knowledgeDoc(id));
  if (workspaceId) {
    multi.srem(REDIS_KEYS.workspaceKnowledgeIndex(workspaceId), id);
    multi.del(REDIS_KEYS.workspaceKnowledgeDoc(workspaceId, id));
  }
  if (doc?.workspaceId) {
    multi.srem(REDIS_KEYS.workspaceKnowledgeIndex(doc.workspaceId), id);
    multi.del(REDIS_KEYS.workspaceKnowledgeDoc(doc.workspaceId, id));
  }
  await multi.exec();
}
