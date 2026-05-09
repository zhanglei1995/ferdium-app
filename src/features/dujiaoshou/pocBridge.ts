import { ipcRenderer } from 'electron';
import type Service from '../../models/Service';
import { dujiaoshouAuthSession } from './authSession';
import { dujiaoshouSyncSettings } from './syncSettings';

const debug = require('../../preload-safe-debug')('Ferdium:DujiaoshouPoc');

type SupportedPlatform = 'whatsapp' | 'telegram';

type ProbeResult = {
  serviceId: string;
  platform: SupportedPlatform;
  partition: string;
  title: string;
  href: string;
  loginState: string;
  signals: string[];
};

type ConversationListItem = {
  index: number;
  platformConversationId: string;
  title: string;
  lastMessagePreview: string | null;
  timeLabel: string | null;
  unreadCount: number;
  signals: string[];
};

type ConversationListSnapshot = {
  serviceId: string;
  platform: SupportedPlatform;
  partition: string;
  itemCount: number;
  conversations: ConversationListItem[];
};

type CurrentConversationMessageItem = {
  index: number;
  platformMessageId: string;
  direction: 'inbound' | 'outbound' | 'unknown';
  contentType: 'text' | 'image' | 'file' | 'unknown';
  normalizedContent: string | null;
  timeLabel: string | null;
  sentAt: string | null;
  signals: string[];
};

type CurrentConversationSnapshot = {
  serviceId: string;
  platform: 'telegram';
  partition: string;
  conversation: {
    platformConversationId: string;
    title: string;
  };
  messageCount: number;
  messages: CurrentConversationMessageItem[];
  signals: string[];
};

type RedactedConversationListSnapshot = Omit<
  ConversationListSnapshot,
  'conversations'
> & {
  conversations: (Omit<ConversationListItem, 'lastMessagePreview'> & {
    lastMessagePreview: string | null;
    lastMessagePreviewLength: number;
  })[];
};

type RedactedCurrentConversationSnapshot = Omit<
  CurrentConversationSnapshot,
  'messages'
> & {
  messages: (Omit<CurrentConversationMessageItem, 'normalizedContent'> & {
    normalizedContent: string | null;
    normalizedContentLength: number;
  })[];
};

type SyncConfig = {
  enabled: boolean;
  apiBaseUrl: string;
  accessToken: string | null;
  authSource: string | null;
  authExpiresAt: number | null;
  maxConversations: number;
  syncMessageBodyEnabled: boolean;
};

type AuthenticatedSyncConfig = SyncConfig & {
  accessToken: string;
};

type SyncSocialSnapshotPayload = {
  account: {
    platform: SupportedPlatform;
    platformAccountId: string;
    displayName?: string;
    status?: 'offline' | 'online' | 'login_required' | 'unknown';
  };
  contact?: {
    platformContactId?: string;
    displayName?: string;
  };
  conversation: {
    platformConversationId: string;
    title?: string;
    unreadCount?: number;
    lastMessageAt?: string;
  };
  messages: {
    platformMessageId?: string;
    direction: 'inbound' | 'outbound';
    contentType?: 'text' | 'image' | 'file' | 'unknown';
    normalizedContent?: string;
    sentAt?: string;
  }[];
};

type TelegramConversationSyncTarget = {
  conversation: ConversationListItem;
  messages: SyncSocialSnapshotPayload['messages'];
};

class DujiaoshouPocBridge {
  private readonly attachedServiceKeys = new Set<string>();

  private readonly cleanupByServiceKey = new Map<string, () => void>();

  private readonly lastProbeSignatureByServiceKey = new Map<string, string>();

  private readonly lastConversationSnapshotSignatureByServiceKey = new Map<
    string,
    string
  >();

  private readonly lastSyncedConversationSnapshotSignatureByServiceKey =
    new Map<string, string>();

  private readonly lastDuplicateSyncStatusSignatureByServiceKey = new Map<
    string,
    string
  >();

  private readonly lastCurrentConversationSnapshotSignatureByServiceKey =
    new Map<string, string>();

  private readonly lastSyncAuthSkipSignatureByServiceKey = new Map<
    string,
    string
  >();

