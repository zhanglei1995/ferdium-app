export type DujiaoshouSyncPreferences = {
  syncMessageBodyEnabled: boolean;
  updatedAt: string;
};

export type DujiaoshouSyncStatus = {
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  lastDuplicateSkipAt: string | null;
  lastSyncedConversationCount: number;
  lastSyncedMessageCount: number;
  lastSyncedMessageBodyCount: number;
  lastDuplicateConversationCount: number;
  lastDuplicateMessageCount: number;
  lastDuplicateMessageBodyCount: number;
  syncMessageBodyEnabled: boolean;
  updatedAt: string;
};
