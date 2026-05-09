import { ipcRenderer } from 'electron';
import type {
  DujiaoshouSyncPreferences,
  DujiaoshouSyncStatus,
} from './syncTypes';

const defaultPreferences: DujiaoshouSyncPreferences = {
  syncMessageBodyEnabled: false,
  updatedAt: new Date(0).toISOString(),
};

const defaultStatus: DujiaoshouSyncStatus = {
  lastAttemptAt: null,
  lastSuccessAt: null,
  lastErrorAt: null,
  lastErrorMessage: null,
  lastDuplicateSkipAt: null,
  lastSyncedConversationCount: 0,
  lastSyncedMessageCount: 0,
  lastSyncedMessageBodyCount: 0,
  lastDuplicateConversationCount: 0,
  lastDuplicateMessageCount: 0,
  lastDuplicateMessageBodyCount: 0,
  syncMessageBodyEnabled: false,
  updatedAt: new Date(0).toISOString(),
};

class DujiaoshouSyncSettings {
  async getPreferences(): Promise<DujiaoshouSyncPreferences> {
    try {
      const preferences = (await ipcRenderer.invoke(
        'dujiaoshou-sync-get-preferences',
      )) as DujiaoshouSyncPreferences | null;
      return this.normalizePreferences(preferences);
    } catch {
      return defaultPreferences;
    }
  }

  async setPreferences(
    preferences: Partial<DujiaoshouSyncPreferences>,
  ): Promise<DujiaoshouSyncPreferences> {
    const normalized = this.normalizePreferences({
      ...defaultPreferences,
      ...preferences,
      updatedAt: new Date().toISOString(),
    });
    await ipcRenderer.invoke('dujiaoshou-sync-set-preferences', normalized);
    return normalized;
  }

  async getStatus(): Promise<DujiaoshouSyncStatus> {
    try {
      const status = (await ipcRenderer.invoke(
        'dujiaoshou-sync-get-status',
      )) as DujiaoshouSyncStatus | null;
      return this.normalizeStatus(status);
    } catch {
      return defaultStatus;
    }
  }

  async recordSuccess(
    data: Pick<
      DujiaoshouSyncStatus,
      | 'lastSyncedConversationCount'
      | 'lastSyncedMessageCount'
      | 'lastSyncedMessageBodyCount'
      | 'syncMessageBodyEnabled'
    >,
  ): Promise<DujiaoshouSyncStatus> {
    const now = new Date().toISOString();
    const current = await this.getStatus();
    return this.setStatus({
      ...current,
      ...data,
      lastAttemptAt: now,
      lastSuccessAt: now,
      lastErrorAt: null,
      lastErrorMessage: null,
      lastDuplicateSkipAt: null,
      lastDuplicateConversationCount: 0,
      lastDuplicateMessageCount: 0,
      lastDuplicateMessageBodyCount: 0,
      updatedAt: now,
    });
  }

  async recordFailure(
    errorMessage: string,
    syncMessageBodyEnabled: boolean,
  ): Promise<DujiaoshouSyncStatus> {
    const now = new Date().toISOString();
    const current = await this.getStatus();
    return this.setStatus({
      ...current,
      lastAttemptAt: now,
      lastErrorAt: now,
      lastErrorMessage: errorMessage,
      syncMessageBodyEnabled,
      updatedAt: now,
    });
  }

  async recordDuplicateSkip(
    data: Pick<
      DujiaoshouSyncStatus,
      | 'lastDuplicateConversationCount'
      | 'lastDuplicateMessageCount'
      | 'lastDuplicateMessageBodyCount'
      | 'syncMessageBodyEnabled'
    >,
  ): Promise<DujiaoshouSyncStatus> {
    const now = new Date().toISOString();
    const current = await this.getStatus();
    return this.setStatus({
      ...current,
      ...data,
      lastAttemptAt: now,
      lastDuplicateSkipAt: now,
      lastErrorAt: null,
      lastErrorMessage: null,
      updatedAt: now,
    });
  }

  private async setStatus(
    status: DujiaoshouSyncStatus,
  ): Promise<DujiaoshouSyncStatus> {
    const normalized = this.normalizeStatus(status);
    await ipcRenderer.invoke('dujiaoshou-sync-set-status', normalized);
    return normalized;
  }

  private normalizePreferences(
    preferences: Partial<DujiaoshouSyncPreferences> | null,
  ): DujiaoshouSyncPreferences {
    return {
      syncMessageBodyEnabled: Boolean(preferences?.syncMessageBodyEnabled),
      updatedAt:
        typeof preferences?.updatedAt === 'string'
          ? preferences.updatedAt
          : defaultPreferences.updatedAt,
    };
  }

  private normalizeStatus(
    status: Partial<DujiaoshouSyncStatus> | null,
  ): DujiaoshouSyncStatus {
    return {
      lastAttemptAt:
        typeof status?.lastAttemptAt === 'string' ? status.lastAttemptAt : null,
      lastSuccessAt:
        typeof status?.lastSuccessAt === 'string' ? status.lastSuccessAt : null,
      lastErrorAt:
        typeof status?.lastErrorAt === 'string' ? status.lastErrorAt : null,
      lastErrorMessage:
        typeof status?.lastErrorMessage === 'string'
          ? status.lastErrorMessage
          : null,
      lastDuplicateSkipAt:
        typeof status?.lastDuplicateSkipAt === 'string'
          ? status.lastDuplicateSkipAt
          : null,
      lastSyncedConversationCount: this.normalizeCount(
        status?.lastSyncedConversationCount,
      ),
      lastSyncedMessageCount: this.normalizeCount(
        status?.lastSyncedMessageCount,
      ),
      lastSyncedMessageBodyCount: this.normalizeCount(
        status?.lastSyncedMessageBodyCount,
      ),
      lastDuplicateConversationCount: this.normalizeCount(
        status?.lastDuplicateConversationCount,
      ),
      lastDuplicateMessageCount: this.normalizeCount(
        status?.lastDuplicateMessageCount,
      ),
      lastDuplicateMessageBodyCount: this.normalizeCount(
        status?.lastDuplicateMessageBodyCount,
      ),
      syncMessageBodyEnabled: Boolean(status?.syncMessageBodyEnabled),
      updatedAt:
        typeof status?.updatedAt === 'string'
          ? status.updatedAt
          : defaultStatus.updatedAt,
    };
  }

  private normalizeCount(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, value)
      : 0;
  }
}

export const dujiaoshouSyncSettings = new DujiaoshouSyncSettings();
