import { ipcMain, safeStorage } from 'electron';
import {
  outputJsonSync,
  pathExistsSync,
  readJsonSync,
  removeSync,
} from 'fs-extra';
import { userDataPath } from '../../environment-remote';
import type { DujiaoshouAuthSession } from '../../features/dujiaoshou/authTypes';
import type {
  DujiaoshouSyncPreferences,
  DujiaoshouSyncStatus,
} from '../../features/dujiaoshou/syncTypes';

type DujiaoshouPocLogPayload = {
  message: string;
  data?: unknown;
};

type StoredAuthSessionFile = {
  version: 1;
  encrypted: boolean;
  payload: string | DujiaoshouAuthSession;
  savedAt: string;
};

const defaultSyncPreferences: DujiaoshouSyncPreferences = {
  syncMessageBodyEnabled: false,
  updatedAt: new Date(0).toISOString(),
};

const defaultSyncStatus: DujiaoshouSyncStatus = {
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

function resolveAuthSessionPath(): string {
  return userDataPath('config', 'dujiaoshou-auth-session.json');
}

function resolveSyncPreferencesPath(): string {
  return userDataPath('config', 'dujiaoshou-sync-preferences.json');
}

function resolveSyncStatusPath(): string {
  return userDataPath('config', 'dujiaoshou-sync-status.json');
}

function isEncryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function normalizeAuthSession(payload: unknown): DujiaoshouAuthSession | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const session = payload as DujiaoshouAuthSession;
  if (
    typeof session.accessToken !== 'string' ||
    session.accessToken.length === 0 ||
    typeof session.refreshToken !== 'string' ||
    session.refreshToken.length === 0 ||
    typeof session.tokenType !== 'string' ||
    typeof session.updatedAt !== 'string' ||
    typeof session.user?.id !== 'string'
  ) {
    return null;
  }

  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: typeof session.expiresAt === 'number' ? session.expiresAt : null,
    expiresIn: typeof session.expiresIn === 'number' ? session.expiresIn : null,
    tokenType: session.tokenType,
    user: {
      id: session.user.id,
      email:
        typeof session.user.email === 'string' ? session.user.email : undefined,
    },
    updatedAt: session.updatedAt,
  };
}

function serializeAuthSession(
  session: DujiaoshouAuthSession,
): StoredAuthSessionFile {
  if (isEncryptionAvailable()) {
    return {
      version: 1,
      encrypted: true,
      payload: safeStorage
        .encryptString(JSON.stringify(session))
        .toString('base64'),
      savedAt: new Date().toISOString(),
    };
  }

  return {
    version: 1,
    encrypted: false,
    payload: session,
    savedAt: new Date().toISOString(),
  };
}

function readStoredAuthSession(): DujiaoshouAuthSession | null {
  const filePath = resolveAuthSessionPath();
  if (!pathExistsSync(filePath)) {
    return null;
  }

  try {
    const file = readJsonSync(filePath) as StoredAuthSessionFile;
    if (file.encrypted) {
      if (typeof file.payload !== 'string') {
        return null;
      }

      const decrypted = safeStorage
        .decryptString(Buffer.from(file.payload, 'base64'))
        .trim();
      return normalizeAuthSession(JSON.parse(decrypted));
    }

    return normalizeAuthSession(file.payload);
  } catch {
    return null;
  }
}

function writeStoredAuthSession(session: DujiaoshouAuthSession): void {
  outputJsonSync(resolveAuthSessionPath(), serializeAuthSession(session), {
    spaces: 2,
  });
}

function normalizeSyncPreferences(payload: unknown): DujiaoshouSyncPreferences {
  if (!payload || typeof payload !== 'object') {
    return defaultSyncPreferences;
  }

  const preferences = payload as Partial<DujiaoshouSyncPreferences>;
  return {
    syncMessageBodyEnabled: Boolean(preferences.syncMessageBodyEnabled),
    updatedAt:
      typeof preferences.updatedAt === 'string'
        ? preferences.updatedAt
        : defaultSyncPreferences.updatedAt,
  };
}

function normalizeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, value)
    : 0;
}

