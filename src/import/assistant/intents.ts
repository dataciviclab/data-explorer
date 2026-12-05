import type { Locale } from './data';
import type {
  AssistantCategoryId,
  AssistantIntentId,
  AssistantPresetIntent,
  AssistantSuggestion,
} from './types';

/**
 * Categorie organizzative delle domande preimpostate dell'Assistente DataCivicLab.
 * File centralizzato e facilmente aggiornabile per gestire domande, intenti, sinonimi e testi guida.
 */
export interface AssistantCategoryMeta {
  id: AssistantCategoryId;
  label: Record<Locale, string>;
}

export const ASSISTANT_CATEGORIES: readonly AssistantCategoryMeta[] = [
  {
    id: 'platform',
    label: { it: 'Piattaforma', en: 'Platform' },
  },
  {
    id: 'data',
    label: { it: 'Dati e progetti', en: 'Data & projects' },
  },
  {
    id: 'method',
    label: { it: 'Metodo e Lab Ops', en: 'Method & Lab Ops' },
  },
  {
    id: 'participate',
    label: { it: 'Partecipa', en: 'Participate' },
  },
];

/**
 * Le 12 domande preimpostate con parole chiave, sinonimi (IT/EN) e suggerimenti correlati.
 * Le parole chiave sono termini significativi (privi di parole generiche ambigue) per
 * evitare falsi positivi su domande fuori tema.
 */