  attachService(service: Service): void {
    const platform = this.resolvePlatform(service);
    if (!platform || !service.webview) {
      return;
    }

    const serviceKey = this.resolveServiceKey(service);
    if (this.attachedServiceKeys.has(serviceKey)) {
      return;
    }

    this.attachedServiceKeys.add(serviceKey);
    this.log('Attach service webview', {
      serviceId: service.id,
      platform,
      partition: service.partition,
      recipeId: service.recipe.id,
    });

    let isProbeRunning = false;
    const runProbe = async () => {
      if (isProbeRunning || !this.attachedServiceKeys.has(serviceKey)) {
        return;
      }

      isProbeRunning = true;
      try {
        const result = await this.probeService(service, platform);
        this.logProbeResult(serviceKey, result);
        if (platform === 'telegram' && result.loginState === 'logged_in') {
          const snapshot = await this.snapshotTelegramConversations(service);
          this.logConversationListSnapshot(serviceKey, snapshot);
          const currentConversation =
            await this.snapshotTelegramCurrentConversation(service);
          this.logCurrentConversationSnapshot(serviceKey, currentConversation);
          await this.syncTelegramConversationSnapshot(
            serviceKey,
            snapshot,
            currentConversation,
          );
        } else {
          this.lastConversationSnapshotSignatureByServiceKey.delete(serviceKey);
          this.lastSyncedConversationSnapshotSignatureByServiceKey.delete(
            serviceKey,
          );
          this.lastDuplicateSyncStatusSignatureByServiceKey.delete(serviceKey);
          this.lastCurrentConversationSnapshotSignatureByServiceKey.delete(
            serviceKey,
          );
          this.lastSyncAuthSkipSignatureByServiceKey.delete(serviceKey);
        }
      } catch (error) {
        this.log('Probe service failed', {
          serviceId: service.id,
          platform,
          error: this.serializeError(error),
        });
      } finally {
        isProbeRunning = false;
      }
    };

    const timeoutIds = [
      window.setTimeout(runProbe, 1000),
      window.setTimeout(runProbe, 4000),
      window.setTimeout(runProbe, 10_000),
    ];
    const intervalId = window.setInterval(runProbe, 30_000);

    this.cleanupByServiceKey.set(serviceKey, () => {
      timeoutIds.forEach(timeoutId => window.clearTimeout(timeoutId));
      window.clearInterval(intervalId);
    });
  }

  detachService(service: Service): void {
    const serviceKey = this.resolveServiceKey(service);
    this.cleanupByServiceKey.get(serviceKey)?.();
    this.cleanupByServiceKey.delete(serviceKey);
    this.attachedServiceKeys.delete(serviceKey);
    this.lastProbeSignatureByServiceKey.delete(serviceKey);
    this.lastConversationSnapshotSignatureByServiceKey.delete(serviceKey);
    this.lastSyncedConversationSnapshotSignatureByServiceKey.delete(serviceKey);
    this.lastDuplicateSyncStatusSignatureByServiceKey.delete(serviceKey);
    this.lastCurrentConversationSnapshotSignatureByServiceKey.delete(
      serviceKey,
    );
    this.lastSyncAuthSkipSignatureByServiceKey.delete(serviceKey);
  }

  async runInService<T>(service: Service, script: string): Promise<T> {
    if (!service.webview) {
      throw new Error(`Service webview is not available: ${service.id}`);
    }

    return service.webview.executeJavaScript(script) as Promise<T>;
  }

  private async probeService(
    service: Service,
    platform: SupportedPlatform,
  ): Promise<ProbeResult> {
    const probeState = await this.runInService<{
      title: string;
      href: string;
      loginState: string;
      signals: string[];
    }>(service, this.buildProbeScript(platform));

    return {
      serviceId: service.id,
      platform,
      partition: service.partition,
      ...probeState,
    };
  }

  private async snapshotTelegramConversations(
    service: Service,
  ): Promise<ConversationListSnapshot> {
    const conversations = await this.runInService<ConversationListItem[]>(
      service,
      this.buildTelegramConversationListScript(),
    );

    return {
      serviceId: service.id,
      platform: 'telegram',
      partition: service.partition,
      itemCount: conversations.length,
      conversations,
    };
  }

  private async snapshotTelegramCurrentConversation(
    service: Service,
  ): Promise<CurrentConversationSnapshot | null> {
    const snapshot = await this.runInService<Omit<
      CurrentConversationSnapshot,
      'serviceId' | 'platform' | 'partition'
    > | null>(service, this.buildTelegramCurrentConversationScript());

    return snapshot
      ? {
          serviceId: service.id,
          platform: 'telegram',
          partition: service.partition,
          ...snapshot,
        }
      : null;
  }

  private buildProbeScript(platform: SupportedPlatform): string {
    return `(() => {
      const platform = ${JSON.stringify(platform)};
      const bodyText = document.body?.innerText?.toLowerCase() ?? '';
      const signals = [];

      const isVisible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return Boolean(
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0'
        );
      };

      const queryMatches = (selectors) => {
        const matches = selectors.filter((selector) => {
          try {
            return Array.from(document.querySelectorAll(selector)).some(isVisible);
          } catch (_error) {
            return false;
          }
        });
        signals.push(...matches.map((selector) => \`selector:\${selector}\`));
        return matches.length > 0;
      };

      const textMatches = (phrases) => {
        const matches = phrases.filter((phrase) => bodyText.includes(phrase));
        signals.push(...matches.map((phrase) => \`text:\${phrase}\`));
        return matches.length > 0;
      };

      let loginState = 'unknown';

      if (platform === 'telegram') {
        const hasChatSurface = queryMatches([
          '.chatlist',
          '.chatlist-chat',
          '.chats-container',
          '.bubbles',
          '.input-message-container',
        ]);
        const hasLoginSurface = queryMatches([
          '#auth-pages',
          '.auth-pages',
          '.auth-form',
          '.input-field-phone',
          'input[type="tel"]',
          '.qr-container',
        ]) || textMatches([
          'log in to telegram',
          'log in by qr code',
          'phone number',
        ]);

        if (hasLoginSurface) {
          loginState = 'logged_out';
        } else if (hasChatSurface) {
          loginState = 'logged_in';
        }
      } else {
        const hasChatSurface = queryMatches([
          '#pane-side',
          '[aria-label="Chat list"]',
          '[data-testid="chat-list"]',
          '[role="grid"]',
          '.chat-list',
        ]);
        const hasLoginSurface = queryMatches([
          'canvas',
          '[data-testid="qrcode"]',
          '[data-ref]',
        ]) || textMatches([
          'use whatsapp on your computer',
          'link with phone number',
          'log in',
        ]);

        if (hasChatSurface) {
          loginState = 'logged_in';
        } else if (hasLoginSurface) {
          loginState = 'logged_out';
        }
      }

      return {
        title: document.title,
        href: location.href,
        loginState,
        signals,
      };
    })()`;
  }

