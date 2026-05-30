import type { IProviderMcp } from '@/shared/interfaces.js';
import type {
  McpScope,
  ProviderMcpServer,
  UpsertProviderMcpServerInput,
} from '@/shared/types.js';
import { AppError } from '@/shared/utils.js';

/**
 * Ollama is a plain HTTP model server with no MCP configuration surface, so this
 * provider is an intentional no-op that keeps the IProviderMcp contract satisfied.
 */
export class OllamaMcpProvider implements IProviderMcp {
  async listServers(): Promise<Record<McpScope, ProviderMcpServer[]>> {
    return { user: [], local: [], project: [] };
  }

  async listServersForScope(): Promise<ProviderMcpServer[]> {
    return [];
  }

  async upsertServer(): Promise<ProviderMcpServer> {
    throw new AppError('Ollama does not support MCP servers.', {
      code: 'MCP_NOT_SUPPORTED',
      statusCode: 400,
    });
  }

  async removeServer(
    input: { name: string; scope?: McpScope; workspacePath?: string },
  ): Promise<{ removed: boolean; provider: 'ollama'; name: string; scope: McpScope }> {
    return { removed: false, provider: 'ollama', name: input.name, scope: input.scope ?? 'user' };
  }
}