export const ASSISTANT_PRESET_INTENTS: readonly AssistantPresetIntent[] = [
  {
    id: 'what-is-dataciviclab',
    category: 'platform',
    question: {
      it: "Cos'è DataCivicLab?",
      en: 'What is DataCivicLab?',
    },
    keywords: [
      'dataciviclab',
      'missione',
      'laboratorio',
      'piattaforma',
      'principi',
      'mission',
      'overview',
      'platform',
    ],
    synonyms: [
      'cos e dataciviclab',
      'cosa e dataciviclab',
      'che cos e dataciviclab',
      'what is dataciviclab',
      'cosa fa dataciviclab',
      'what does dataciviclab do',
      'chi siete',
      'about dataciviclab',
      'presentazione dataciviclab',
    ],
    followUpIds: ['who-is-team', 'available-projects', 'how-data-processed'],
  },
  {
    id: 'who-is-team',
    category: 'platform',
    question: {
      it: 'Chi fa parte del team?',
      en: 'Who is on the team?',
    },
    keywords: [
      'team',
      'membri',
      'maintainer',
      'maintainers',
      'core-contributor',
      'contributor',
      'reviewer',
      'reviewers',
      'governance',
      'ruoli',
      'members',
      'roles',
    ],
    synonyms: [
      'chi fa parte del team',
      'who is on the team',
      'chi siamo',
      'chi c e nel team',
      'membri del team',
      'team di dataciviclab',
      'chi gestisce dataciviclab',
      'persone del team',
    ],
    followUpIds: ['how-to-contribute', 'official-channels', 'what-is-dataciviclab'],
  },
  {
    id: 'official-channels',
    category: 'platform',
    question: {
      it: 'Dove trovo i canali ufficiali?',
      en: 'Where can I find the official channels?',
    },
    keywords: [
      'canali',
      'contatti',
      'discord',
      'linkedin',
      'discussions',
      'roadmap',
      'channels',
      'contacts',
    ],
    synonyms: [
      'dove trovo i canali ufficiali',
      'where can i find the official channels',
      'canali ufficiali',
      'official channels',
      'github discussions',
      'open board',
      'come contattarvi',
      'link discord',
      'link linkedin',
      'link github',
    ],
    followUpIds: ['propose-civic-question', 'how-to-contribute', 'professional-collaboration'],
  },
  {
    id: 'available-projects',
    category: 'data',
    question: {
      it: 'Quali progetti sono disponibili?',
      en: 'Which projects are available?',
    },
    keywords: [
      'progetti',
      'progetto',
      'analisi',
      'projects',
      'project',
    ],
    synonyms: [
      'quali progetti sono disponibili',
      'which projects are available',
      'schede progetto',
      'project sheets',
      'progetti in evidenza',
      'featured projects',
      'elenco progetti',
      'lista progetti',
      'catalogo progetti',
      'projects catalog',
    ],
    followUpIds: ['find-datasets', 'how-visualizations-work', 'how-explorer-works'],
  },
  {
    id: 'find-datasets',
    category: 'data',
    question: {
      it: 'Dove posso trovare i dataset?',
      en: 'Where can I find the datasets?',
    },
    keywords: [
      'dataset',
      'datasets',
      'catalogo',
      'catalog',
      'registry',
      'registro',
      'campione',
    ],
    synonyms: [
      'dove posso trovare i dataset',
      'where can i find the datasets',
      'dove sono i dataset',
      'catalogo dataset',
      'dataset catalog',
      'elenco dataset',
      'schede dataset',
      'trovare dataset',
      'find datasets',
    ],
    followUpIds: ['how-explorer-works', 'how-visualizations-work', 'available-projects'],
  },
  {
    id: 'how-explorer-works',
    category: 'data',
    question: {
      it: 'Come funziona Data Explorer?',
      en: 'How does Data Explorer work?',
    },
    keywords: [
      'explorer',
      'observable',
      'esplorazione',
    ],
    synonyms: [
      'come funziona data explorer',
      'how does data explorer work',
      'data explorer',
      'cos e data explorer',
      'what is data explorer',
      'come usare data explorer',
      'percorsi tematici',
    ],
    followUpIds: ['find-datasets', 'how-visualizations-work', 'what-in-lab-ops'],
  },
  {
    id: 'how-visualizations-work',
    category: 'data',
    question: {
      it: 'Come funzionano le visualizzazioni?',
      en: 'How do visualizations work?',
    },
    keywords: [
      'visualizzazioni',
      'visualizzazione',
      'mappa',
      'mappe',
      'coropleta',
      'grafici',
      'grafico',
      'geojson',
      'visualizations',
      'visualization',
      'maps',
      'charts',
      'choropleth',
    ],
    synonyms: [
      'come funzionano le visualizzazioni',
      'how do visualizations work',
      'mappe regionali',
      'mappa italia',
      'mappa coropleta',
      'indicatori regionali',
      'regional indicators',
      'tabella equivalente',
      'grafici e mappe',
    ],
    followUpIds: ['find-datasets', 'how-data-processed', 'available-projects'],
  },
  {
    id: 'how-data-processed',
    category: 'method',
    question: {
      it: 'Come vengono elaborati i dati?',
      en: 'How is data processed?',
    },
    keywords: [
      'elaborati',
      'elaborazione',
      'metodo',
      'metodologia',
      'pipeline',
      'pipelines',
      'scouting',
      'incubazione',
      'dataset.yml',
      'toolkit',
      'methodology',
      'processed',
      'workflow',
    ],
    synonyms: [
      'come vengono elaborati i dati',
      'how is data processed',
      'come funziona la pipeline',
      'standard operativo',
      'operating standard',
      'raw clean mart',
      'come trattate i dati',
      'ciclo di vita',
    ],
    followUpIds: ['what-in-lab-ops', 'how-visualizations-work', 'propose-civic-question'],
  },
  {
    id: 'what-in-lab-ops',
    category: 'method',
    question: {
      it: 'Cosa posso fare in Lab Ops?',
      en: 'What can I do in Lab Ops?',
    },
    keywords: [
      'lab-ops',
      'radar',
      'sql',
      'osservatorio',
      'osservatori',
      'observatory',
      'observatories',
      'source-observatory',
      'source-check',
      'workbench',
    ],
    synonyms: [
      'cosa posso fare in lab ops',
      'what can i do in lab ops',
      'lab ops',
      'cos e lab ops',
      'what is lab ops',
      'cantiere aperto',
      'radar fonti',
      'source radar',
      'console sql',
      'monitoraggio fonti',
    ],
    followUpIds: ['how-data-processed', 'find-datasets', 'how-to-contribute'],
  },
  {
    id: 'propose-civic-question',
    category: 'participate',
    question: {
      it: 'Come posso proporre una Domanda civica?',
      en: 'How can I propose a Civic Question?',
    },
    keywords: [
      'proporre',
      'proposta',
      'bozza',
      'segnalare',
      'propose',
      'proposal',
    ],
    synonyms: [
      'come posso proporre una domanda civica',
      'how can i propose a civic question',
      'domanda civica',
      'civic question',
      'aprire una domanda civica',
      'segnalare una fonte',
      'suggest a source',
      'bozza domanda civica',
      'draft civic question',
    ],
    followUpIds: ['official-channels', 'how-data-processed', 'how-to-contribute'],
  },
  {
    id: 'how-to-contribute',
    category: 'participate',
    question: {
      it: 'Come posso contribuire?',
      en: 'How can I contribute?',
    },
    keywords: [
      'contribuire',
      'contribuzione',
      'community',
      'partecipare',
      'volontari',
      'contribute',
      'contributing',
      'contributor',
      'core-team',
    ],
    synonyms: [
      'come posso contribuire',
      'how can i contribute',
      'come partecipare',
      'unirsi alla community',
      'diventare contributor',
      'good first issue',
      'pull request',
      'open source community',
    ],
    followUpIds: ['official-channels', 'who-is-team', 'propose-civic-question'],
  },
  {
    id: 'professional-collaboration',
    category: 'participate',
    question: {
      it: 'Come posso avviare una collaborazione professionale?',
      en: 'How can I start a professional collaboration?',
    },
    keywords: [
      'collaborazione',
      'collaborazioni',
      'collaborare',
      'professionale',
      'partnership',
      'consulenza',
      'formazione',
      'collaboration',
      'collaborations',
      'professional',
    ],
    synonyms: [
      'come posso avviare una collaborazione professionale',
      'how can i start a professional collaboration',
      'collaborare con dataciviclab',
      'collaborazioni professionali',
      'pubblica amministrazione',
      'public body',
      'lavorare con voi',
    ],
    followUpIds: ['official-channels', 'what-is-dataciviclab', 'available-projects'],
  },
];