  private buildTelegramConversationListScript(): string {
    return `(async () => {
      const maxItems = 20;

      const isVisible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return Boolean(
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0'
        );
      };

      const textOf = (root, selectors) => {
        for (const selector of selectors) {
          const element = root.querySelector(selector);
          if (element && isVisible(element)) {
            const text = element.innerText?.trim() ?? element.textContent?.trim();
            if (text) return text;
          }
        }
        return null;
      };

      const firstNumber = (text) => {
        const value = text?.replace(/[^0-9]/g, '');
        return value ? Number(value) : 0;
      };

      const visibleTextLines = (element) => {
        return (element.innerText ?? '')
          .split('\\n')
          .map((line) => line.trim())
          .filter(Boolean);
      };

      const hashText = async (value) => {
        const bytes = new TextEncoder().encode(value);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
      };

      const listRootSelectors = [
        '.chatlist',
        '.dialogs-list',
        '.sidebar-left',
      ];
      const listRoots = listRootSelectors
        .flatMap((selector) => Array.from(document.querySelectorAll(selector)))
        .filter(isVisible);
      const queryRoots = listRoots.length > 0 ? listRoots : [document];
      const itemSelectors = [
        '.chatlist-chat',
        '.chatlist .row',
        '.dialogs-list .row',
      ];
      const elements = Array.from(
        new Set(
          queryRoots
            .flatMap((root) =>
              itemSelectors.flatMap((selector) => Array.from(root.querySelectorAll(selector)))
            )
            .map((element) =>
              element.closest('.chatlist-chat, .chatlist .row, .dialogs-list .row') ?? element
            )
        )
      ).filter((element) => isVisible(element) && visibleTextLines(element).length > 0);

      const items = await Promise.all(
        elements.slice(0, maxItems).map(async (element, index) => {
          const lines = visibleTextLines(element);
          const title = textOf(element, [
            '.peer-title',
            '.user-title',
            '.row-title',
            '.dialog-title',
            '.title',
          ]) ?? lines[0] ?? 'Unknown Telegram chat';
          const timeLabel = textOf(element, [
            '.time',
            '.dialog-time',
            '.row-time',
            '.message-time',
          ]);
          const unreadText = textOf(element, [
            '.badge',
            '.unread',
            '.counter',
            '.dialog-badge',
          ]);
          const lastMessagePreview = textOf(element, [
            '.subtitle',
            '.dialog-subtitle',
            '.row-subtitle',
            '.message',
            '.last-message',
          ]) ?? lines.find((line) => line !== title && line !== timeLabel) ?? null;
          const rawConversationId =
            element.getAttribute('data-peer-id') ??
            element.getAttribute('data-dialog-id') ??
            element.getAttribute('data-id') ??
            element.getAttribute('href') ??
            element.id ??
            \`\${title}:\${index}\`;

          return {
            index,
            platformConversationId: await hashText(\`telegram-conversation:\${rawConversationId}\`),
            title,
            lastMessagePreview,
            timeLabel,
            unreadCount: firstNumber(unreadText),
            signals: itemSelectors.filter((selector) => element.matches(selector)),
          };
        })
      );

      return Array.from(
        items
          .reduce((uniqueItems, item) => {
            if (!uniqueItems.has(item.platformConversationId)) {
              uniqueItems.set(item.platformConversationId, item);
            }
            return uniqueItems;
          }, new Map())
          .values()
      ).map((item, index) => ({ ...item, index }));
    })()`;
  }

