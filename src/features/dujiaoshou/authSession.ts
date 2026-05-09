import { ipcRenderer } from 'electron';
import type {
  DujiaoshouAuthSession,
  DujiaoshouAuthTokenResult,
} from './authTypes';

const REFRESH_SKEW_SECONDS = 90;

type AuthSessionResponse = {
  ok: boolean;
  data?: {
    session?: Omit<DujiaoshouAuthSession, 'updatedAt'>;
  };
};

type AuthSessionRequestResult =
  | {
      ok: true;
      session: DujiaoshouAuthSession;
    }
  | {
      ok: false;
      status?: number;
    };

class DujiaoshouAuthSessionManager {
  private refreshPromise: Promise<DujiaoshouAuthTokenResult | null> | null =
    null;

  async resolveAccessToken(
    apiBaseUrl: string,
  ): Promise<DujiaoshouAuthTokenResult | null> {
    const envAccessToken = process.env.DUJIAOSHOU_ACCESS_TOKEN?.trim();
    if (envAccessToken) {
      return {
        accessToken: envAccessToken,
        source: 'access_token_env',
        expiresAt: null,
      };
    }

    const storedSession = await this.getStoredSession();
    if (storedSession && !this.shouldRefresh(storedSession)) {
      return this.toTokenResult(storedSession, 'stored');
    }

    if (storedSession?.refreshToken) {
      const refreshed = await this.refreshWithSingleFlight(
        apiBaseUrl,
        storedSession.refreshToken,
      );
      if (refreshed) {
        return refreshed;
      }
    }

    const email = process.env.DUJIAOSHOU_AUTH_EMAIL?.trim();
    const password = process.env.DUJIAOSHOU_AUTH_PASSWORD;
    if (email && password) {
      return this.loginWithPassword(
        apiBaseUrl,
        email,
        password,
        'password_env',
      );
    }

    return null;
  }

  async getStoredSession(): Promise<DujiaoshouAuthSession | null> {
    try {
      const session = (await ipcRenderer.invoke(
        'dujiaoshou-auth-get-session',
      )) as DujiaoshouAuthSession | null;
      return this.isValidSession(session) ? session : null;
    } catch {
      return null;
    }
  }

  async clearStoredSession(): Promise<void> {
    await ipcRenderer.invoke('dujiaoshou-auth-clear-session');
  }

  async forceRefreshStoredSession(
    apiBaseUrl: string,
  ): Promise<DujiaoshouAuthTokenResult | null> {
    const storedSession = await this.getStoredSession();
    if (!storedSession?.refreshToken) {
      return null;
    }

    return this.refreshWithSingleFlight(apiBaseUrl, storedSession.refreshToken);
  }

  async loginWithPassword(
    apiBaseUrl: string,
    email: string,
    password: string,
    source: DujiaoshouAuthTokenResult['source'] = 'password',
  ): Promise<DujiaoshouAuthTokenResult | null> {
    const result = await this.requestAuthSession(
      apiBaseUrl,
      '/v1/auth/password',
      {
        email,
        password,
      },
    );
    if (!result.ok) {
      return null;
    }

    await this.saveStoredSession(result.session);
    return this.toTokenResult(result.session, source);
  }

  private async refreshWithSingleFlight(
    apiBaseUrl: string,
    refreshToken: string,
  ): Promise<DujiaoshouAuthTokenResult | null> {
    if (!this.refreshPromise) {
      this.refreshPromise = this.refreshSession(apiBaseUrl, refreshToken);
    }

    try {
      return await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  private async refreshSession(
    apiBaseUrl: string,
    refreshToken: string,
  ): Promise<DujiaoshouAuthTokenResult | null> {
    const result = await this.requestAuthSession(
      apiBaseUrl,
      '/v1/auth/refresh',
      {
        refreshToken,
      },
    );
    if (!result.ok) {
      if (result.status === 400 || result.status === 401) {
        await this.clearStoredSession();
      }
      return null;
    }

    await this.saveStoredSession(result.session);
    return this.toTokenResult(result.session, 'refreshed');
  }

  private async saveStoredSession(
    session: DujiaoshouAuthSession,
  ): Promise<void> {
    await ipcRenderer.invoke('dujiaoshou-auth-set-session', session);
  }

  private async requestAuthSession(
    apiBaseUrl: string,
    path: '/v1/auth/password' | '/v1/auth/refresh',
    body: Record<string, string>,
  ): Promise<AuthSessionRequestResult> {
    let response: Response;
    try {
      response = await fetch(`${apiBaseUrl}${path}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    } catch {
      return {
        ok: false,
      };
    }

    let result: AuthSessionResponse;
    try {
      result = (await response.json()) as AuthSessionResponse;
    } catch {
      return {
        ok: false,
        status: response.status,
      };
    }

    if (!response.ok || !result.ok || !result.data?.session) {
      return {
        ok: false,
        status: response.status,
      };
    }

    const session = {
      ...result.data.session,
      updatedAt: new Date().toISOString(),
    };
    if (!this.isValidSession(session)) {
      return {
        ok: false,
        status: response.status,
      };
    }

    return {
      ok: true,
      session,
    };
  }

  private shouldRefresh(session: DujiaoshouAuthSession): boolean {
    if (!session.expiresAt) {
      return false;
    }

    return (
      session.expiresAt - Math.floor(Date.now() / 1000) <= REFRESH_SKEW_SECONDS
    );
  }

  private isValidSession(
    session: DujiaoshouAuthSession | null,
  ): session is DujiaoshouAuthSession {
    return Boolean(
      session &&
        typeof session.accessToken === 'string' &&
        session.accessToken.length > 0 &&
        typeof session.refreshToken === 'string' &&
        session.refreshToken.length > 0 &&
        typeof session.tokenType === 'string' &&
        typeof session.updatedAt === 'string' &&
        typeof session.user?.id === 'string',
    );
  }

  private toTokenResult(
    session: DujiaoshouAuthSession,
    source: DujiaoshouAuthTokenResult['source'],
  ): DujiaoshouAuthTokenResult {
    return {
      accessToken: session.accessToken,
      source,
      expiresAt: session.expiresAt,
      userId: session.user.id,
      email: session.user.email,
    };
  }
}

export const dujiaoshouAuthSession = new DujiaoshouAuthSessionManager();
