import { ipcMain, safeStorage } from 'electron';
import {
  outputJsonSync,
  pathExistsSync,
  readJsonSync,
  removeSync,
} from 'fs-extra';
import { userDataPath } from '../../environment-remote';
import type { DujiaoshouAuthSession } from '../../features/dujiaoshou/authTypes';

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

function resolveAuthSessionPath(): string {
  return userDataPath('config', 'dujiaoshou-auth-session.json');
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
};