  private buildTelegramCurrentConversationScript(): string {
    return `(async () => {
      const maxMessages = 20;

      const isVisible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return Boolean(
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0'
        );
      };

      const textOf = (root, selectors) => {
        for (const selector of selectors) {
          const element = root.querySelector(selector);
          if (element && isVisible(element)) {
            const text = element.innerText?.trim() ?? element.textContent?.trim();
            if (text) return text;
          }
        }
        return null;
      };

      const visibleTextLines = (element) => {
        return (element.innerText ?? '')
          .split('\\n')
          .map((line) => line.trim())
          .filter(Boolean);
      };

      const privateIconPattern = /[\\uE000-\\uF8FF]/g;
      const isPrivateIconLine = (line) => {
        return line.replace(privateIconPattern, '').trim().length === 0;
      };
      const cleanLine = (line) => {
        return line.replace(privateIconPattern, '').trim();
      };
      const isTimeLine = (line) => {
        return /^\\d{1,2}:\\d{2}\\s*(AM|PM)?$/i.test(cleanLine(line));
      };
      const isDateSeparatorLine = (line) => {
        const cleaned = cleanLine(line);
        return /^(today|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan\\.?|feb\\.?|mar\\.?|apr\\.?|may|jun\\.?|jul\\.?|aug\\.?|sep\\.?|oct\\.?|nov\\.?|dec\\.?)\\s*\\d{0,2}$/i.test(cleaned) ||
          /^(january|february|march|april|may|june|july|august|september|october|november|december)\\s+\\d{1,2}$/i.test(cleaned);
      };
      const cleanTimeLabel = (value) => {
        return (value ?? '')
          .split('\\n')
          .map(cleanLine)
          .find((line) => /^\\d{1,2}:\\d{2}\\s*(AM|PM)?$/i.test(line)) ?? null;
      };
      const toValidIso = (value) => {
        const date = value instanceof Date ? value : new Date(value);
        return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
      };
      const parseUnixTimestamp = (value) => {
        const cleaned = String(value ?? '').trim();
        if (!/^\\d{10}(\\d{3})?$/.test(cleaned)) {
          return null;
        }

        const timestamp = Number(cleaned);
        return toValidIso(new Date(cleaned.length === 13 ? timestamp : timestamp * 1000));
      };
      const parseTextTimestamp = (value) => {
        const cleaned = cleanLine(String(value ?? ''));
        if (!cleaned) {
          return null;
        }

        return parseUnixTimestamp(cleaned) ?? toValidIso(cleaned);
      };
      const parseTimeParts = (value) => {
        const match = cleanLine(value ?? '').match(/^(\\d{1,2}):(\\d{2})\\s*(AM|PM)?$/i);
        if (!match) {
          return null;
        }

        let hours = Number(match[1]);
        const minutes = Number(match[2]);
        const meridiem = match[3]?.toUpperCase();
        if (meridiem === 'PM' && hours < 12) {
          hours += 12;
        } else if (meridiem === 'AM' && hours === 12) {
          hours = 0;
        }

        return { hours, minutes };
      };
      const parseDateContext = (value, now) => {
        const cleaned = cleanLine(value ?? '')
          .replace(/,/g, '')
          .toLowerCase();
        if (!cleaned) {
          return null;
        }

        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (cleaned === 'today') {
          return date;
        }

        if (cleaned === 'yesterday') {
          date.setDate(date.getDate() - 1);
          return date;
        }

        const weekdays = {
          sunday: 0,
          monday: 1,
          tuesday: 2,
          wednesday: 3,
          thursday: 4,
          friday: 5,
          saturday: 6,
        };
        const weekdayMatch = cleaned.match(/^(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/);
        if (weekdayMatch) {
          const targetDay = weekdays[weekdayMatch[1]];
          const distance = (date.getDay() - targetDay + 7) % 7 || 7;
          date.setDate(date.getDate() - distance);
          return date;
        }

        const months = {
          jan: 0,
          january: 0,
          feb: 1,
          february: 1,
          mar: 2,
          march: 2,
          apr: 3,
          april: 3,
          may: 4,
          jun: 5,
          june: 5,
          jul: 6,
          july: 6,
          aug: 7,
          august: 7,
          sep: 8,
          sept: 8,
          september: 8,
          oct: 9,
          october: 9,
          nov: 10,
          november: 10,
          dec: 11,
          december: 11,
        };
        const monthMatch = cleaned.match(/^(jan\\.?|january|feb\\.?|february|mar\\.?|march|apr\\.?|april|may|jun\\.?|june|jul\\.?|july|aug\\.?|august|sep\\.?|sept\\.?|september|oct\\.?|october|nov\\.?|november|dec\\.?|december)\\s+(\\d{1,2})(?:\\s+(\\d{4}))?$/);
        if (monthMatch) {
          const monthKey = monthMatch[1].replace('.', '');
          const day = Number(monthMatch[2]);
          const year = monthMatch[3] ? Number(monthMatch[3]) : now.getFullYear();
          const monthDate = new Date(year, months[monthKey], day);
          if (!monthMatch[3] && monthDate.getTime() - now.getTime() > 24 * 60 * 60 * 1000) {
            monthDate.setFullYear(monthDate.getFullYear() - 1);
          }
          return monthDate;
        }

        return null;
      };
      const readDateContext = (element) => {
        const messageTop = element.getBoundingClientRect().top;
        const dateSelectors = [
          '.date',
          '.bubble-date',
          '.bubbles-date',
          '.message-date',
          '.sticky-date',
          '[class*="date"]',
        ];
        const dateElements = Array.from(
          new Set(dateSelectors.flatMap((selector) => Array.from(chatRoot.querySelectorAll(selector))))
        )
          .filter(isVisible)
          .map((dateElement) => ({
            text: visibleTextLines(dateElement).join(' '),
            top: dateElement.getBoundingClientRect().top,
          }))
          .filter((candidate) => candidate.top <= messageTop && isDateSeparatorLine(candidate.text))
          .sort((a, b) => b.top - a.top);

        return dateElements[0]?.text ?? null;
      };
      const readSentAt = (element, timeLabel) => {
        const timeElement = element.querySelector(
          '.time-inner, .time, .message-time, .bubble-time, time, [datetime], [data-timestamp]'
        );
        const timestampCandidates = [
          element.getAttribute('data-timestamp'),
          element.getAttribute('data-date'),
          element.getAttribute('data-time'),
          element.getAttribute('datetime'),
          element.getAttribute('title'),
          element.getAttribute('aria-label'),
          timeElement?.getAttribute('data-timestamp'),
          timeElement?.getAttribute('data-date'),
          timeElement?.getAttribute('data-time'),
          timeElement?.getAttribute('datetime'),
          timeElement?.getAttribute('title'),
          timeElement?.getAttribute('aria-label'),
          timeElement?.textContent,
        ];
        for (const candidate of timestampCandidates) {
          const parsed = parseTextTimestamp(candidate);
          if (parsed) {
            return parsed;
          }
        }

        const timeParts = parseTimeParts(timeLabel);
        if (!timeParts) {
          return null;
        }

        const now = new Date();
        const dateContext = parseDateContext(readDateContext(element), now);
        const date = dateContext ?? new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const sentAt = new Date(
          date.getFullYear(),
          date.getMonth(),
          date.getDate(),
          timeParts.hours,
          timeParts.minutes,
          0,
          0
        );
        if (!dateContext && sentAt.getTime() - now.getTime() > 60 * 60 * 1000) {
          sentAt.setDate(sentAt.getDate() - 1);
        }

        return sentAt.toISOString();
      };

      const hashText = async (value) => {
        const bytes = new TextEncoder().encode(value);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
      };

      const chatRoot = document.querySelector('.bubbles') ??
        document.querySelector('.middle-column') ??
        document.querySelector('.chat') ??
        document.body;

      if (!chatRoot || !isVisible(chatRoot)) {
        return null;
      }

      const title = textOf(document, [
        '.chat-info .peer-title',
        '.topbar .peer-title',
        '.middle-column .peer-title',
        '.chat .peer-title',
        '.sidebar-header .peer-title',
        '.profile-name',
      ]) ?? 'Current Telegram chat';

      const conversationRawId =
        location.hash.replace(/^#/, '') ||
        textOf(document, [
          '.chat-info [data-peer-id]',
          '.topbar [data-peer-id]',
          '[data-peer-id].active',
        ]) ||
        title;

      const messageSelectors = [
        '.bubbles .bubble',
        '.bubbles [data-mid]',
        '.bubbles [data-message-id]',
      ];
      const rawElements = Array.from(
        new Set(messageSelectors.flatMap((selector) => Array.from(chatRoot.querySelectorAll(selector))))
      ).filter(isVisible);
      const messageElements = rawElements
        .filter((element) => {
          if (element.matches('.bubble')) return true;
          return !rawElements.some((other) => other !== element && other.contains(element) && other.matches('.bubble'));
        })
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .slice(-maxMessages);

      const messages = await Promise.all(
        messageElements.map(async (element, index) => {
          const lines = visibleTextLines(element);
          const rawClassName =
            typeof element.className === 'string' ? element.className : '';
          const direction = /(^|\\s)(is-out|out|outgoing|own)(\\s|$)/i.test(rawClassName) ||
            Boolean(element.closest('.is-out, .outgoing, .own'))
            ? 'outbound'
            : /(^|\\s)(is-in|in|incoming)(\\s|$)/i.test(rawClassName) ||
                Boolean(element.closest('.is-in, .incoming'))
              ? 'inbound'
              : 'unknown';
          const timeLabel = cleanTimeLabel(textOf(element, [
            '.time-inner',
            '.time',
            '.message-time',
            '.bubble-time',
          ]) ?? lines.find(isTimeLine) ?? null);
          const normalizedContent =
            lines
              .map(cleanLine)
              .filter(Boolean)
              .filter((line) => line !== timeLabel)
              .filter((line) => !isPrivateIconLine(line))
              .filter((line) => !/^edited$/i.test(line))
              .filter((line) => !isTimeLine(line))
              .join('\\n')
              .trim() || null;
          if (
            !normalizedContent ||
            (direction === 'unknown' && isDateSeparatorLine(normalizedContent))
          ) {
            return null;
          }
          const rawMessageId =
            element.getAttribute('data-mid') ??
            element.getAttribute('data-message-id') ??
            element.id ??
            \`\${conversationRawId}:\${index}:\${timeLabel ?? ''}:\${normalizedContent ?? ''}\`;
          const signals = messageSelectors.filter((selector) => element.matches(selector));

          return {
            index,
            platformMessageId: await hashText(\`telegram-message:\${rawMessageId}\`),
            direction,
            contentType: normalizedContent ? 'text' : 'unknown',
            normalizedContent,
            timeLabel,
            sentAt: readSentAt(element, timeLabel),
            signals,
          };
        })
      );
      const validMessages = messages.filter(Boolean);

      if (validMessages.length === 0) {
        return null;
      }

      return {
        conversation: {
          platformConversationId: await hashText(\`telegram-conversation:\${conversationRawId}\`),
          title,
        },
        messageCount: validMessages.length,
        messages: validMessages,
        signals: messageSelectors,
      };
    })()`;
  }

