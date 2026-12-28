import type { PersistedForgeData } from '../types/forge';
import './secretsClient';

let inMemorySnapshot: PersistedForgeData | null = null;

export function clearInMemorySnapshot(): void {
  inMemorySnapshot = null;
}

/**
 * Loads persisted ForgeX state from the Electron IPC storage bridge when available,
 * falling back to an in-memory snapshot without relying on localStorage.
 */
export async function loadPersistedState(): Promise<PersistedForgeData | null> {
  if (typeof window !== 'undefined' && window.forgeXBridge?.storage) {
    try {
      const data = (await window.forgeXBridge.storage.load()) as PersistedForgeData | null;
      if (data) {
        inMemorySnapshot = data;
        return data;
      }
    } catch {
      // Fall back to in-memory snapshot if IPC storage is unavailable.
    }
  }
  return inMemorySnapshot;
}

/**
 * Persists conversations, automations, extensions, and theme via the host storage bridge.
 */
export async function savePersistedState(data: PersistedForgeData): Promise<void> {
  inMemorySnapshot = data;
  if (typeof window !== 'undefined' && window.forgeXBridge?.storage) {
    try {
      await window.forgeXBridge.storage.save(data);
    } catch {
      // Keep in-memory state consistent even if host persistence rejects.
    }
  }
}
