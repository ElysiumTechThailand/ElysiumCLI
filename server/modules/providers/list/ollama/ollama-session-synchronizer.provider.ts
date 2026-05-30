import type { IProviderSessionSynchronizer } from '@/shared/interfaces.js';

/**
 * Ollama sessions live only in CloudCLI's in-memory sessionManager — there is no
 * on-disk provider artifact to index — so synchronization is a deliberate no-op.
 */
export class OllamaSessionSynchronizer implements IProviderSessionSynchronizer {
  async synchronize(_since?: Date): Promise<number> {
    return 0;
  }

  async synchronizeFile(_filePath: string): Promise<string | null> {
    return null;
  }
}