  private logProbeResult(serviceKey: string, result: ProbeResult): void {
    const signature = JSON.stringify({
      title: result.title,
      href: result.href,
      loginState: result.loginState,
      signals: result.signals,
    });
    if (this.lastProbeSignatureByServiceKey.get(serviceKey) === signature) {
      debug('Probe service unchanged', result);
      return;
    }

    this.lastProbeSignatureByServiceKey.set(serviceKey, signature);
    this.log('Probe service result', result);
  }

  private logConversationListSnapshot(
    serviceKey: string,
    snapshot: ConversationListSnapshot,
  ): void {
    const signature = JSON.stringify(snapshot.conversations);
    if (
      this.lastConversationSnapshotSignatureByServiceKey.get(serviceKey) ===
      signature
    ) {
      debug(
        'Telegram conversation snapshot unchanged',
        this.redactConversationListSnapshot(snapshot),
      );
      return;
    }

    this.lastConversationSnapshotSignatureByServiceKey.set(
      serviceKey,
      signature,
    );
    this.log(
      'Telegram conversation snapshot',
      this.redactConversationListSnapshot(snapshot),
    );
  }

  private logCurrentConversationSnapshot(
    serviceKey: string,
    snapshot: CurrentConversationSnapshot | null,
  ): void {
    const signature = snapshot
      ? JSON.stringify({
          conversation: snapshot.conversation,
          messages: snapshot.messages,
        })
      : 'null';
    if (
      this.lastCurrentConversationSnapshotSignatureByServiceKey.get(
        serviceKey,
      ) === signature
    ) {
      debug(
        'Telegram current conversation snapshot unchanged',
        this.redactCurrentConversationSnapshot(snapshot),
      );
      return;
    }

    this.lastCurrentConversationSnapshotSignatureByServiceKey.set(
      serviceKey,
      signature,
    );
    this.log(
      'Telegram current conversation snapshot',
      this.redactCurrentConversationSnapshot(snapshot),
    );
  }

