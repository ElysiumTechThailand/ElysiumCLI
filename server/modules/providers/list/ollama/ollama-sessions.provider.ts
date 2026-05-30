import sessionManager from '@/sessionManager.js';
import type { IProviderSessions } from '@/shared/interfaces.js';
import type { FetchHistoryOptions, FetchHistoryResult, NormalizedMessage } from '@/shared/types.js';
import {
  createNormalizedMessage,
  generateMessageId,
  normalizeProviderTimestamp,
  readObjectRecord,
  readOptionalString,
} from '@/shared/utils.js';

const PROVIDER = 'ollama' as const;

/**
 * Map one raw entry (either a live stream event or a stored sessionManager
 * record) into a normalized text message. Ollama is stateless on the router
 * side, so CloudCLI's in-memory sessionManager is the only history store.
 */
const normalizeEntry = (rawMessage: unknown, sessionId: string | null): NormalizedMessage | null => {
  const raw = readObjectRecord(rawMessage);
  if (!raw) {
    return null;
  }

  const message = readObjectRecord(raw.message);
  const role = readOptionalString(message?.role) ?? readOptionalString(raw.role);
  const content = readOptionalString(message?.content) ?? readOptionalString(raw.content);
  if (!role || !content || !content.trim()) {
    return null;
  }

  return createNormalizedMessage({
    id: readOptionalString(raw.id) ?? generateMessageId('ollama'),
    sessionId: readOptionalString(raw.sessionId) ?? sessionId ?? '',
    timestamp: normalizeProviderTimestamp(raw.timestamp),
    provider: PROVIDER,
    kind: 'text',
    role: role === 'user' ? 'user' : 'assistant',
    content,
  });
};

export class OllamaProviderSessions implements IProviderSessions {
  normalizeMessage(rawMessage: unknown, sessionId: string | null): NormalizedMessage[] {
    const normalized = normalizeEntry(rawMessage, sessionId);
    return normalized ? [normalized] : [];
  }

  async fetchHistory(
    sessionId: string,
    _options: FetchHistoryOptions = {},
  ): Promise<FetchHistoryResult> {
    let entries: unknown[] = [];
    try {
      entries = sessionManager.getSessionMessages(sessionId) ?? [];
    } catch {
      entries = [];
    }

    const messages = entries
      .map((entry) => normalizeEntry(entry, sessionId))
      .filter((message): message is NormalizedMessage => Boolean(message));

    return {
      messages,
      total: messages.length,
      hasMore: false,
      offset: 0,
      limit: null,
    };
  }
}
