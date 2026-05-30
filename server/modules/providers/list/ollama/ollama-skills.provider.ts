import type { IProviderSkills } from '@/shared/interfaces.js';
import type { ProviderSkill } from '@/shared/types.js';

/**
 * Ollama has no provider-native skill directories, so it always returns an empty
 * skill list.
 */
export class OllamaSkillsProvider implements IProviderSkills {
  async listSkills(): Promise<ProviderSkill[]> {
    return [];
  }
}