  private async syncTelegramConversationSnapshot(
    serviceKey: string,
    snapshot: ConversationListSnapshot,
    currentConversation: CurrentConversationSnapshot | null,
  ): Promise<void> {
    const config = await this.resolveSyncConfig();
    if (!config.enabled) {
      return;
    }

    if (!config.accessToken) {
      this.logSyncSkippedWithoutAuth(serviceKey, snapshot, config);
      return;
    }

    this.lastSyncAuthSkipSignatureByServiceKey.delete(serviceKey);
    const authenticatedConfig: AuthenticatedSyncConfig = {
      ...config,
      accessToken: config.accessToken,
    };

    const syncTargets = this.buildTelegramConversationSyncTargets(
      snapshot,
      currentConversation,
      config.maxConversations,
      config.syncMessageBodyEnabled,
    );
    if (syncTargets.length === 0) {
      return;
    }

    const signature = JSON.stringify(syncTargets);
    const targetMessageCount = this.countSyncTargetMessages(syncTargets);
    const targetMessageBodyCount =
      this.countSyncTargetMessageBodies(syncTargets);
    if (
      this.lastSyncedConversationSnapshotSignatureByServiceKey.get(
        serviceKey,
      ) === signature
    ) {
      const duplicateStatusSignature = `${signature}:${config.syncMessageBodyEnabled}`;
      const duplicateStatusData = {
        serviceId: snapshot.serviceId,
        targetCount: syncTargets.length,
        messageCount: targetMessageCount,
        messageBodyCount: targetMessageBodyCount,
        syncMessageBodyEnabled: config.syncMessageBodyEnabled,
      };
      if (
        this.lastDuplicateSyncStatusSignatureByServiceKey.get(serviceKey) !==
        duplicateStatusSignature
      ) {
        await dujiaoshouSyncSettings.recordDuplicateSkip({
          lastDuplicateConversationCount: syncTargets.length,
          lastDuplicateMessageCount: targetMessageCount,
          lastDuplicateMessageBodyCount: targetMessageBodyCount,
          syncMessageBodyEnabled: config.syncMessageBodyEnabled,
        });
        this.lastDuplicateSyncStatusSignatureByServiceKey.set(
          serviceKey,
          duplicateStatusSignature,
        );
        this.log('Telegram conversation sync skipped as duplicate', {
          ...duplicateStatusData,
          authSource: config.authSource,
          authExpiresAt: config.authExpiresAt,
        });
        return;
      }

      debug('Telegram conversation sync unchanged', duplicateStatusData);
      return;
    }

    try {
      const accountId = await this.hashText(
        `telegram-account:${snapshot.partition}`,
      );
      const results = await Promise.all(
        syncTargets.map(target =>
          this.syncTelegramConversation(
            authenticatedConfig,
            accountId,
            target.conversation,
            target.messages,
          ),
        ),
      );
      const failedResults = results.filter(result => !result.ok);

      if (failedResults.length > 0) {
        await dujiaoshouSyncSettings.recordFailure(
          `${failedResults.length} conversation sync request(s) failed`,
          config.syncMessageBodyEnabled,
        );
        this.log('Telegram conversation sync failed', {
          serviceId: snapshot.serviceId,
          attemptedCount: syncTargets.length,
          failedCount: failedResults.length,
          errors: failedResults.map(result => result.error),
        });
        return;
      }

      await dujiaoshouSyncSettings.recordSuccess({
        lastSyncedConversationCount: results.length,
        lastSyncedMessageCount: targetMessageCount,
        lastSyncedMessageBodyCount: targetMessageBodyCount,
        syncMessageBodyEnabled: config.syncMessageBodyEnabled,
      });
      this.lastSyncedConversationSnapshotSignatureByServiceKey.set(
        serviceKey,
        signature,
      );
      this.lastDuplicateSyncStatusSignatureByServiceKey.delete(serviceKey);
      this.log('Telegram conversation sync succeeded', {
        serviceId: snapshot.serviceId,
        syncedCount: results.length,
        authSource: config.authSource,
        authExpiresAt: config.authExpiresAt,
        messageCount: targetMessageCount,
        messageBodyCount: targetMessageBodyCount,
        syncMessageBodyEnabled: config.syncMessageBodyEnabled,
      });
    } catch (error) {
      await dujiaoshouSyncSettings.recordFailure(
        this.serializeStatusError(error),
        config.syncMessageBodyEnabled,
      );
      this.log('Telegram conversation sync failed', {
        serviceId: snapshot.serviceId,
        error: this.serializeError(error),
      });
    }
  }

