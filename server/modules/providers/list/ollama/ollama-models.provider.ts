import type { IProviderModels } from '@/shared/interfaces.js';
import type {
  ProviderChangeActiveModelInput,
  ProviderCurrentActiveModel,
  ProviderModelOption,
  ProviderModelsDefinition,
  ProviderSessionActiveModelChange,
} from '@/shared/types.js';
import {
  buildDefaultProviderCurrentActiveModel,
  readObjectRecord,
  readOptionalString,
  writeProviderSessionActiveModelChange,
} from '@/shared/utils.js';

const OLLAMA_DEFAULT_MODEL = 'qwen2.5-coder:14b';
const OLLAMA_TAGS_TIMEOUT_MS = 8_000;

/**
 * Resolve the Ollama base URL.
 *
 * HARD RULE (Elysium Tech policy): the default points at the LAN llm-router
 * which fronts the NUC RTX 5080 PRIMARY. It must NEVER target the QNAP CPU
 * fallback (127.0.0.1:11436). Only an explicit OLLAMA_BASE_URL override changes
 * the endpoint.
 */
export const resolveOllamaBaseUrl = (): string =>
  (process.env.OLLAMA_BASE_URL ?? process.env.OLLAMA_HOST ?? 'http://192.168.1.115:11435').replace(/\/+$/, '');

/**
 * Static catalog used when the live /api/tags probe fails (NUC asleep, network
 * blip). Mirrors the models loaded on the NUC; default first.
 */
export const OLLAMA_FALLBACK_MODELS: ProviderModelsDefinition = {
  OPTIONS: [
    { value: 'qwen2.5-coder:14b', label: 'Qwen 2.5 Coder 14B (code, default)', description: 'ollama - NUC RTX 5080' },
    { value: 'qwen2.5-coder:14b-instruct-q8_0', label: 'Qwen 2.5 Coder 14B Q8 (higher quality)', description: 'ollama - code' },
    { value: 'nemotron-cascade-2:latest', label: 'Nemotron Cascade 2 (31.6B MoE, reasoning)', description: 'ollama - reasoning' },
    { value: 'mistral-nemo:latest', label: 'Mistral Nemo 12B (general/Thai)', description: 'ollama - general' },
    { value: 'aya-expanse:8b', label: 'Aya Expanse 8B (multilingual Thai/EN)', description: 'ollama - multilingual' },
    { value: 'qwen3.5:latest', label: 'Qwen 3.5', description: 'ollama - general' },
    { value: 'gemma4:latest', label: 'Gemma 4', description: 'ollama - general' },
    { value: 'gemma3:4b', label: 'Gemma 3 4B (fast/small)', description: 'ollama - fast' },
    { value: 'qwen2.5vl:7b', label: 'Qwen 2.5 VL 7B (vision)', description: 'ollama - vision' },
    { value: 'llama3.2-vision:11b', label: 'Llama 3.2 Vision 11B (vision)', description: 'ollama - vision' },
  ],
  DEFAULT: OLLAMA_DEFAULT_MODEL,
};

/**
 * Optional comma-separated env override (OLLAMA_MODELS) for deployments that
 * pin a custom model set without a live router probe.
 */
const envModelsDefinition = (): ProviderModelsDefinition | null => {
  const raw = process.env.OLLAMA_MODELS?.trim();
  if (!raw) {
    return null;
  }

  const ids = raw.split(',').map((value) => value.trim()).filter(Boolean);
  if (ids.length === 0) {
    return null;
  }

  return buildDefinitionFromIds(ids);
};

const buildDefinitionFromIds = (ids: string[]): ProviderModelsDefinition => {
  const OPTIONS: ProviderModelOption[] = ids.map((value) => ({
    value,
    label: value,
    description: `ollama - ${value}`,
  }));
  const DEFAULT = ids.includes(OLLAMA_DEFAULT_MODEL) ? OLLAMA_DEFAULT_MODEL : (ids[0] ?? OLLAMA_DEFAULT_MODEL);
  return { OPTIONS, DEFAULT };
};

/**
 * Pull the live model list from the router /api/tags. Returns model names only.
 */
const fetchOllamaTags = async (): Promise<string[]> => {
  const response = await fetch(`${resolveOllamaBaseUrl()}/api/tags`, {
    signal: AbortSignal.timeout(OLLAMA_TAGS_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = readObjectRecord(await response.json());
  const models = Array.isArray(data?.models) ? data.models : [];
  return models
    .map((entry) => readOptionalString(readObjectRecord(entry)?.name))
    .filter((name): name is string => Boolean(name));
};

export class OllamaProviderModels implements IProviderModels {
  async getSupportedModels(): Promise<ProviderModelsDefinition> {
    try {
      const ids = await fetchOllamaTags();
      if (ids.length > 0) {
        return buildDefinitionFromIds(ids);
      }
    } catch {
      // Router unreachable (NUC asleep) — fall back to the static catalog.
    }

    return envModelsDefinition() ?? OLLAMA_FALLBACK_MODELS;
  }

  async getCurrentActiveModel(_sessionId?: string): Promise<ProviderCurrentActiveModel> {
    return buildDefaultProviderCurrentActiveModel(await this.getSupportedModels());
  }

  async changeActiveModel(
    input: ProviderChangeActiveModelInput,
  ): Promise<ProviderSessionActiveModelChange> {
    return writeProviderSessionActiveModelChange('ollama', input);
  }
}