export function getPresetIntentById(id: AssistantIntentId): AssistantPresetIntent | undefined {
  return ASSISTANT_PRESET_INTENTS.find((item) => item.id === id);
}

export function getPresetSuggestionsByCategory(
  locale: Locale,
  category?: AssistantCategoryId,
): AssistantSuggestion[] {
  const list = category
    ? ASSISTANT_PRESET_INTENTS.filter((item) => item.category === category)
    : ASSISTANT_PRESET_INTENTS;
  return list.map((item) => ({
    id: item.id,
    label: item.question[locale],
    prompt: item.question[locale],
    category: item.category,
  }));
}

export function getFollowUpSuggestions(
  intentIds: readonly AssistantIntentId[],
  locale: Locale,
): AssistantSuggestion[] {
  const result: AssistantSuggestion[] = [];
  for (const id of intentIds) {
    const found = getPresetIntentById(id);
    if (found) {
      result.push({
        id: found.id,
        label: found.question[locale],
        prompt: found.question[locale],
        category: found.category,
      });
    }
  }
  return result;
}

/**
 * Testi centralizzati dell'interfaccia e dei due fallback distinti dell'assistente locale.
 */
export const ASSISTANT_COPY = {
  it: {
    title: 'Assistente DataCivicLab',
    tooltip: 'Assistente DataCivicLab',
    platformNotice: 'Risposte immediate dai contenuti disponibili nella piattaforma (senza API esterne).',
    welcome: 'Scegli una domanda qui sotto oppure scrivi cosa stai cercando su progetti, dataset, indicatori, metodo o canali ufficiali.',
    placeholder: 'Scrivi una domanda o una parola chiave…',
    sendLabel: 'Invia domanda',
    closeLabel: 'Chiudi assistente (Esc)',
    resetLabel: 'Nuova conversazione',
    showPresetsLabel: 'Mostra domande frequenti',
    followUpHeading: 'Domande correlate',
    allCategories: 'Tutte',
    userLabel: 'Tu',
    assistantLabel: 'Assistente DataCivicLab',
    offTopicMessage: 'Posso aiutarti a esplorare i dati, i progetti e le attività di DataCivicLab.',
    notFoundMessage: 'Non risulta nei contenuti attualmente disponibili.',
  },
  en: {
    title: 'DataCivicLab Assistant',
    tooltip: 'DataCivicLab Assistant',
    platformNotice: 'Instant answers drawn strictly from platform content (no external APIs).',
    welcome: 'Pick a preset question below or type a topic to search projects, datasets, indicators, methodology, or official channels.',
    placeholder: 'Type a question or keyword…',
    sendLabel: 'Send question',
    closeLabel: 'Close assistant (Esc)',
    resetLabel: 'New conversation',
    showPresetsLabel: 'Show preset questions',
    followUpHeading: 'Related questions',
    allCategories: 'All',
    userLabel: 'You',
    assistantLabel: 'DataCivicLab Assistant',
    offTopicMessage: "I can help you explore DataCivicLab's data, projects, and activities.",
    notFoundMessage: 'Not found in the currently available content.',
  },
} as const;
