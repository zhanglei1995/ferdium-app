import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { dujiaoshouAuthSession } from '../../../features/dujiaoshou/authSession';
import type { DujiaoshouAuthTokenResult } from '../../../features/dujiaoshou/authTypes';
import { dujiaoshouSyncSettings } from '../../../features/dujiaoshou/syncSettings';
import type {
  DujiaoshouSyncPreferences,
  DujiaoshouSyncStatus,
} from '../../../features/dujiaoshou/syncTypes';

const messages = defineMessages({
  headline: {
    id: 'settings.dujiaoshou.headline',
    defaultMessage: 'Dujiaoshou SCRM',
  },
  connection: {
    id: 'settings.dujiaoshou.connection',
    defaultMessage: 'Connection',
  },
  sync: {
    id: 'settings.dujiaoshou.sync',
    defaultMessage: 'Sync',
  },
  syncMessageBody: {
    id: 'settings.dujiaoshou.syncMessageBody',
    defaultMessage: 'Sync message body',
  },
  enabled: {
    id: 'settings.dujiaoshou.enabled',
    defaultMessage: 'Enabled',
  },
  disabled: {
    id: 'settings.dujiaoshou.disabled',
    defaultMessage: 'Disabled',
  },
  lastAttempt: {
    id: 'settings.dujiaoshou.lastAttempt',
    defaultMessage: 'Last attempt',
  },
  lastSuccess: {
    id: 'settings.dujiaoshou.lastSuccess',
    defaultMessage: 'Last success',
  },
  lastError: {
    id: 'settings.dujiaoshou.lastError',
    defaultMessage: 'Last error',
  },
  syncedConversations: {
    id: 'settings.dujiaoshou.syncedConversations',
    defaultMessage: 'Synced conversations',
  },
  syncedMessages: {
    id: 'settings.dujiaoshou.syncedMessages',
    defaultMessage: 'Synced messages',
  },
  syncedMessageBodies: {
    id: 'settings.dujiaoshou.syncedMessageBodies',
    defaultMessage: 'Synced message bodies',
  },
  lastDuplicateSkip: {
    id: 'settings.dujiaoshou.lastDuplicateSkip',
    defaultMessage: 'Last duplicate skip',
  },
  duplicateConversations: {
    id: 'settings.dujiaoshou.duplicateConversations',
    defaultMessage: 'Duplicate conversations',
  },
  duplicateMessages: {
    id: 'settings.dujiaoshou.duplicateMessages',
    defaultMessage: 'Duplicate messages',
  },
  duplicateMessageBodies: {
    id: 'settings.dujiaoshou.duplicateMessageBodies',
    defaultMessage: 'Duplicate message bodies',
  },
  status: {
    id: 'settings.dujiaoshou.status',
    defaultMessage: 'Status',
  },
  signedOut: {
    id: 'settings.dujiaoshou.signedOut',
    defaultMessage: 'Not connected',
  },
  connected: {
    id: 'settings.dujiaoshou.connected',
    defaultMessage: 'Connected',
  },
  missingProfile: {
    id: 'settings.dujiaoshou.missingProfile',
    defaultMessage: 'Signed in, tenant required',
  },
  error: {
    id: 'settings.dujiaoshou.error',
    defaultMessage: 'Connection error',
  },
  apiBaseUrl: {
    id: 'settings.dujiaoshou.apiBaseUrl',
    defaultMessage: 'API base URL',
  },
  email: {
    id: 'settings.dujiaoshou.email',
    defaultMessage: 'Email',
  },
  password: {
    id: 'settings.dujiaoshou.password',
    defaultMessage: 'Password',
  },
  tenantName: {
    id: 'settings.dujiaoshou.tenantName',
    defaultMessage: 'Tenant name',
  },
  displayName: {
    id: 'settings.dujiaoshou.displayName',
    defaultMessage: 'Display name',
  },
  userId: {
    id: 'settings.dujiaoshou.userId',
    defaultMessage: 'User ID',
  },
  tenantId: {
    id: 'settings.dujiaoshou.tenantId',
    defaultMessage: 'Tenant ID',
  },
  role: {
    id: 'settings.dujiaoshou.role',
    defaultMessage: 'Role',
  },
  expiresAt: {
    id: 'settings.dujiaoshou.expiresAt',
    defaultMessage: 'Token expires',
  },
  authSource: {
    id: 'settings.dujiaoshou.authSource',
    defaultMessage: 'Auth source',
  },
  forceRefreshToken: {
    id: 'settings.dujiaoshou.forceRefreshToken',
    defaultMessage: 'Force refresh token',
  },
  tokenRefreshed: {
    id: 'settings.dujiaoshou.tokenRefreshed',
    defaultMessage: 'Token refreshed and saved locally.',
  },
  tokenRefreshFailed: {
    id: 'settings.dujiaoshou.tokenRefreshFailed',
    defaultMessage: 'Unable to refresh the saved token.',
  },
  signIn: {
    id: 'settings.dujiaoshou.signIn',
    defaultMessage: 'Sign in',
  },
  refresh: {
    id: 'settings.dujiaoshou.refresh',
    defaultMessage: 'Refresh status',
  },
  createTenant: {
    id: 'settings.dujiaoshou.createTenant',
    defaultMessage: 'Create tenant',
  },
  signOut: {
    id: 'settings.dujiaoshou.signOut',
    defaultMessage: 'Sign out',
  },
  checking: {
    id: 'settings.dujiaoshou.checking',
    defaultMessage: 'Checking connection...',
  },
  signInFailed: {
    id: 'settings.dujiaoshou.signInFailed',
    defaultMessage: 'Sign in failed. Check the email, password, and API URL.',
  },
  statusFailed: {
    id: 'settings.dujiaoshou.statusFailed',
    defaultMessage: 'Unable to read Dujiaoshou account status.',
  },
  tenantRequired: {
    id: 'settings.dujiaoshou.tenantRequired',
    defaultMessage: 'Tenant name is required.',
  },
  tenantFailed: {
    id: 'settings.dujiaoshou.tenantFailed',
    defaultMessage: 'Unable to create tenant.',
  },
  savedLocally: {
    id: 'settings.dujiaoshou.savedLocally',
    defaultMessage: 'Session saved locally.',
  },
  syncPreferencesSaved: {
    id: 'settings.dujiaoshou.syncPreferencesSaved',
    defaultMessage: 'Sync preference saved.',
  },
});

