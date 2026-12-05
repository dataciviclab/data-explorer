import { ASSISTANT_CONFIG } from './config';
import { localDeterministicProvider } from './providers/localDeterministicProvider';
import type {
  AssistantCatalogContext,
  AssistantGenerateOptions,
  AssistantGenerateResponse,
  AssistantMessage,
  DataAssistantProvider,
} from './types';

/**
 * Registro centralizzato dei provider sostituibili.
 * Di default utilizza il provider locale deterministico (zero API, compatibile con siti statici).
 * Consente in futuro di registrare provider AI opzionali senza modificare i componenti UI.
 */
const PROVIDERS: Record<string, DataAssistantProvider> = {
  'local-deterministic': localDeterministicProvider,
};

export function registerAssistantProvider(provider: DataAssistantProvider): void {
  PROVIDERS[provider.id] = provider;
}

export function getAssistantProvider(
  providerId: string = ASSISTANT_CONFIG.activeProviderId,
): DataAssistantProvider {
  return PROVIDERS[providerId] ?? localDeterministicProvider;
}

export async function generate(
  messages: AssistantMessage[],
  context: AssistantCatalogContext,
  options?: AssistantGenerateOptions,
  provider: DataAssistantProvider = getAssistantProvider(),
): Promise<AssistantGenerateResponse> {
  return provider.generate(messages, context, options);
}