function normalizeSyncStatus(payload: unknown): DujiaoshouSyncStatus {
  if (!payload || typeof payload !== 'object') {
    return defaultSyncStatus;
  }

  const status = payload as Partial<DujiaoshouSyncStatus>;
  return {
    lastAttemptAt:
      typeof status.lastAttemptAt === 'string' ? status.lastAttemptAt : null,
    lastSuccessAt:
      typeof status.lastSuccessAt === 'string' ? status.lastSuccessAt : null,
    lastErrorAt:
      typeof status.lastErrorAt === 'string' ? status.lastErrorAt : null,
    lastErrorMessage:
      typeof status.lastErrorMessage === 'string'
        ? status.lastErrorMessage
        : null,
    lastDuplicateSkipAt:
      typeof status.lastDuplicateSkipAt === 'string'
        ? status.lastDuplicateSkipAt
        : null,
    lastSyncedConversationCount: normalizeCount(
      status.lastSyncedConversationCount,
    ),
    lastSyncedMessageCount: normalizeCount(status.lastSyncedMessageCount),
    lastSyncedMessageBodyCount: normalizeCount(
      status.lastSyncedMessageBodyCount,
    ),
    lastDuplicateConversationCount: normalizeCount(
      status.lastDuplicateConversationCount,
    ),
    lastDuplicateMessageCount: normalizeCount(status.lastDuplicateMessageCount),
    lastDuplicateMessageBodyCount: normalizeCount(
      status.lastDuplicateMessageBodyCount,
    ),
    syncMessageBodyEnabled: Boolean(status.syncMessageBodyEnabled),
    updatedAt:
      typeof status.updatedAt === 'string'
        ? status.updatedAt
        : defaultSyncStatus.updatedAt,
  };
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!pathExistsSync(filePath)) {
    return fallback;
  }

  try {
    return readJsonSync(filePath) as T;
  } catch {
    return fallback;
  }
}

function readSyncPreferences(): DujiaoshouSyncPreferences {
  return normalizeSyncPreferences(
    readJsonFile(resolveSyncPreferencesPath(), defaultSyncPreferences),
  );
}

function writeSyncPreferences(preferences: DujiaoshouSyncPreferences): void {
  outputJsonSync(resolveSyncPreferencesPath(), preferences, {
    spaces: 2,
  });
}

function readSyncStatus(): DujiaoshouSyncStatus {
  return normalizeSyncStatus(
    readJsonFile(resolveSyncStatusPath(), defaultSyncStatus),
  );
}

function writeSyncStatus(status: DujiaoshouSyncStatus): void {
  outputJsonSync(resolveSyncStatusPath(), status, {
    spaces: 2,
  });
}

export default () => {
  ipcMain.on(
    'dujiaoshou-poc-log',
    (_event, payload: DujiaoshouPocLogPayload) => {
      // Keep this visible in the terminal used to start Ferdium during POC work.
      // eslint-disable-next-line no-console
      console.info(
        `[DujiaoshouPoc] ${payload.message}`,
        payload.data === undefined ? '' : payload.data,
      );
    },
  );

  ipcMain.handle('dujiaoshou-auth-get-session', () => {
    return readStoredAuthSession();
  });

  ipcMain.handle('dujiaoshou-auth-set-session', (_event, payload) => {
    const session = normalizeAuthSession(payload);
    if (!session) {
      throw new Error('Invalid Dujiaoshou auth session payload');
    }

    writeStoredAuthSession(session);
    return {
      saved: true,
    };
  });

  ipcMain.handle('dujiaoshou-auth-clear-session', () => {
    removeSync(resolveAuthSessionPath());
    return {
      cleared: true,
    };
  });

  ipcMain.handle('dujiaoshou-sync-get-preferences', () => {
    return readSyncPreferences();
  });

  ipcMain.handle('dujiaoshou-sync-set-preferences', (_event, payload) => {
    const preferences = normalizeSyncPreferences(payload);
    writeSyncPreferences(preferences);
    return preferences;
  });

  ipcMain.handle('dujiaoshou-sync-get-status', () => {
    return readSyncStatus();
  });

  ipcMain.handle('dujiaoshou-sync-set-status', (_event, payload) => {
    const status = normalizeSyncStatus(payload);
    writeSyncStatus(status);
    return status;
  });
};
