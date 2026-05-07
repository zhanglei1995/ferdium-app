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
};

class DujiaoshouPocBridge {
  private readonly attachedServiceKeys = new Set<string>();

  attachService(service: Service): void {
    const platform = this.resolvePlatform(service);
    if (!platform || !service.webview) {
      return;
    }

    const serviceKey = `${service.id}:${service.partition}`;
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

    const runProbe = async () => {
      try {
        const result = await this.probeService(service, platform);
        this.log('Probe service result', result);
      } catch (error) {
        this.log('Probe service failed', {
          serviceId: service.id,
          platform,
          error,
        });
      }
    };

    service.webview.addEventListener('did-stop-loading', () => {
      runProbe();
    });
    window.setTimeout(() => {
      runProbe();
    }, 1000);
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
    const [title, href, loginState] = await Promise.all([
      this.runInService<string>(service, 'document.title'),
      this.runInService<string>(service, 'location.href'),
      this.runInService<string>(
        service,
        `(() => {
          const bodyText = document.body?.innerText?.toLowerCase() ?? '';
          const hasChatSurface = Boolean(
            document.querySelector('[aria-label="Chat list"], [data-testid="chat-list"], [role="grid"], .chat-list')
          );
          if (hasChatSurface) return 'logged_in';
          if (
            bodyText.includes('log in') ||
            bodyText.includes('use whatsapp on your computer') ||
            bodyText.includes('link with phone number') ||
            Boolean(document.querySelector('canvas, [data-testid="qrcode"]'))
          ) return 'logged_out';
          return 'unknown';
        })()`,
      ),
    ]);

    return {
      serviceId: service.id,
      platform,
      partition: service.partition,
      title,
      href,
      loginState,
    };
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
}

export const dujiaoshouPocBridge = new DujiaoshouPocBridge();
