import { AsyncLocalStorage } from 'node:async_hooks';
import { DEFAULT_WORKSPACE_ID, type WorkspaceRole } from './workspace';

export interface ActiveWorkspace {
  workspaceId: string;
  role: WorkspaceRole;
  userId?: string;
}

const storage = new AsyncLocalStorage<ActiveWorkspace | undefined>();

/** Run a request/job inside one workspace. Stores read this instead of trusting the browser. */
export function runInWorkspace<T>(context: ActiveWorkspace, fn: () => T): T {
  return storage.run(context, fn);
}

export function currentWorkspace(): ActiveWorkspace | undefined {
  return storage.getStore();
}

/** Worker entrypoints: bind the job's workspace to the current async execution. */
export function enterWorkspace(context: ActiveWorkspace): void {
  storage.enterWith(context);
}

/**
 * Workers call this before reading the record that identifies their workspace. It stops a
 * previously processed job's workspace from filtering out the next job's record.
 */
export function clearWorkspace(): void {
  storage.enterWith(undefined);
}

export function currentWorkspaceId(): string | undefined {
  return storage.getStore()?.workspaceId;
}

export function currentWorkspaceRole(): WorkspaceRole | undefined {
  return storage.getStore()?.role;
}

/** A new record belongs to the active workspace; auth-off/dev writes land in the Default workspace. */
export function workspaceForWrite(): string {
  return currentWorkspaceId() || DEFAULT_WORKSPACE_ID;
}

/**
 * Defense in depth for direct ID lookups. Without a context (workers, migration, old tests) the
 * record is readable; every API request runs inside a context.
 */
export function recordVisible(workspaceId: string | undefined): boolean {
  const active = currentWorkspaceId();
  if (!active) return true;
  return (workspaceId || DEFAULT_WORKSPACE_ID) === active;
}

/** A scoped key only when a request/job context exists; otherwise the legacy key is used. */
export function scopedKey(legacy: string, scoped: string): string {
  return currentWorkspaceId() ? scoped : legacy;
}

export function scopedWorkspaceId(): string | undefined {
  return currentWorkspaceId();
}
