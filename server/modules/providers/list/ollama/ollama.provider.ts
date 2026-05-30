import { OllamaProviderAuth } from '@/modules/providers/list/ollama/ollama-auth.provider.js';
import { OllamaMcpProvider } from '@/modules/providers/list/ollama/ollama-mcp.provider.js';
import { OllamaProviderModels } from '@/modules/providers/list/ollama/ollama-models.provider.js';
import { OllamaProviderSessions } from '@/modules/providers/list/ollama/ollama-sessions.provider.js';
import { OllamaSessionSynchronizer } from '@/modules/providers/list/ollama/ollama-session-synchronizer.provider.js';
import { OllamaSkillsProvider } from '@/modules/providers/list/ollama/ollama-skills.provider.js';
import { AbstractProvider } from '@/modules/providers/shared/base/abstract.provider.js';
import type {
  IProviderAuth,
  IProviderModels,
  IProviderSessionSynchronizer,
  IProviderSkills,
  IProviderSessions,
} from '@/shared/interfaces.js';

/**
 * Ollama provider (Elysium fork).
 *
 * Surfaces the LAN llm-router (NUC RTX 5080 primary) as a first-class provider.
 * Live turn execution runs through the legacy HTTP streaming engine
 * (server/ollama-engine.js); this declarative module backs the model picker,
 * the auth/status badge, and history reads.
 */
export class OllamaProvider extends AbstractProvider {
  readonly models: IProviderModels = new OllamaProviderModels();
  readonly mcp = new OllamaMcpProvider();
  readonly auth: IProviderAuth = new OllamaProviderAuth();
  readonly skills: IProviderSkills = new OllamaSkillsProvider();
  readonly sessions: IProviderSessions = new OllamaProviderSessions();
  readonly sessionSynchronizer: IProviderSessionSynchronizer = new OllamaSessionSynchronizer();

  constructor() {
    super('ollama');
  }
}
