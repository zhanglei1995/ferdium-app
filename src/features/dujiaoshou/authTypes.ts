export type DujiaoshouAuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number | null;
  expiresIn: number | null;
  tokenType: string;
  user: {
    id: string;
    email?: string;
  };
  updatedAt: string;
};

export type DujiaoshouAuthSessionSource =
  | 'stored'
  | 'refreshed'
  | 'password'
  | 'password_env'
  | 'access_token_env';

export type DujiaoshouAuthTokenResult = {
  accessToken: string;
  source: DujiaoshouAuthSessionSource;
  expiresAt: number | null;
  userId?: string;
  email?: string;
};
