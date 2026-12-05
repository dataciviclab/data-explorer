import type { Locale } from './data';
import type { RouteId } from './data';

export type AssistantRole = 'user' | 'assistant';

export interface AssistantMessage {
  role: AssistantRole;
  content: string;
}

export interface AssistantRouteContext {
  routeId: RouteId;
  pathname: string;
  locale: Locale;
  activeSlug?: string;
}

export type AssistantCategoryId = 'platform' | 'data' | 'method' | 'participate';

export type AssistantIntentId =
  | 'what-is-dataciviclab'
  | 'who-is-team'
  | 'available-projects'
  | 'find-datasets'
  | 'how-explorer-works'
  | 'propose-civic-question'
  | 'how-data-processed'
  | 'how-visualizations-work'
  | 'what-in-lab-ops'
  | 'how-to-contribute'
  | 'professional-collaboration'
  | 'official-channels';

export interface AssistantSuggestion {
  id: string;
  label: string;
  prompt: string;
  category?: AssistantCategoryId;
}

export interface AssistantPresetIntent {
  id: AssistantIntentId;
  category: AssistantCategoryId;
  question: Record<Locale, string>;
  /** Parole chiave e radici normalizzate (IT/EN) per il riconoscimento locale. */
  keywords: readonly string[];
  /** Sinonimi ed espressioni complete (IT/EN) ad alta priorità. */
  synonyms: readonly string[];
  /** Suggerimenti di approfondimento proposti dopo la risposta. */
  followUpIds: readonly AssistantIntentId[];
}

export interface AssistantCatalogContext {
  locale: Locale;
  platformDate: string;
  currentRoute: AssistantRouteContext;
}

export interface AssistantGenerateOptions {
  /** Segnale opzionale per futuri provider asincroni sostituibili. */
  signal?: AbortSignal;
  /** Callback opzionale per futuri provider in streaming. */
  onChunk?: (delta: string, accumulatedText: string) => void;
}

export interface AssistantGenerateResponse {
  text: string;
  /** Eventuali suggerimenti cliccabili per proseguire l'esplorazione. */
  followUpSuggestions?: AssistantSuggestion[];
  /** Identificativo dell'intento riconosciuto (se presente). */
  matchedIntentId?: string;
  /** Origine della risposta (`local` per il motore deterministico, `provider` per futuri adapter AI). */
  source?: 'local' | 'provider';
}

export type AssistantErrorCode = 'UNAVAILABLE' | 'INVALID_REQUEST' | 'ABORTED';

export class AssistantProviderError extends Error {
  readonly code: AssistantErrorCode;

  constructor(code: AssistantErrorCode, message: string) {
    super(message);
    this.name = 'AssistantProviderError';
    this.code = code;
  }
}

/**
 * Contratto unico e sostituibile per l'assistente.
 * Oggi implementato dal provider locale deterministico (`local-deterministic`);
 * predisposto per integrare in futuro eventuali provider AI opzionali senza modificare la UI.
 */
export interface DataAssistantProvider {
  readonly id: string;
  generate(
    messages: AssistantMessage[],
    context: AssistantCatalogContext,
    options?: AssistantGenerateOptions,
  ): Promise<AssistantGenerateResponse>;
}
