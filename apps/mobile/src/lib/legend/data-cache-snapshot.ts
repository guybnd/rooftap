// HOUP-86: native counterpart of apps/web's
// src/lib/legend/data-cache-snapshot.ts — persists the group/identity fields
// DataCacheProvider needs so `group.id` resolves on a cold, offline start.
// Backed by expo-sqlite's synchronous kv-store (via the shared
// nativeStoreEnvironment.keyValue) instead of localStorage.
import { DATA_SNAPSHOT_KEY, type ApartmentPreliminaryScore, type Group, type GroupMember, type GroupModuleRow, type UserSettings } from '@homeup/core';
import { nativeStoreEnvironment } from './environment';

const SNAPSHOT_KEY = DATA_SNAPSHOT_KEY;

interface DataCacheSnapshot {
  group: Group | null;
  userSettings: UserSettings | null;
  currentUserId: string | null;
  // Optional: snapshots written before they were kept lack them.
  memberProfiles?: Record<string, { email: string; name: string | null; avatar: string | null }>;
  groupMembers?: GroupMember[];
  preliminaryScores?: ApartmentPreliminaryScore[];
  isGroupOwner?: boolean;
  // Modules (.docs/modules.md). Optional: snapshots written before modules
  // existed lack them, which reads as "unknown" (every module on).
  groupModules?: GroupModuleRow[] | null;
  availableModules?: string[] | null;
  // The server's schema (core server-features.ts). Absent = not known yet;
  // null = the server predates schema versions.
  serverSchema?: string | null;
}

export function writeDataCacheSnapshot(data: DataCacheSnapshot): void {
  try {
    nativeStoreEnvironment.keyValue.setItem(SNAPSHOT_KEY, JSON.stringify(data));
  } catch {
    // Storage full or unavailable — degrade gracefully.
  }
}

export function readDataCacheSnapshot(): DataCacheSnapshot | null {
  try {
    const raw = nativeStoreEnvironment.keyValue.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as DataCacheSnapshot) : null;
  } catch {
    return null;
  }
}