type ConnectionState =
  | 'checking'
  | 'signed_out'
  | 'connected'
  | 'missing_profile'
  | 'error';

type Operation =
  | 'login'
  | 'refresh'
  | 'token_refresh'
  | 'onboarding'
  | 'logout'
  | 'sync_preferences'
  | null;

type ApiFailure = {
  ok: false;
  error: {
    code: string;
    message: string;
  };
};

type ApiSuccess<T> = {
  ok: true;
  data: T;
};

type ApiResult<T> = ApiSuccess<T> | ApiFailure;

type UserProfile = {
  tenantId: string;
  role: string;
  displayName: string | null;
};

type MeResult = {
  userId: string;
  profile: UserProfile | null;
};

type OnboardingResult = {
  profile: UserProfile;
};

type ConnectionDetails = {
  state: ConnectionState;
  token: DujiaoshouAuthTokenResult | null;
  userId: string | null;
  profile: UserProfile | null;
};

const defaultConnectionDetails: ConnectionDetails = {
  state: 'checking',
  token: null,
  userId: null,
  profile: null,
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

function resolveDefaultApiBaseUrl(): string {
  return (
    process.env.DUJIAOSHOU_API_BASE_URL?.replace(/\/$/, '') ??
    'http://127.0.0.1:8787'
  );
}

function formatTimestamp(value: number | null): string {
  if (!value) {
    return '-';
  }

  return new Date(value * 1000).toLocaleString();
}

function formatIsoTimestamp(value: string | null): string {
  if (!value) {
    return '-';
  }

  return new Date(value).toLocaleString();
}

async function readJsonResult<T>(
  response: Response,
): Promise<ApiResult<T> | null> {
  try {
    return (await response.json()) as ApiResult<T>;
  } catch {
    return null;
  }
}

async function getMe(
  apiBaseUrl: string,
  token: string,
): Promise<ApiResult<MeResult> | null> {
  const response = await fetch(`${apiBaseUrl}/v1/me`, {
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
    },
  });
  return readJsonResult<MeResult>(response);
}

async function createTenant(
  apiBaseUrl: string,
  token: string,
  tenantName: string,
  displayName: string,
): Promise<ApiResult<OnboardingResult> | null> {
  const response = await fetch(`${apiBaseUrl}/v1/onboarding/tenant`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      tenantName,
      displayName: displayName.trim() || undefined,
    }),
  });
  return readJsonResult<OnboardingResult>(response);
}