  private async syncTelegramConversation(
    config: AuthenticatedSyncConfig,
    accountId: string,
    conversation: ConversationListItem,
    messages: SyncSocialSnapshotPayload['messages'],
  ): Promise<{
    ok: boolean;
    error?: unknown;
  }> {
    const payload: SyncSocialSnapshotPayload = {
      account: {
        platform: 'telegram',
        platformAccountId: accountId,
        displayName: 'Telegram Web',
        status: 'online',
      },
      contact: {
        platformContactId: conversation.platformConversationId,
        displayName: conversation.title,
      },
      conversation: {
        platformConversationId: conversation.platformConversationId,
        title: conversation.title,
        unreadCount: conversation.unreadCount,
        lastMessageAt: this.getLastMessageAt(messages),
      },
      messages,
    };

    const response = await fetch(
      `${config.apiBaseUrl}/v1/sync/social-snapshot`,
      {
        method: 'POST',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${config.accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );
    const responseText = await response.text();
    let result: {
      ok: boolean;
      error?: unknown;
    };
    try {
      result = JSON.parse(responseText) as {
        ok: boolean;
        error?: unknown;
      };
    } catch {
      return {
        ok: false,
        error: {
          status: response.status,
          bodyPreview: responseText.slice(0, 200),
        },
      };
    }

    return result;
  }

  private buildTelegramConversationSyncTargets(
    snapshot: ConversationListSnapshot,
    currentConversation: CurrentConversationSnapshot | null,
    maxConversations: number,
    syncMessageBodyEnabled: boolean,
  ): TelegramConversationSyncTarget[] {
    const targets = snapshot.conversations
      .slice(0, maxConversations)
      .map(conversation => ({
        conversation,
        messages: [] as SyncSocialSnapshotPayload['messages'],
      }));

    if (!currentConversation) {
      return targets;
    }

    const messages = this.toSyncTelegramMessages(
      currentConversation.messages,
      syncMessageBodyEnabled,
    );
    if (messages.length === 0) {
      return targets;
    }

    const existingTarget = targets.find(
      target =>
        target.conversation.platformConversationId ===
        currentConversation.conversation.platformConversationId,
    );

    if (existingTarget) {
      existingTarget.messages = messages;
      return targets;
    }

    targets.push({
      conversation: {
        index: targets.length,
        platformConversationId:
          currentConversation.conversation.platformConversationId,
        title: currentConversation.conversation.title,
        lastMessagePreview: messages.at(-1)?.normalizedContent ?? null,
        timeLabel: currentConversation.messages.at(-1)?.timeLabel ?? null,
        unreadCount: 0,
        signals: currentConversation.signals,
      },
      messages,
    });

    return targets;
  }

  private toSyncTelegramMessages(
    messages: CurrentConversationMessageItem[],
    syncMessageBodyEnabled: boolean,
  ): SyncSocialSnapshotPayload['messages'] {
    return messages
      .filter(
        message =>
          message.direction === 'inbound' || message.direction === 'outbound',
      )
      .filter(message =>
        syncMessageBodyEnabled
          ? Boolean(message.normalizedContent)
          : Boolean(message.platformMessageId),
      )
      .map(message => {
        const payloadMessage: SyncSocialSnapshotPayload['messages'][number] = {
          platformMessageId: message.platformMessageId,
          direction: message.direction as 'inbound' | 'outbound',
          contentType: message.contentType,
        };

        if (syncMessageBodyEnabled && message.normalizedContent) {
          payloadMessage.normalizedContent = message.normalizedContent;
        }

        if (message.sentAt) {
          payloadMessage.sentAt = message.sentAt;
        }

        return payloadMessage;
      });
  }

  private log(message: string, data?: unknown): void {
    debug(message, data);
    ipcRenderer.send('dujiaoshou-poc-log', {
      message,
      data,
    });
  }

  private serializeError(error: unknown): {
    message: string;
    name?: string;
    stack?: string;
  } {
    if (error instanceof Error) {
      return {
        message: error.message,
        name: error.name,
        stack: error.stack,
      };
    }

    return {
      message: String(error),
    };
  }

  private serializeStatusError(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return String(error);
  }

  private async resolveSyncConfig(): Promise<SyncConfig> {
    const { env } = process;
    const apiBaseUrl =
      env.DUJIAOSHOU_API_BASE_URL?.replace(/\/$/, '') ??
      'http://127.0.0.1:8787';
    const authToken =
      await dujiaoshouAuthSession.resolveAccessToken(apiBaseUrl);
    const syncPreferences = await dujiaoshouSyncSettings.getPreferences();

    return {
      enabled:
        env.DUJIAOSHOU_SYNC_ENABLED === 'true' ||
        env.DUJIAOSHOU_TELEGRAM_SYNC_ENABLED === 'true',
      apiBaseUrl,
      accessToken: authToken?.accessToken ?? null,
      authSource: authToken?.source ?? null,
      authExpiresAt: authToken?.expiresAt ?? null,
      syncMessageBodyEnabled: syncPreferences.syncMessageBodyEnabled,
      maxConversations: Math.max(
        1,
        Number(env.DUJIAOSHOU_SYNC_MAX_CONVERSATIONS ?? '10') || 10,
      ),
    };
  }

  private logSyncSkippedWithoutAuth(
    serviceKey: string,
    snapshot: ConversationListSnapshot,
    config: SyncConfig,
  ): void {
    const signature = `${config.apiBaseUrl}:missing-auth`;
    if (
      this.lastSyncAuthSkipSignatureByServiceKey.get(serviceKey) === signature
    ) {
      debug('Telegram conversation sync skipped without auth session', {
        serviceId: snapshot.serviceId,
        apiBaseUrl: config.apiBaseUrl,
      });
      return;
    }

    this.lastSyncAuthSkipSignatureByServiceKey.set(serviceKey, signature);
    this.log('Telegram conversation sync skipped without auth session', {
      serviceId: snapshot.serviceId,
      apiBaseUrl: config.apiBaseUrl,
      syncMessageBodyEnabled: config.syncMessageBodyEnabled,
      hint: 'Connect Dujiaoshou from Settings, or keep using DUJIAOSHOU_ACCESS_TOKEN for temporary dev runs.',
    });
  }

  private countSyncTargetMessages(
    syncTargets: TelegramConversationSyncTarget[],
  ): number {
    return syncTargets.reduce((sum, target) => sum + target.messages.length, 0);
  }

  private countSyncTargetMessageBodies(
    syncTargets: TelegramConversationSyncTarget[],
  ): number {
    return syncTargets.reduce(
      (sum, target) =>
        sum +
        target.messages.filter(message => Boolean(message.normalizedContent))
          .length,
      0,
    );
  }

  private getLastMessageAt(
    messages: SyncSocialSnapshotPayload['messages'],
  ): string | undefined {
    let latest: string | undefined;
    for (const message of messages) {
      if (message.sentAt && (!latest || message.sentAt > latest)) {
        latest = message.sentAt;
      }
    }

    return latest;
  }

  private redactConversationListSnapshot(
    snapshot: ConversationListSnapshot,
  ): ConversationListSnapshot | RedactedConversationListSnapshot {
    if (this.shouldLogRawContent()) {
      return snapshot;
    }

    return {
      ...snapshot,
      conversations: snapshot.conversations.map(conversation => ({
        ...conversation,
        lastMessagePreview: conversation.lastMessagePreview
          ? '[redacted]'
          : null,
        lastMessagePreviewLength: conversation.lastMessagePreview?.length ?? 0,
      })),
    };
  }

  private redactCurrentConversationSnapshot(
    snapshot: CurrentConversationSnapshot | null,
  ): CurrentConversationSnapshot | RedactedCurrentConversationSnapshot | null {
    if (!snapshot || this.shouldLogRawContent()) {
      return snapshot;
    }

    return {
      ...snapshot,
      messages: snapshot.messages.map(message => ({
        ...message,
        normalizedContent: message.normalizedContent ? '[redacted]' : null,
        normalizedContentLength: message.normalizedContent?.length ?? 0,
      })),
    };
  }

  private shouldLogRawContent(): boolean {
    return process.env.DUJIAOSHOU_LOG_RAW_CONTENT === 'true';
  }

  private async hashText(value: string): Promise<string> {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)]
      .map(byte => byte.toString(16).padStart(2, '0'))
      .join('');
  }

  private resolvePlatform(service: Service): SupportedPlatform | null {
    const recipeId = service.recipe.id.toLowerCase();
    if (recipeId.includes('whatsapp')) return 'whatsapp';
    if (recipeId.includes('telegram')) return 'telegram';
    return null;
  }

  private resolveServiceKey(service: Service): string {
    return `${service.id}:${service.partition}`;
  }
}

export const dujiaoshouPocBridge = new DujiaoshouPocBridge();
