import { resolveOllamaBaseUrl } from '@/modules/providers/list/ollama/ollama-models.provider.js';
import type { IProviderAuth } from '@/shared/interfaces.js';
import type { ProviderAuthStatus } from '@/shared/types.js';

const OLLAMA_PING_TIMEOUT_MS = 4_000;

/**
 * Ollama has no login flow — usability is simply "is the router reachable".
 *
 * getStatus pings the LAN router /api/tags. It never targets the QNAP CPU
 * fallback; the base URL resolver enforces that. A reachable router counts as
 * installed + authenticated so the provider tile shows as ready.
 */
export class OllamaProviderAuth implements IProviderAuth {
  async getStatus(): Promise<ProviderAuthStatus> {
    const base = resolveOllamaBaseUrl();
    try {
      const response = await fetch(`${base}/api/tags`, {
        signal: AbortSignal.timeout(OLLAMA_PING_TIMEOUT_MS),
      });
      const reachable = response.ok;
      return {
        installed: reachable,
        provider: 'ollama',
        authenticated: reachable,
        email: reachable ? base : null,
        method: reachable ? 'router' : null,
        error: reachable ? undefined : `Ollama router unreachable at ${base}`,
      };
    } catch (error) {
      return {
        installed: false,
        provider: 'ollama',
        authenticated: false,
        email: null,
        method: null,
        error: error instanceof Error ? error.message : `Ollama router unreachable at ${base}`,
      };
    }
  }
}