const DujiaoshouConnectionDashboard = () => {
  const intl = useIntl();
  const [apiBaseUrl, setApiBaseUrl] = useState(resolveDefaultApiBaseUrl);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tenantName, setTenantName] = useState('Dujiaoshou Dev');
  const [displayName, setDisplayName] = useState('');
  const [details, setDetails] = useState<ConnectionDetails>(
    defaultConnectionDetails,
  );
  const [syncPreferences, setSyncPreferences] =
    useState<DujiaoshouSyncPreferences>(defaultSyncPreferences);
  const [syncStatus, setSyncStatus] =
    useState<DujiaoshouSyncStatus>(defaultSyncStatus);
  const [operation, setOperation] = useState<Operation>('refresh');
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBusy = operation !== null;
  const normalizedApiBaseUrl = useMemo(
    () => apiBaseUrl.trim().replace(/\/$/, ''),
    [apiBaseUrl],
  );

  const loadStatus = useCallback(async () => {
    setOperation('refresh');
    setErrorMessage(null);
    setMessage(null);

    const token =
      await dujiaoshouAuthSession.resolveAccessToken(normalizedApiBaseUrl);
    if (!token) {
      setDetails({
        ...defaultConnectionDetails,
        state: 'signed_out',
      });
      setOperation(null);
      return;
    }

    try {
      const result = await getMe(normalizedApiBaseUrl, token.accessToken);
      if (!result?.ok) {
        setDetails({
          ...defaultConnectionDetails,
          state: 'error',
          token,
        });
        setErrorMessage(
          result?.error.message ?? intl.formatMessage(messages.statusFailed),
        );
        return;
      }

      setDetails({
        state: result.data.profile ? 'connected' : 'missing_profile',
        token,
        userId: result.data.userId,
        profile: result.data.profile,
      });
    } catch {
      setDetails({
        ...defaultConnectionDetails,
        state: 'error',
        token,
      });
      setErrorMessage(intl.formatMessage(messages.statusFailed));
    } finally {
      setOperation(null);
    }
  }, [intl, normalizedApiBaseUrl]);

  const loadSyncState = useCallback(async () => {
    const [preferences, status] = await Promise.all([
      dujiaoshouSyncSettings.getPreferences(),
      dujiaoshouSyncSettings.getStatus(),
    ]);
    setSyncPreferences(preferences);
    setSyncStatus(status);
  }, []);

  useEffect(() => {
    loadStatus().catch(() => {});
    loadSyncState().catch(() => {});
  }, [loadStatus, loadSyncState]);

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOperation('login');
    setErrorMessage(null);
    setMessage(null);

    const token = await dujiaoshouAuthSession.loginWithPassword(
      normalizedApiBaseUrl,
      email.trim(),
      password,
    );
    if (!token) {
      setOperation(null);
      setErrorMessage(intl.formatMessage(messages.signInFailed));
      return;
    }

    setPassword('');
    await loadStatus();
    setMessage(intl.formatMessage(messages.savedLocally));
  };

  const handleCreateTenant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTenantName = tenantName.trim();
    if (!trimmedTenantName) {
      setErrorMessage(intl.formatMessage(messages.tenantRequired));
      return;
    }

    setOperation('onboarding');
    setErrorMessage(null);
    setMessage(null);

    const token =
      await dujiaoshouAuthSession.resolveAccessToken(normalizedApiBaseUrl);
    if (!token) {
      setOperation(null);
      setDetails({
        ...defaultConnectionDetails,
        state: 'signed_out',
      });
      return;
    }

    try {
      const result = await createTenant(
        normalizedApiBaseUrl,
        token.accessToken,
        trimmedTenantName,
        displayName,
      );
      if (!result?.ok) {
        setErrorMessage(
          result?.error.message ?? intl.formatMessage(messages.tenantFailed),
        );
        return;
      }

      await loadStatus();
    } catch {
      setErrorMessage(intl.formatMessage(messages.tenantFailed));
    } finally {
      setOperation(null);
    }
  };

  const handleSignOut = async () => {
    setOperation('logout');
    await dujiaoshouAuthSession.clearStoredSession();
    setDetails({
      ...defaultConnectionDetails,
      state: 'signed_out',
    });
    setMessage(null);
    setErrorMessage(null);
    setOperation(null);
  };

  const handleForceRefreshToken = async () => {
    setOperation('token_refresh');
    setErrorMessage(null);
    setMessage(null);

    const token =
      await dujiaoshouAuthSession.forceRefreshStoredSession(
        normalizedApiBaseUrl,
      );
    if (!token) {
      setOperation(null);
      setErrorMessage(intl.formatMessage(messages.tokenRefreshFailed));
      return;
    }

    setDetails(current => ({
      ...current,
      token,
      userId: current.userId ?? token.userId ?? null,
    }));
    await loadStatus();
    setMessage(intl.formatMessage(messages.tokenRefreshed));
  };

  const handleSyncMessageBodyChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    setOperation('sync_preferences');
    setMessage(null);
    setErrorMessage(null);
    const preferences = await dujiaoshouSyncSettings.setPreferences({
      syncMessageBodyEnabled: event.target.checked,
    });
    setSyncPreferences(preferences);
    await loadSyncState();
    setMessage(intl.formatMessage(messages.syncPreferencesSaved));
    setOperation(null);
  };

  const handleApiBaseUrlChange = (event: ChangeEvent<HTMLInputElement>) => {
    setApiBaseUrl(event.target.value);
  };

  const handleEmailChange = (event: ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);
  };

  const handlePasswordChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPassword(event.target.value);
  };

  const handleTenantNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    setTenantName(event.target.value);
  };

  const handleDisplayNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    setDisplayName(event.target.value);
  };

  const statusLabel = {
    checking: intl.formatMessage(messages.checking),
    signed_out: intl.formatMessage(messages.signedOut),
    connected: intl.formatMessage(messages.connected),
    missing_profile: intl.formatMessage(messages.missingProfile),
    error: intl.formatMessage(messages.error),
  }[details.state];

  return (
    <div className="settings__main">
      <div className="settings__header">
        <span className="settings__header-item">
          {intl.formatMessage(messages.headline)}
        </span>
      </div>
      <div className="settings__body">
        <div className="dujiaoshou-connection account franz-form">
          <div className="account__box">
            <h2>{intl.formatMessage(messages.connection)}</h2>
            <div className="dujiaoshou-connection__grid">
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.status)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {statusLabel}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.email)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {details.token?.email ?? '-'}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.userId)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {details.userId ?? details.token?.userId ?? '-'}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.tenantId)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {details.profile?.tenantId ?? '-'}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.role)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {details.profile?.role ?? '-'}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.authSource)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {details.token?.source ?? '-'}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.expiresAt)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {formatTimestamp(details.token?.expiresAt ?? null)}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.apiBaseUrl)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {normalizedApiBaseUrl}
                </span>
              </div>
            </div>
            <div className="dujiaoshou-connection__actions">
              <button
                type="button"
                className="franz-form__button franz-form__button--secondary"
                disabled={isBusy}
                onClick={loadStatus}
              >
                {intl.formatMessage(messages.refresh)}
              </button>
              <button
                type="button"
                className="franz-form__button franz-form__button--secondary"
                disabled={isBusy || details.state === 'signed_out'}
                onClick={handleForceRefreshToken}
              >
                {intl.formatMessage(messages.forceRefreshToken)}
              </button>
              <button
                type="button"
                className="franz-form__button franz-form__button--danger"
                disabled={isBusy || details.state === 'signed_out'}
                onClick={handleSignOut}
              >
                {intl.formatMessage(messages.signOut)}
              </button>
            </div>
          </div>

          <div className="account__box">
            <h2>{intl.formatMessage(messages.sync)}</h2>
            <label
              className="dujiaoshou-connection__toggle"
              htmlFor="dujiaoshou-sync-message-body"
            >
              <input
                id="dujiaoshou-sync-message-body"
                type="checkbox"
                checked={syncPreferences.syncMessageBodyEnabled}
                disabled={isBusy}
                onChange={handleSyncMessageBodyChange}
              />
              <span>{intl.formatMessage(messages.syncMessageBody)}</span>
            </label>
            <div className="dujiaoshou-connection__grid">
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.syncMessageBody)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncPreferences.syncMessageBodyEnabled
                    ? intl.formatMessage(messages.enabled)
                    : intl.formatMessage(messages.disabled)}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.lastAttempt)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {formatIsoTimestamp(syncStatus.lastAttemptAt)}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.lastSuccess)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {formatIsoTimestamp(syncStatus.lastSuccessAt)}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.lastError)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncStatus.lastErrorMessage ?? '-'}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.syncedConversations)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncStatus.lastSyncedConversationCount}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.syncedMessages)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncStatus.lastSyncedMessageCount}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.syncedMessageBodies)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncStatus.lastSyncedMessageBodyCount}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.lastDuplicateSkip)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {formatIsoTimestamp(syncStatus.lastDuplicateSkipAt)}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.duplicateConversations)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncStatus.lastDuplicateConversationCount}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.duplicateMessages)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncStatus.lastDuplicateMessageCount}
                </span>
              </div>
              <div className="dujiaoshou-connection__item">
                <span className="dujiaoshou-connection__label">
                  {intl.formatMessage(messages.duplicateMessageBodies)}
                </span>
                <span className="dujiaoshou-connection__value">
                  {syncStatus.lastDuplicateMessageBodyCount}
                </span>
              </div>
            </div>
            <div className="dujiaoshou-connection__actions">
              <button
                type="button"
                className="franz-form__button franz-form__button--secondary"
                disabled={isBusy}
                onClick={loadSyncState}
              >
                {intl.formatMessage(messages.refresh)}
              </button>
            </div>
          </div>

          <form className="account__box" onSubmit={handleLogin}>
            <h2>{intl.formatMessage(messages.signIn)}</h2>
            <label className="franz-form__field" htmlFor="dujiaoshou-api-url">
              <span className="franz-form__label">
                {intl.formatMessage(messages.apiBaseUrl)}
              </span>
              <span className="franz-form__input-wrapper">
                <input
                  id="dujiaoshou-api-url"
                  className="franz-form__input"
                  value={apiBaseUrl}
                  onChange={handleApiBaseUrlChange}
                />
              </span>
            </label>
            <label className="franz-form__field" htmlFor="dujiaoshou-email">
              <span className="franz-form__label">
                {intl.formatMessage(messages.email)}
              </span>
              <span className="franz-form__input-wrapper">
                <input
                  id="dujiaoshou-email"
                  className="franz-form__input"
                  type="email"
                  value={email}
                  onChange={handleEmailChange}
                  autoComplete="username"
                />
              </span>
            </label>
            <label className="franz-form__field" htmlFor="dujiaoshou-password">
              <span className="franz-form__label">
                {intl.formatMessage(messages.password)}
              </span>
              <span className="franz-form__input-wrapper">
                <input
                  id="dujiaoshou-password"
                  className="franz-form__input"
                  type="password"
                  value={password}
                  onChange={handlePasswordChange}
                  autoComplete="current-password"
                />
              </span>
            </label>
            <div className="dujiaoshou-connection__actions">
              <button
                type="submit"
                className="franz-form__button"
                disabled={isBusy || !email.trim() || !password}
              >
                {intl.formatMessage(messages.signIn)}
              </button>
            </div>
          </form>

          {details.state === 'missing_profile' && (
            <form className="account__box" onSubmit={handleCreateTenant}>
              <h2>{intl.formatMessage(messages.createTenant)}</h2>
              <label
                className="franz-form__field"
                htmlFor="dujiaoshou-tenant-name"
              >
                <span className="franz-form__label">
                  {intl.formatMessage(messages.tenantName)}
                </span>
                <span className="franz-form__input-wrapper">
                  <input
                    id="dujiaoshou-tenant-name"
                    className="franz-form__input"
                    value={tenantName}
                    onChange={handleTenantNameChange}
                  />
                </span>
              </label>
              <label
                className="franz-form__field"
                htmlFor="dujiaoshou-display-name"
              >
                <span className="franz-form__label">
                  {intl.formatMessage(messages.displayName)}
                </span>
                <span className="franz-form__input-wrapper">
                  <input
                    id="dujiaoshou-display-name"
                    className="franz-form__input"
                    value={displayName}
                    onChange={handleDisplayNameChange}
                  />
                </span>
              </label>
              <div className="dujiaoshou-connection__actions">
                <button
                  type="submit"
                  className="franz-form__button"
                  disabled={isBusy || !tenantName.trim()}
                >
                  {intl.formatMessage(messages.createTenant)}
                </button>
              </div>
            </form>
          )}

          {(message || errorMessage) && (
            <p
              className={
                errorMessage
                  ? 'settings__message dujiaoshou-connection__message--error'
                  : 'settings__message'
              }
            >
              {errorMessage ?? message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default DujiaoshouConnectionDashboard;
