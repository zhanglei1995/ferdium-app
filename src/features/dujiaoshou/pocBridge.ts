import { ipcRenderer } from 'electron';
import type Service from '../../models/Service';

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

class DujiaoshouPocBridge {
  private readonly attachedServiceKeys = new Set<string>();

  private readonly cleanupByServiceKey = new Map<string, () => void>();

  private readonly lastProbeSignatureByServiceKey = new Map<string, string>();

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
      } catch (error) {
        this.log('Probe service failed', {
          serviceId: service.id,
          platform,
          error,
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
          '.sidebar-left',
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

        if (hasChatSurface) {
          loginState = 'logged_in';
        } else if (hasLoginSurface) {
          loginState = 'logged_out';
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

  private log(message: string, data?: unknown): void {
    debug(message, data);
    ipcRenderer.send('dujiaoshou-poc-log', {
      message,
      data,
    });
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
