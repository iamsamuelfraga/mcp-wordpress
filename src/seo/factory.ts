import type { WPClient } from '../wp-client.js';
import type { AppConfig } from '../config.js';
import type { SEOProvider, SEOProviderName } from './provider.js';
import { BridgeProvider } from './bridge-provider.js';
import { YoastProvider } from './yoast-provider.js';
import { RankMathProvider } from './rankmath-provider.js';
import { NullProvider } from './null-provider.js';

interface WPRoot {
  namespaces?: string[];
}

export async function detectSEOProvider(client: WPClient): Promise<SEOProviderName> {
  let namespaces: string[] = [];
  try {
    const root = await client.request<WPRoot>('/');
    namespaces = root.namespaces ?? [];
  } catch (err) {
    if (client.logger) {
      client.logger.warn('SEO provider detection probe failed; falling back to null', {
        err: (err as Error).message,
      });
    }
    return 'null';
  }
  if (namespaces.includes('mcp/v1')) return 'bridge';
  if (namespaces.includes('yoast/v1')) return 'yoast';
  if (namespaces.includes('rankmath/v1')) return 'rankmath';
  return 'null';
}

export async function createSEOProvider(client: WPClient, config: AppConfig): Promise<SEOProvider> {
  let name: SEOProviderName;
  if (config.seoProvider === 'auto') {
    name = await detectSEOProvider(client);
  } else {
    name = config.seoProvider;
  }
  switch (name) {
    case 'bridge':
      return new BridgeProvider(client);
    case 'yoast':
      return new YoastProvider(client);
    case 'rankmath':
      return new RankMathProvider(client);
    case 'null':
    default:
      return new NullProvider(client);
  }
}
