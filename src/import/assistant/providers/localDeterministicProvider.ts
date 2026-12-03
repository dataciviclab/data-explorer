import { AUTOMATION_PROCESSES, COLLABORATION_AREAS, DATASET_LIFECYCLE_LABELS, FUNNEL_PUBLIC_STEPS, GOVERNANCE_ROLES, OPERATING_PRINCIPLES } from '../copy';
/**
 * Provider locale deterministico conforme a `DataAssistantProvider`.
 *
 * - Zero chiavi API, zero chiamate LLM, zero backend dedicato, zero costi per token.
 * - Risponde immediatamente leggendo dinamicamente dagli adapter esistenti:
 *   `catalogAdapter.ts`, `regionalIndicatorsAdapter.ts`, `config/links.ts`, `app/routes.ts`.
 * - Priorità: match esatti (domande preimpostate, nomi/slug di dataset e progetti, ID indicatori),
 *   regole di catalogo (limiti pro capite, conteggi, licenze, URL esterni), riconoscimento
 *   intenti con soglia minima di pertinenza e ricerca locale anti-falsi-positivi.
 * - Due fallback distinti (fuori tema vs contenuto non trovato), sempre con 3 domande pertinenti.
 * - Denominazioni neutre delle fonti (AIFA, GSE, BDAP) quando la licenza non è documentata,
 *   senza la dicitura «dati open», mantenendo «Licenza: da verificare».
 */

import {
  ACTIVE_PROJECTS_COUNT,
  CATALOG_PROJECTS,
  Locale,
  DATASETS, PUBLISHED_COUNT,
  REFERENCE_PROJECTS_COUNT,
  TEAM_DATA,
  getSortedProjects,
} from '../data';
import { OFFICIAL_CHANNELS } from '../copy';
import { buildPath, EXTERNAL_PATHS } from '../data';
import {
  ASSISTANT_COPY,
  ASSISTANT_PRESET_INTENTS,
  getFollowUpSuggestions,
} from '../intents';
import type {
  AssistantCatalogContext,
  AssistantGenerateResponse,
  AssistantIntentId,
  AssistantMessage,
  DataAssistantProvider,
} from '../types';

/**
 * Stopword e parole generiche (IT/EN) escluse dallo scoring per evitare falsi positivi
 * su domande fuori tema o basate su una singola parola generica.
 */
const STOP_WORDS = new Set([
  // Italiano — articoli, preposizioni, pronomi, verbi comuni, parole generiche/temporali
  'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una', 'di', 'del', 'dello', 'della',
  'dei', 'degli', 'delle', 'a', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'da', 'dal',
  'dallo', 'dalla', 'dai', 'dagli', 'dalle', 'in', 'nel', 'nello', 'nella', 'nei', 'negli',
  'nelle', 'su', 'sul', 'sullo', 'sulla', 'sui', 'sugli', 'sulle', 'per', 'con', 'tra', 'fra',
  'che', 'chi', 'cui', 'come', 'dove', 'quando', 'quanto', 'quanti', 'quante', 'qual', 'quale',
  'quali', 'cosa', 'cose', 'sono', 'sei', 'siamo', 'siete', 'essere', 'avere', 'avete', 'hai',
  'abbiamo', 'hanno', 'ci', 'si', 'mi', 'ti', 'vi', 'ne', 'non', 'piu', 'meno', 'anche', 'solo',
  'molto', 'poco', 'bene', 'male', 'oggi', 'domani', 'ieri', 'ora', 'adesso', 'sempre', 'mai',
  'fare', 'fai', 'fanno', 'fatto', 'posso', 'puoi', 'puo', 'possiamo', 'potete', 'voglio',
  'vorrei', 'sapere', 'dimmi', 'dammi', 'mostra', 'mostrami', 'spiega', 'spiegami', 'trova',
  'trovare', 'trovo', 'cerca', 'cercare', 'cerco', 'esiste', 'esistono', 'guarda', 'vedere',
  'tempo', 'meteo', 'roma', 'milano', 'napoli', 'torino', 'italia', 'italiano', 'italiana',
  'italiani', 'italiane', 'pubblico', 'pubblici', 'pubblica', 'pubbliche', 'dato', 'dati',
  'sito', 'pagina', 'sezione', 'info', 'informazioni', 'aiuto', 'ciao', 'salve', 'buongiorno',
  'buonasera', 'grazie', 'favore', 'questo', 'questa', 'questi', 'queste', 'quello', 'quella',
  'quelli', 'quelle', 'tutto', 'tutti', 'tutte', 'altro', 'altra', 'altri', 'altre', 'nuovo',
  'nuova', 'nuovi', 'nuove', 'stato', 'stata', 'stati', 'state', 'modo', 'parte', 'anno', 'anni',
  'mese', 'mesi', 'giorno', 'giorni', 'caso', 'casi', 'base', 'tipo', 'tipi', 'numero', 'numeri',
  // Inglese
  'the', 'and', 'but', 'for', 'with', 'from', 'into', 'onto', 'what', 'which', 'where', 'when',
  'why', 'how', 'who', 'whom', 'are', 'was', 'were', 'been', 'being', 'have', 'has', 'had',
  'does', 'did', 'about', 'can', 'could', 'should', 'would', 'will', 'may', 'might', 'you',
  'your', 'our', 'they', 'their', 'its', 'this', 'that', 'these', 'those', 'tell', 'show',
  'find', 'search', 'look', 'explain', 'give', 'get', 'want', 'need', 'know', 'work', 'start',
  'today', 'tomorrow', 'yesterday', 'weather', 'time', 'hello', 'thanks', 'please', 'data',
  'public', 'italian', 'italy', 'info', 'information', 'help', 'page', 'site', 'available',
  'more', 'some', 'any', 'all', 'other', 'new', 'year', 'years', 'day', 'days',
]);

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, ' ')
    .replace(/[^a-z0-9_.\s-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeMeaningful(norm: string): string[] {
  if (!norm) return [];
  const rawTokens = norm.split(/\s+/);
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (tok.length >= 2 && !STOP_WORDS.has(tok)) {
      out.push(tok);
    }
  }
  return out;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(haystackNorm: string, phraseNorm: string): boolean {
  if (!phraseNorm) return false;
  const rx = new RegExp(`(?:^|\\s)${escapeRegExp(phraseNorm)}(?:\\s|$)`);
  return rx.test(haystackNorm);
}

function formatSafeSourceLabel(
  rawSource: string | null | undefined,
  licenseVerified: boolean,
  locale: Locale,
): string {
  if (!rawSource) {
    return locale === 'it' ? 'non dichiarata' : 'not declared';
  }
  if (licenseVerified) {
    return rawSource;
  }
  const lower = rawSource.toLowerCase();
  if (/\baifa\b/.test(lower)) return 'AIFA';
  if (/\bgse\b/.test(lower)) return 'GSE';
  if (/\b(openbdap|bdap)\b/.test(lower)) return 'BDAP';
  return rawSource
    .replace(/,?\s*dati\s+open\b/gi, '')
    .replace(/,?\s*open\s+data\b/gi, '')
    .trim();
}

function formatLicenseBadge(
  license: string | null,
  verified: boolean,
  locale: Locale,
): string {
  if (license && verified) {
    return locale === 'it' ? `**Licenza: ${license}**` : `**License: ${license}**`;
  }
  return locale === 'it' ? '**Licenza: da verificare**' : '**License: to verify**';
}

/* -------------------------------------------------------------------------- */
/* 1. Risposte dinamiche per le 12 domande preimpostate                       */
/* -------------------------------------------------------------------------- */

function buildPresetAnswer(intentId: AssistantIntentId, locale: Locale): AssistantGenerateResponse {
  const isIt = locale === 'it';
  const preset = ASSISTANT_PRESET_INTENTS.find((p) => p.id === intentId);
  const followUpSuggestions = preset ? getFollowUpSuggestions(preset.followUpIds, locale).slice(0, 3) : [];

  const homePath = buildPath('home', locale);
  const aboutPath = buildPath('about', locale);
  const projectsPath = buildPath('projects', locale);
  const catalogPath = buildPath('catalog', locale);
  const explorerPath = buildPath('explorer', locale);
  const methodPath = buildPath('methodology', locale);
  const docsPath = buildPath('documentation', locale);
  const contactsPath = buildPath('contacts', locale);
  const communityPath = buildPath('community', locale);
  const collabPath = buildPath('collaborations', locale);


  switch (intentId) {
    case 'what-is-dataciviclab': {
      const principles = OPERATING_PRINCIPLES.map((p) =>
        isIt ? `- **${p.title_it}**: ${p.body_it}` : `- **${p.title_en}**: ${p.body_en}`,
      ).join('\n');

      const text = isIt
        ? [
            `**DataCivicLab** è una piattaforma civica open source e un laboratorio di competenze sui dati pubblici italiani (*«Dati pubblici, leggibili e condivisibili.»*), costruita per rendere fonti istituzionali verificabili e accessibili.`,
            '',
            `Il catalogo Explorer contiene **${DATASETS.length} voci**, di cui **${PUBLISHED_COUNT} pubblicate**; Progetti contiene **${CATALOG_PROJECTS.length} schede**.`,
            '',
            'Principi operativi:',
            principles,
            '',
            `Approfondisci in [Chi siamo](${aboutPath}), [Metodologia](${methodPath}) o parti dalla [Homepage](${homePath}).`,
          ].join('\n')
        : [
            `**DataCivicLab** is an open-source civic platform and skills lab focused on Italian public data (*"Public data, readable and shareable."*), built to make institutional data verifiable and accessible.`,
            '',
            `Explorer contains **${DATASETS.length} catalog entries**, of which **${PUBLISHED_COUNT} are published**; Projects contains **${CATALOG_PROJECTS.length} sheets**.`,
            '',
            'Operating principles:',
            principles,
            '',
            `Learn more in [About](${aboutPath}), [Methodology](${methodPath}), or start from the [Homepage](${homePath}).`,
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'who-is-team': {
      const publicMembers = TEAM_DATA.members.filter((m) => m.public !== false);
      const memberLines = publicMembers
        .map((m) => {
          const name =
            m.fullName && m.displayName && m.fullName !== m.displayName
              ? `${m.fullName} (${m.displayName})`
              : m.fullName || m.displayName || m.id;
          const roles = m.roles && m.roles.length > 0 ? m.roles.join(', ') : '';
          const gh = m.links?.github ? ` · [GitHub](${m.links.github})` : '';
          return `- **${name}**${roles ? ` — \`${roles}\`` : ''}${gh}`;
        })
        .join('\n');

      const roleLines = GOVERNANCE_ROLES.map((r) =>
        isIt ? `- **${r.role}**: ${r.summary_it}` : `- **${r.role}**: ${r.summary_en}`,
      ).join('\n');

      const text = isIt
        ? [
            `Nella sezione [Chi siamo](${aboutPath}) sono elencati i **${publicMembers.length} membri** con ruoli operativi dai team GitHub dell'organizzazione \`dataciviclab\`:`,
            memberLines,
            '',
            'Ruoli di governance:',
            roleLines,
          ].join('\n')
        : [
            `The [About](${aboutPath}) page lists the **${publicMembers.length} members** with operational roles from the \`dataciviclab\` GitHub organization teams:`,
            memberLines,
            '',
            'Governance roles:',
            roleLines,
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'available-projects': {
      const sorted = getSortedProjects(CATALOG_PROJECTS);
      const featured = sorted.filter((p) => p.featured).slice(0, 5);
      const featuredLines = featured
        .map((p) => {
          const pPath = buildPath('project-detail', locale, { slug: p.slug });
          return `- [${p.title}](${pPath}) (\`${p.topics.slice(0, 3).join(', ')}\`)`;
        })
        .join('\n');

      const text = isIt
        ? [
            `Nel catalogo [Progetti](${projectsPath}) sono disponibili **${CATALOG_PROJECTS.length} schede progetto** (${ACTIVE_PROJECTS_COUNT} attive e ${REFERENCE_PROJECTS_COUNT} riferimento storico: \`progetto-pilota\`).`,
            '',
            'Alcuni progetti in evidenza:',
            featuredLines,
            '',
            `Puoi filtrarli per tema in [Progetti](${projectsPath}) oppure scrivere qui il nome o lo slug di un progetto.`,
          ].join('\n')
        : [
            `The [Projects](${projectsPath}) catalog lists **${CATALOG_PROJECTS.length} project sheets** (${ACTIVE_PROJECTS_COUNT} active and ${REFERENCE_PROJECTS_COUNT} historical reference: \`progetto-pilota\`).`,
            '',
            'Featured projects:',
            featuredLines,
            '',
            `Filter all sheets by topic in [Projects](${projectsPath}) or type a project name or slug here.`,
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'find-datasets': {
      const sampleLines = DATASETS.slice(0, 5)
        .map((ds) => {
          const dsPath = buildPath('dataset-detail', locale, { slug: ds.slug });
          const verified = ds.license_status === 'verified';
          const src = formatSafeSourceLabel(ds.source_label, verified, locale);
          const lic = formatLicenseBadge(ds.license, verified, locale);
          return `- [${ds.name}](${dsPath}) — ${src}, ${ds.period.start}–${ds.period.end}, ${lic}`;
        })
        .join('\n');

      const text = isIt
        ? [
            `Puoi esplorare i dataset nella sezione [Catalogo dataset](${catalogPath}) (con ricerca e filtri per tema e stato e ricerca per fonte) oppure partire da [Data Explorer](${explorerPath}).`,
            '',
            `Il catalogo Explorer contiene **${DATASETS.length} voci**, di cui **${PUBLISHED_COUNT} pubblicate**.`,
            '',
            'Esempi dal catalogo:',
            sampleLines,
            '',
            'Puoi anche scrivere qui il nome o lo slug di un dataset (es. `ispra_emissioni_ghg`) per consultarne subito i metadati.',
          ].join('\n')
        : [
            `Browse datasets in the [Dataset catalog](${catalogPath}) (with filters by topic and status and source search) or start from [Data Explorer](${explorerPath}).`,
            '',
            `The Explorer catalog contains **${DATASETS.length} entries**, of which **${PUBLISHED_COUNT} are published**.`,
            '',
            'Catalog entries:',
            sampleLines,
            '',
            'You can also type a dataset name or slug here (e.g. `ispra_emissioni_ghg`) to inspect its metadata immediately.',
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'how-explorer-works': {
      const text = isIt
        ? [
            `[Data Explorer](${explorerPath}) è l'hub unificato della piattaforma per esplorare dati pubblici senza dover scrivere SQL:`,
            `- **[Catalogo dataset](${catalogPath})**: ricerca e filtri sulle voci del catalogo reale con schede di dettaglio per schema, colonne, fonte, periodo e stato licenza.`,
            '- **Visualizzazioni e mappe**: area in attesa di I-13.',
            '- **Radar fonti**: in attesa dello snapshot dell’Osservatorio (I-17).',
            '',
            `L'architettura è progettata per la pubblicazione statica con Observable Framework (dettagli in [Documentazione](${docsPath})).`,
          ].join('\n')
        : [
            `[Data Explorer](${explorerPath}) is the unified platform hub for exploring Italian public data without writing SQL:`,
            `- **[Dataset catalog](${catalogPath})**: search and filters over the real catalog with detail sheets for schema, columns, source, period, and license status.`,
            '- **Visualizations & maps**: area pending I-13.',
            '- **Source Radar**: pending the Observatory snapshot (I-17).',
            '',
            `The architecture is built for static publication with Observable Framework (details in [Documentation](${docsPath})).`,
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'propose-civic-question': {
      const discussions = OFFICIAL_CHANNELS.find((c) => c.id === 'github-discussions');
      const ghLink = discussions?.url
        ? ` ([${discussions.label_it}](${discussions.url}))`
        : '';

      const text = isIt
        ? [
            `Chiunque può proporre una **Domanda civica** dalla pagina [Contatti e Domanda civica](${contactsPath}), dove trovi il compositore guidato per preparare la richiesta e inviarla nel canale ufficiale${ghLink}.`,
            '',
            'Struttura consigliata per la bozza:',
            '- **Titolo**: domanda concreta di interesse pubblico.',
            '- **Contesto**: territorio, fenomeno e perché servono dati verificabili.',
            '- **Fonti o dataset candidati**: eventuali enti/dataset già noti (o da individuare in fase di scouting).',
            '- **Esito atteso**: tabella, mappa o indicatore utile alla lettura.',
            '',
            'La bozza va rivista e inviata autonomamente nel canale ufficiale.',
          ].join('\n')
        : [
            `Anyone can propose a **Civic Question** from [Contacts & Civic Question](${contactsPath}), where a guided composer helps you prepare the request and submit it in the official channel${ghLink}.`,
            '',
            'Suggested draft structure:',
            '- **Title**: concrete public-interest question.',
            '- **Context**: territory, phenomenon, and why verifiable data is needed.',
            '- **Candidate sources or datasets**: known institutions/datasets (or to be scouted).',
            '- **Expected outcome**: table, map, or indicator useful to readers.',
            '',
            'Review and submit the draft yourself on the official channel.',
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'how-data-processed': {
      const steps = FUNNEL_PUBLIC_STEPS.map((s) =>
        isIt
          ? `- **${s.step}. ${s.name_it}**: ${s.summary_it}`
          : `- **${s.step}. ${s.name_en}**: ${s.summary_en}`,
      ).join('\n');

      const lifecycle = DATASET_LIFECYCLE_LABELS.map((l) => `\`${l.label}\``).join(' → ');

      const text = isIt
        ? [
            `I dati seguono lo standard operativo documentato in [Metodologia](${methodPath}) e [Documentazione tecnica](${docsPath}):`,
            steps,
            '',
            `- **Stati del ciclo di vita**: ${lifecycle}.`,
            `- **Automazioni principali**: ${AUTOMATION_PROCESSES.map((a) => a.name_it).join(', ')}.`,
            '- **Trasparenza**: i valori non ancora verificati o dimostrativi sono sempre segnalati esplicitamente (es. *Licenza: da verificare* o etichetta *Dati dimostrativi*).',
          ].join('\n')
        : [
            `Data follows the operational standard documented in [Methodology](${methodPath}) and [Technical documentation](${docsPath}):`,
            steps,
            '',
            `- **Lifecycle states**: ${lifecycle}.`,
            `- **Core automations**: ${AUTOMATION_PROCESSES.map((a) => a.name_en).join(', ')}.`,
            '- **Transparency**: unverified or demo items are always explicitly labeled (e.g. *License: to verify* or *Demo data*).',
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'how-visualizations-work':
      return { text: isIt ? 'L’area Visualizzazioni è in attesa di I-13. I dataset pubblicati con una pagina possono già contenere analisi e grafici in Explorer.' : 'The Visualizations area is pending I-13. Dataset pages can already contain analyses and charts in Explorer.', followUpSuggestions, matchedIntentId: intentId, source: 'local' };

    case 'what-in-lab-ops':
      return { text: isIt ? 'Lab Ops è in attesa di I-20. La console SQL è in attesa di I-19.' : 'Lab Ops is pending I-20. The SQL console is pending I-19.', followUpSuggestions, matchedIntentId: intentId, source: 'local' };

    case 'how-to-contribute': {
      const text = isIt
        ? [
            `La partecipazione alla [Community open source](${communityPath}) è libera e gratuita. Puoi contribuire con codice, SQL, scouting di fonti, verifica licenze o documentazione:`,
            '- Apri o commenta una discussione su **GitHub Discussions** (flusso `Discussion → issue → PR`).',
            '- Controlla le attività aperte con etichette `good first issue` e `core-team` sulla **Open Board e Roadmap**.',
            `- Consulta [Chi siamo](${aboutPath}) per conoscere ruoli e criteri per diventare **Core contributor** e [Canali ufficiali](${contactsPath}) per tutti i collegamenti.`,
          ].join('\n')
        : [
            `Participation in the [Open source community](${communityPath}) is free and open. You can contribute code, SQL, source scouting, license checks, or documentation:`,
            '- Start or join a thread on **GitHub Discussions** (`Discussion → issue → PR` workflow).',
            '- Browse open tasks labeled `good first issue` and `core-team` on the **Open Board & Roadmap**.',
            `- Check [About](${aboutPath}) for governance roles and **Core contributor** criteria, and [Contacts](${contactsPath}) for official channels.`,
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'professional-collaboration': {
      const areas = COLLABORATION_AREAS.map((a) =>
        isIt ? `- **${a.title_it}**: ${a.description_it}` : `- **${a.title_en}**: ${a.description_en}`,
      ).join('\n');

      const text = isIt
        ? [
            `Le [Collaborazioni professionali](${collabPath}) sono rivolte a pubbliche amministrazioni, enti e organizzazioni (distinte dalla community open source):`,
            areas,
            '',
            `Per avviare un primo confronto utilizza i canali ufficiali nella pagina [Contatti](${contactsPath}) (in particolare LinkedIn o GitHub Discussions).`,
          ].join('\n')
        : [
            `[Professional collaborations](${collabPath}) are designed for public bodies, institutions, and organizations (distinct from the open-source community):`,
            areas,
            '',
            `To start an initial conversation, reach out via the official channels listed on [Contacts](${contactsPath}) (such as LinkedIn or GitHub Discussions).`,
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }

    case 'official-channels': {
      const chLines = OFFICIAL_CHANNELS.map((ch) => {
        const label = isIt ? ch.label_it : ch.label_en;
        const desc = isIt ? ch.description_it : ch.description_en;
        const titleMd = ch.url ? `[${label}](${ch.url})` : `**${label}**`;
        return `- ${titleMd}: ${desc}`;
      }).join('\n');

      const text = isIt
        ? [
            `I **${OFFICIAL_CHANNELS.length} canali ufficiali** verificati di DataCivicLab (disponibili anche in [Contatti](${contactsPath}) e [Community](${communityPath})):`,
            chLines,
          ].join('\n')
        : [
            `The **${OFFICIAL_CHANNELS.length} verified official channels** of DataCivicLab (also listed on [Contacts](${contactsPath}) and [Community](${communityPath})):`,
            chLines,
          ].join('\n');

      return { text, followUpSuggestions, matchedIntentId: intentId, source: 'local' };
    }
  }
}

/* -------------------------------------------------------------------------- */
/* 2. Due fallback distinti (sempre esattamente 3 domande pertinenti)         */
/* -------------------------------------------------------------------------- */

function buildOffTopicFallback(locale: Locale): AssistantGenerateResponse {
  const copy = ASSISTANT_COPY[locale];
  return {
    text: copy.offTopicMessage,
    followUpSuggestions: getFollowUpSuggestions(
      ['what-is-dataciviclab', 'find-datasets', 'available-projects'],
      locale,
    ),
    matchedIntentId: 'fallback-off-topic',
    source: 'local',
  };
}

function buildNotFoundFallback(
  locale: Locale,
  kind: 'catalog' | 'external-url' = 'catalog',
): AssistantGenerateResponse {
  const isIt = locale === 'it';
  const copy = ASSISTANT_COPY[locale];
  const catalogPath = buildPath('catalog', locale);
  const projectsPath = buildPath('projects', locale);
  const contactsPath = buildPath('contacts', locale);

  const detail =
    kind === 'external-url'
      ? isIt
        ? `Fornisco soltanto collegamenti presenti nel catalogo e nei [Canali ufficiali](${contactsPath}) di DataCivicLab, senza generare URL esterni non verificati.`
        : `I only provide links declared in the DataCivicLab catalog and [Official channels](${contactsPath}), without generating unverified external URLs.`
      : isIt
        ? `Puoi consultare il [Catalogo dataset](${catalogPath}), le schede in [Progetti](${projectsPath}) oppure proporre una fonte tramite una [Domanda civica](${contactsPath}).`
        : `You can browse the [Dataset catalog](${catalogPath}), inspect [Projects](${projectsPath}), or propose a source via a [Civic Question](${contactsPath}).`;

  const followUpIds: readonly AssistantIntentId[] =
    kind === 'external-url'
      ? ['official-channels', 'find-datasets', 'propose-civic-question']
      : ['find-datasets', 'available-projects', 'propose-civic-question'];

  return {
    text: `${copy.notFoundMessage}\n\n${detail}`,
    followUpSuggestions: getFollowUpSuggestions(followUpIds, locale),
    matchedIntentId: kind === 'external-url' ? 'fallback-external-url' : 'fallback-not-found',
    source: 'local',
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Match prioritari: domande esatte, nomi/slug esatti di dataset/progetti  */
/* -------------------------------------------------------------------------- */

function matchExactPresetQuestion(queryNorm: string): AssistantIntentId | null {
  for (const intent of ASSISTANT_PRESET_INTENTS) {
    if (
      queryNorm === normalizeText(intent.question.it) ||
      queryNorm === normalizeText(intent.question.en)
    ) {
      return intent.id;
    }
  }
  return null;
}

function renderDatasetDetailReply(
  ds: (typeof DATASETS)[number],
  locale: Locale,
): AssistantGenerateResponse {
  const isIt = locale === 'it';
  const dsPath = buildPath('dataset-detail', locale, { slug: ds.slug });
  const verified = ds.license_status === 'verified';
  const src = formatSafeSourceLabel(ds.source_label, verified, locale);
  const lic = formatLicenseBadge(ds.license, verified, locale);
  const cols = ds.columns.map((c) => `\`${c.name}\` (${c.type})`).join(', ');
  const related = CATALOG_PROJECTS.filter((p) => p.datasetSlugs.includes(ds.slug));
  const relatedLine =
    related.length > 0
      ? related
          .map((p) => `[${p.title}](${buildPath('project-detail', locale, { slug: p.slug })})`)
          .join(', ')
      : isIt
        ? 'nessuna scheda collegata per slug'
        : 'no directly linked project sheet';
  const text = isIt
    ? [
        `Scheda dataset [${ds.name}](${dsPath}) (\`${ds.slug}\`):`,
        `- **Fonte**: ${src} · **Periodo**: ${ds.period.start}–${ds.period.end} · ${lic}`,
        `- **Colonne**: ${cols}`,
        `- **Progetti correlati**: ${relatedLine}`,
      ].join('\n')
    : [
        `Dataset sheet [${ds.name}](${dsPath}) (\`${ds.slug}\`):`,
        `- **Source**: ${src} · **Period**: ${ds.period.start}–${ds.period.end} · ${lic}`,
        `- **Columns**: ${cols}`,
        `- **Related projects**: ${relatedLine}`,
      ].join('\n');

  return {
    text,
    followUpSuggestions: getFollowUpSuggestions(
      ['find-datasets', 'how-data-processed', 'how-visualizations-work'],
      locale,
    ),
    matchedIntentId: 'dataset-detail',
    source: 'local',
  };
}

function renderProjectDetailReply(
  proj: (typeof CATALOG_PROJECTS)[number],
  locale: Locale,
): AssistantGenerateResponse {
  const isIt = locale === 'it';
  const pPath = buildPath('project-detail', locale, { slug: proj.slug });
  const stats = proj.stats.map((s) => `**${s.value}** ${s.label}`).join(' · ');
  const text = isIt
    ? [
        `Scheda progetto [${proj.title}](${pPath}) (\`${proj.slug}\`):`,
        proj.description,
        ...(stats ? [`- **Indicatori della scheda**: ${stats}`] : []),
        `- **Repository**: \`${proj.repo}\` · **Temi**: ${proj.topics.join(', ')}`,
      ].join('\n')
    : [
        `Project sheet [${proj.title}](${pPath}) (\`${proj.slug}\`):`,
        proj.description,
        ...(stats ? [`- **Sheet indicators**: ${stats}`] : []),
        `- **Repository**: \`${proj.repo}\` · **Topics**: ${proj.topics.join(', ')}`,
      ].join('\n');

  return {
    text,
    followUpSuggestions: getFollowUpSuggestions(
      ['available-projects', 'find-datasets', 'how-data-processed'],
      locale,
    ),
    matchedIntentId: 'project-detail',
    source: 'local',
  };
}

/**
 * Match prioritari su nomi e slug esatti di dataset, progetti e indicatori regionali.
 */
function handleExactEntityMatch(
  queryNorm: string,
  locale: Locale,
): AssistantGenerateResponse | null {
  // 1. Dataset esatto per slug o nome completo
  const exactDataset = DATASETS.find((d) => {
    const slugNorm = normalizeText(d.slug);
    const slugSpaced = slugNorm.replace(/_/g, ' ');
    const nameNorm = normalizeText(d.name);
    return (
      containsWholePhrase(queryNorm, slugNorm) ||
      containsWholePhrase(queryNorm, slugSpaced) ||
      (nameNorm.length >= 8 && containsWholePhrase(queryNorm, nameNorm))
    );
  });
  if (exactDataset) {
    return renderDatasetDetailReply(exactDataset, locale);
  }

  // 2. Progetto esatto per slug o titolo completo
  const exactProject = CATALOG_PROJECTS.find((p) => {
    const slugNorm = normalizeText(p.slug);
    const slugSpaced = slugNorm.replace(/-/g, ' ');
    const titleNorm = normalizeText(p.title);
    return (
      (slugNorm.length >= 4 && containsWholePhrase(queryNorm, slugNorm)) ||
      (slugSpaced.length >= 6 && containsWholePhrase(queryNorm, slugSpaced)) ||
      (titleNorm.length >= 6 && containsWholePhrase(queryNorm, titleNorm))
    );
  });
  if (exactProject) {
    return renderProjectDetailReply(exactProject, locale);
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* 4. Risolutori specialistici (pro capite, conteggi, licenze, URL esterni)   */
/* -------------------------------------------------------------------------- */

function handlePerCapitaUnavailable(queryNorm: string, locale: Locale): AssistantGenerateResponse | null {
  if (!/\b(pro capite|per capita|per abitante|per resident)\b/.test(queryNorm)) return null;
  return { text: locale === 'it'
      ? 'Il contesto disponibile non contiene un indicatore pro capite verificato per questa richiesta. L’assistente non stima valori per abitante.'
      : 'The available context contains no verified per-capita indicator for this request. The assistant does not estimate values per resident.',
    followUpSuggestions: getFollowUpSuggestions(['find-datasets', 'how-data-processed', 'how-visualizations-work'], locale),
    matchedIntentId: 'per-capita-unavailable', source: 'local' };
}

function handleCounts(queryNorm: string, locale: Locale): AssistantGenerateResponse | null {
  if (!/\b(quant[eiio]|numero|conteggio|how many|count|number of|totale|total)\b/.test(queryNorm)) return null;
  const it = locale === 'it';
  let text: string;
  let kind: string;
  if (/\b(fonti|sorgenti|radar|sources?)\b/.test(queryNorm)) {
    kind = 'source-counts';
    text = it ? 'Il conteggio Radar è in attesa dello snapshot dell’Osservatorio (I-17).' : 'The Radar count is pending the Observatory snapshot (I-17).';
  } else if (/\b(dataset|datasets|catalogo|catalog)\b/.test(queryNorm)) {
    kind = 'dataset-counts';
    text = it ? `[Catalogo dataset](/catalogo): **${DATASETS.length} voci**, di cui **${PUBLISHED_COUNT} pubblicate**. Fonte: catalog.json.`
      : `[Dataset catalog](/catalogo): **${DATASETS.length} entries**, of which **${PUBLISHED_COUNT} are published**. Source: catalog.json (page in Italian).`;
  } else if (/\b(progett[oi]|projects?)\b/.test(queryNorm)) {
    kind = 'project-counts';
    text = it ? `[Progetti](/progetti/): **${CATALOG_PROJECTS.length} schede** (${ACTIVE_PROJECTS_COUNT} attive, ${REFERENCE_PROJECTS_COUNT} storiche). Fonte: projects.json.`
      : `[Projects](/progetti/): **${CATALOG_PROJECTS.length} sheets** (${ACTIVE_PROJECTS_COUNT} active, ${REFERENCE_PROJECTS_COUNT} historical). Source: projects.json (page in Italian).`;
  } else if (/\b(repo|repository|repositories)\b/.test(queryNorm)) {
    kind = 'repo-counts';
    text = it ? 'Il conteggio dei repository è in attesa del producer dei KPI (I-16).' : 'The repository count is pending the KPI producer (I-16).';
  } else return null;
  return { text, followUpSuggestions: getFollowUpSuggestions(['find-datasets', 'available-projects', 'how-data-processed'], locale),
    matchedIntentId: kind, source: 'local' };
}

function handleLicenseLookup(queryNorm: string, locale: Locale): AssistantGenerateResponse | null {
  if (!/\b(licenza|licenze|license|licenses|licence)\b/.test(queryNorm)) return null;
  const isIt = locale === 'it';

  // 1. Dataset specifico per slug o nome
  const matchedDataset = DATASETS.find((ds) => {
    const slugNorm = normalizeText(ds.slug);
    const nameNorm = normalizeText(ds.name);
    return (
      containsWholePhrase(queryNorm, slugNorm) ||
      containsWholePhrase(queryNorm, slugNorm.replace(/_/g, ' ')) ||
      (nameNorm.length >= 8 && containsWholePhrase(queryNorm, nameNorm))
    );
  });

  if (matchedDataset) {
    const dsPath = buildPath('dataset-detail', locale, { slug: matchedDataset.slug });
    const verified = matchedDataset.license_status === 'verified';
    const src = formatSafeSourceLabel(matchedDataset.source_label, verified, locale);
    const lic = formatLicenseBadge(matchedDataset.license, verified, locale);
    const note = !verified
      ? isIt
        ? ' Finché la licenza non è documentata, i dati non vanno qualificati come open.'
        : ' While the license is undocumented, these data should not be labeled as open.'
      : '';
    const text = isIt
      ? `Per il dataset [${matchedDataset.name}](${dsPath}) (\`${matchedDataset.slug}\`, fonte: ${src}, periodo: ${matchedDataset.period.start}–${matchedDataset.period.end}): ${lic}.${note}`
      : `For dataset [${matchedDataset.name}](${dsPath}) (\`${matchedDataset.slug}\`, source: ${src}, period: ${matchedDataset.period.start}–${matchedDataset.period.end}): ${lic}.${note}`;
    return {
      text,
      followUpSuggestions: getFollowUpSuggestions(
        ['find-datasets', 'how-data-processed', 'how-visualizations-work'],
        locale,
      ),
      matchedIntentId: 'dataset-license',
      source: 'local',
    };
  }

  // 3. Fonte del catalogo dataset (es. ISPRA, ISTAT, ANAC, ecc.)
  const matchedBySource = DATASETS.filter((ds) =>
    containsWholePhrase(queryNorm, normalizeText(ds.source_id)),
  );
  if (matchedBySource.length > 0) {
    const lines = matchedBySource.slice(0, 4).map((ds) => {
      const dsPath = buildPath('dataset-detail', locale, { slug: ds.slug });
      const verified = ds.license_status === 'verified';
      const src = formatSafeSourceLabel(ds.source_label, verified, locale);
      const lic = formatLicenseBadge(ds.license, verified, locale);
      return `- [${ds.name}](${dsPath}) (fonte: ${src}) — ${lic}`;
    });
    const text = isIt
      ? `Stato della licenza nei dataset trovati:\n${lines.join('\n')}`
      : `License status for matching datasets:\n${lines.join('\n')}`;
    return {
      text,
      followUpSuggestions: getFollowUpSuggestions(
        ['find-datasets', 'how-data-processed', 'how-visualizations-work'],
        locale,
      ),
      matchedIntentId: 'source-license',
      source: 'local',
    };
  }

  // 4. Se l'utente chiede la licenza di un dataset/fonte specifica che non esiste nel catalogo -> Not found
  const tokens = tokenizeMeaningful(queryNorm).filter(
    (t) => !/^(licenza|licenze|license|licenses|licence|dataset|datasets|fonte|fonti|source|sources)$/.test(t),
  );
  if (tokens.length > 0) {
    return buildNotFoundFallback(locale, 'catalog');
  }

  // 5. Domanda generica sulle licenze del catalogo
  const catalogPath = buildPath('catalog', locale);
  const text = isIt
    ? [
        `In DataCivicLab la licenza è riportata solo quando verificata alla fonte originale; negli altri casi viene esplicitamente indicato **Licenza: da verificare**:`,
        `- Nel [Catalogo dataset](${catalogPath}), ogni scheda indica lo stato della licenza prima del riutilizzo.`,
      ].join('\n')
    : [
        `In DataCivicLab, a license is shown only when verified at the original source; otherwise **License: to verify** is explicitly displayed:`,
        `- In the [Dataset catalog](${catalogPath}), each sheet states its license status before reuse.`,
      ].join('\n');

  return {
    text,
    followUpSuggestions: getFollowUpSuggestions(
      ['find-datasets', 'how-visualizations-work', 'how-data-processed'],
      locale,
    ),
    matchedIntentId: 'license-overview',
    source: 'local',
  };
}

/**
 * Intercetta richieste di URL/link/portali esterni non presenti nel catalogo o nei canali ufficiali.
 */
function handleExternalUrlRequest(
  rawQuery: string,
  queryNorm: string,
  locale: Locale,
): AssistantGenerateResponse | null {
  const hasExplicitUrl = /(?:https?:\/\/|www\.)\S+/i.test(rawQuery);
  const asksForExternalLink =
    /\b(url|link|collegamento|indirizzo web|portale|sito esterno|external url|external link|website|download link|api endpoint)\b/.test(
      queryNorm,
    );

  if (!hasExplicitUrl && !asksForExternalLink) return null;

  // Se l'utente chiede i canali ufficiali DataCivicLab, lascia gestire all'intento `official-channels`
  const asksOfficialChannel =
    /\b(canali ufficiali|official channels|discord|linkedin|github|discussions|open board|roadmap|dataciviclab)\b/.test(
      queryNorm,
    );
  if (!hasExplicitUrl && asksOfficialChannel) {
    return null;
  }

  // Verifica se l'URL esplicito è presente tra quelli consentiti nel catalogo
  if (hasExplicitUrl) {
    const matchedUrls = rawQuery.match(/(?:https?:\/\/|www\.)[^\s"'<>)]+/gi) ?? [];
    const anyUnknown = matchedUrls.some((u) => !EXTERNAL_PATHS.has(u));
    if (anyUnknown) {
      return buildNotFoundFallback(locale, 'external-url');
    }
  }

  // Se chiede un link/URL a una fonte o sito non nei canali ufficiali DataCivicLab
  return buildNotFoundFallback(locale, 'external-url');
}

function handleExplicitSearch(
  rawQuery: string,
  locale: Locale,
): AssistantGenerateResponse | null {
  const datasetSearchMatch = rawQuery.match(
    /^\s*(?:cerca|trova|esiste|avete|mostrami|search|find|is there)\s+(?:il\s+|un\s+|lo\s+|the\s+|a\s+)?(?:dataset|scheda dataset)\s+["'«]?([^"'»?!.]+)["'»]?[\s?!.]*$/i,
  );
  const projectSearchMatch = rawQuery.match(
    /^\s*(?:cerca|trova|esiste|avete|mostrami|search|find|is there)\s+(?:il\s+|un\s+|lo\s+|the\s+|a\s+)?(?:progetto|scheda progetto|project)\s+["'«]?([^"'»?!.]+)["'»]?[\s?!.]*$/i,
  );

  if (!datasetSearchMatch && !projectSearchMatch) return null;

  const isIt = locale === 'it';
  const targetTerm = (datasetSearchMatch?.[1] ?? projectSearchMatch?.[1] ?? '').trim();
  if (!targetTerm) return null;

  const targetNorm = normalizeText(targetTerm);
  const targetTokens = tokenizeMeaningful(targetNorm);
  const catalogPath = buildPath('catalog', locale);
  const projectsPath = buildPath('projects', locale);

  if (datasetSearchMatch) {
    const scored = scoreDatasets(targetNorm, targetTokens);
    if (scored.length === 0) {
      return buildNotFoundFallback(locale, 'catalog');
    }

    const lines = scored.slice(0, 5).map(({ ds }) => {
      const dsPath = buildPath('dataset-detail', locale, { slug: ds.slug });
      const verified = ds.license_status === 'verified';
      const src = formatSafeSourceLabel(ds.source_label, verified, locale);
      const lic = formatLicenseBadge(ds.license, verified, locale);
      return `- [${ds.name}](${dsPath}) (\`${ds.slug}\`) — ${src}, ${ds.period.start}–${ds.period.end}, ${lic}.`;
    });

    const text = isIt
      ? `Corrispondenze nel [Catalogo dataset](${catalogPath}) per \`${targetTerm}\`:\n${lines.join('\n')}`
      : `Matches in the [Dataset catalog](${catalogPath}) for \`${targetTerm}\`:\n${lines.join('\n')}`;

    return {
      text,
      followUpSuggestions: getFollowUpSuggestions(
        ['how-explorer-works', 'how-visualizations-work', 'how-data-processed'],
        locale,
      ),
      matchedIntentId: 'dataset-search',
      source: 'local',
    };
  }

  const scoredProjects = scoreProjects(targetNorm, targetTokens);
  if (scoredProjects.length === 0) {
    return buildNotFoundFallback(locale, 'catalog');
  }

  const projLines = scoredProjects.slice(0, 5).map(({ proj }) => {
    const pPath = buildPath('project-detail', locale, { slug: proj.slug });
    return `- [${proj.title}](${pPath}) (\`${proj.slug}\`): ${proj.description}`;
  });

  const text = isIt
    ? `Progetti trovati in [Progetti](${projectsPath}) per \`${targetTerm}\`:\n${projLines.join('\n')}`
    : `Projects found in [Projects](${projectsPath}) for \`${targetTerm}\`:\n${projLines.join('\n')}`;

  return {
    text,
    followUpSuggestions: getFollowUpSuggestions(
      ['available-projects', 'find-datasets', 'how-data-processed'],
      locale,
    ),
    matchedIntentId: 'project-search',
    source: 'local',
  };
}

function matchPresetIntent(queryNorm: string): AssistantIntentId | null {
  const queryTokens = tokenizeMeaningful(queryNorm);
  if (queryTokens.length === 0) return null;

  let bestId: AssistantIntentId | null = null;
  let bestScore = 0;

  for (const intent of ASSISTANT_PRESET_INTENTS) {
    let score = 0;
    let matchedCount = 0;

    // 1. Sinonimi / frasi complete (match a confini di parola)
    for (const syn of intent.synonyms) {
      const s = normalizeText(syn);
      if (s && containsWholePhrase(queryNorm, s)) {
        score += 10;
        matchedCount += 1;
      }
    }

    // 2. Parole chiave significative (match esatto su token o frase intera; mai sottostringhe casuali)
    for (const kw of intent.keywords) {
      const k = normalizeText(kw);
      if (!k || STOP_WORDS.has(k)) continue;
      if (k.includes(' ')) {
        if (containsWholePhrase(queryNorm, k)) {
          score += 7;
          matchedCount += 1;
        }
      } else {
        const exactTok = queryTokens.includes(k);
        const safeStem =
          !exactTok &&
          k.length >= 5 &&
          queryTokens.some((t) => t.length >= 5 && (t.startsWith(k) || k.startsWith(t)));
        if (exactTok) {
          score += k.length >= 5 ? 5 : 4;
          matchedCount += 1;
        } else if (safeStem) {
          score += 4;
          matchedCount += 1;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = intent.id;
    }
  }

  // Soglia minima di pertinenza:
  // - almeno 1 sinonimo completo (>= 10) oppure
  // - almeno 2 parole chiave (>= 8) oppure
  // - 1 parola chiave forte (>= 5) su una richiesta concisa (<= 3 token significativi)
  if (bestScore >= 8) return bestId;
  if (bestScore >= 5 && queryTokens.length <= 3) return bestId;
  return null;
}

/* -------------------------------------------------------------------------- */
/* 6. Ricerca locale con scoring rigoroso (nessun match su 1 parola generica) */
/* -------------------------------------------------------------------------- */

function scoreDatasets(
  queryNorm: string,
  tokens: string[],
): Array<{ ds: (typeof DATASETS)[number]; score: number }> {
  if (tokens.length === 0) return [];
  const minThreshold = tokens.length === 1 ? 6 : 8;

  return DATASETS.map((ds) => {
    const slugNorm = normalizeText(ds.slug);
    const nameNorm = normalizeText(ds.name);
    const sourceNorm = normalizeText(`${ds.source_id} ${ds.source_label}`);
    const tagsNorm = ds.tags.map((t) => normalizeText(t));
    const catNorm = normalizeText(`${ds.category} ${ds.category_label_it} ${ds.category_label_en}`);
    const summaryNorm = normalizeText(`${ds.summary_it} ${ds.summary_en}`);

    let score = 0;
    if (containsWholePhrase(queryNorm, slugNorm) || containsWholePhrase(queryNorm, nameNorm)) {
      score += 20;
    }
    if (queryNorm.length >= 4 && (slugNorm.includes(queryNorm) || nameNorm.includes(queryNorm))) {
      score += 10;
    }

    for (const tok of tokens) {
      if (tok.length < 3) continue;
      if (slugNorm.split('_').includes(tok) || containsWholePhrase(sourceNorm, tok)) {
        score += 8;
      } else if (tagsNorm.includes(tok) || containsWholePhrase(catNorm, tok)) {
        score += 7;
      } else if (containsWholePhrase(nameNorm, tok)) {
        score += 6;
      } else if (tok.length >= 5 && containsWholePhrase(summaryNorm, tok)) {
        // Una sola parola nella descrizione vale 2 (sotto soglia 6): evita falsi positivi
        score += 2;
      }
    }

    return { ds, score };
  })
    .filter((entry) => entry.score >= minThreshold)
    .sort((a, b) => b.score - a.score);
}

function scoreProjects(
  queryNorm: string,
  tokens: string[],
): Array<{ proj: (typeof CATALOG_PROJECTS)[number]; score: number }> {
  if (tokens.length === 0) return [];
  const minThreshold = tokens.length === 1 ? 6 : 8;

  return CATALOG_PROJECTS.map((proj) => {
    const slugNorm = normalizeText(proj.slug);
    const titleNorm = normalizeText(proj.title);
    const topicsNorm = proj.topics.map((t) => normalizeText(t));
    const descNorm = normalizeText(proj.description);

    let score = 0;
    if (containsWholePhrase(queryNorm, slugNorm) || containsWholePhrase(queryNorm, titleNorm)) {
      score += 20;
    }
    if (queryNorm.length >= 5 && (slugNorm.includes(queryNorm) || titleNorm.includes(queryNorm))) {
      score += 10;
    }

    for (const tok of tokens) {
      if (tok.length < 3) continue;
      if (slugNorm.split('-').includes(tok) || topicsNorm.includes(tok)) {
        score += 7;
      } else if (containsWholePhrase(titleNorm, tok)) {
        score += 6;
      } else if (tok.length >= 5 && containsWholePhrase(descNorm, tok)) {
        // Una sola parola generica nella descrizione vale 2 (sotto soglia): non associa progetti
        score += 2;
      }
    }

    return { proj, score };
  })
    .filter((entry) => entry.score >= minThreshold)
    .sort((a, b) => b.score - a.score);
}

function handleFreeCatalogSearch(
  queryNorm: string,
  locale: Locale,
): AssistantGenerateResponse | null {
  const tokens = tokenizeMeaningful(queryNorm);
  if (tokens.length === 0) return null;

  const isIt = locale === 'it';
  const datasets = scoreDatasets(queryNorm, tokens);
  const projects = scoreProjects(queryNorm, tokens);

  if (datasets.length === 0 && projects.length === 0) {
    return null;
  }

  const sections: string[] = [];

  if (datasets.length > 0) {
    const lines = datasets.slice(0, 4).map(({ ds }) => {
      const dsPath = buildPath('dataset-detail', locale, { slug: ds.slug });
      const verified = ds.license_status === 'verified';
      const src = formatSafeSourceLabel(ds.source_label, verified, locale);
      const lic = formatLicenseBadge(ds.license, verified, locale);
      return `- [${ds.name}](${dsPath}) (${src}, ${ds.period.start}–${ds.period.end}, ${lic})`;
    });
    sections.push(
      `${isIt ? '**Dataset nel catalogo**' : '**Datasets in the catalog**'}:\n${lines.join('\n')}`,
    );
  }

  if (projects.length > 0) {
    const lines = projects.slice(0, 4).map(({ proj }) => {
      const pPath = buildPath('project-detail', locale, { slug: proj.slug });
      return `- [${proj.title}](${pPath}) (\`${proj.topics.slice(0, 2).join(', ')}\`)`;
    });
    sections.push(`${isIt ? '**Progetti**' : '**Projects**'}:\n${lines.join('\n')}`);
  }

  const searchTerm = tokens.join(' ');
  const header = isIt
    ? `Risultati trovati nei contenuti DataCivicLab per *«${searchTerm}»*:`
    : `Matches found in DataCivicLab content for *"${searchTerm}"*:`;

  return {
    text: `${header}\n\n${sections.join('\n\n')}`,
    followUpSuggestions: getFollowUpSuggestions(
      ['find-datasets', 'available-projects', 'propose-civic-question'],
      locale,
    ),
    matchedIntentId: 'free-catalog-search',
    source: 'local',
  };
}

/**
 * Distingue se una richiesta non risolta stava cercando un dataset/progetto/fonte/indicatore
 * (fallback "Non risulta nei contenuti attualmente disponibili.") oppure era fuori tema
 * (fallback "Posso aiutarti a esplorare i dati, i progetti e le attività di DataCivicLab.").
 */
function looksLikeCatalogContentLookup(rawQuery: string, queryNorm: string): boolean {
  if (/[a-z0-9]+_[a-z0-9_]+/i.test(rawQuery)) {
    return true;
  }
  return /\b(dataset|datasets|data set|progetto|progetti|project|projects|scheda|schede|indicatore|indicatori|indicator|fonte|fonti|source|sources|tabella|tabelle|csv|parquet|json|geojson|api|url|link|portale|eurostat|banca d italia|istat|mef|mit|inps|inail|miur|mim)\b/.test(
    queryNorm,
  );
}

/* -------------------------------------------------------------------------- */
/* Provider esportato conforme a `DataAssistantProvider`                      */
/* -------------------------------------------------------------------------- */

export const localDeterministicProvider: DataAssistantProvider = {
  id: 'local-deterministic',

  async generate(
    messages: AssistantMessage[],
    context: AssistantCatalogContext,
  ): Promise<AssistantGenerateResponse> {
    const last = messages[messages.length - 1];
    const locale: Locale = context.locale;

    if (!last || last.role !== 'user' || !last.content.trim()) {
      return buildOffTopicFallback(locale);
    }

    const raw = last.content.trim();
    const queryNorm = normalizeText(raw);

    // 1. Match esatto sulle 12 domande preimpostate (IT/EN)
    const exactPreset = matchExactPresetQuestion(queryNorm);
    if (exactPreset) {
      return buildPresetAnswer(exactPreset, locale);
    }

    // 1b. Scorciatoie verso pagine specifiche (Stati di sistema, Documentazione tecnica, Console SQL)
    const pageShortcut = handlePageShortcut(queryNorm, locale);
    if (pageShortcut) return pageShortcut;

    // 2. Limite pro capite (AIFA / BDAP LEA)
    const perCapita = handlePerCapitaUnavailable(queryNorm, locale);
    if (perCapita) return perCapita;

    // 3. Licenza esplicita (dataset, indicatori regionali AIFA/ANPR/GSE/BDAP, fonti)
    const license = handleLicenseLookup(queryNorm, locale);
    if (license) return license;

    // 4. Guardia su richieste di URL/link esterni non presenti nel catalogo
    const externalUrl = handleExternalUrlRequest(raw, queryNorm, locale);
    if (externalUrl) return externalUrl;

    // 5. Match prioritario su nomi e slug esatti di dataset, progetti e indicatori regionali
    const exactEntity = handleExactEntityMatch(queryNorm, locale);
    if (exactEntity) return exactEntity;

    // 6. Conteggi del catalogo effettivo e stati dei producer
    const counts = handleCounts(queryNorm, locale);
    if (counts) return counts;

    // 7. Ricerca esplicita ("Cerca dataset X", "Esiste il progetto Y")
    const explicitSearch = handleExplicitSearch(raw, locale);
    if (explicitSearch) return explicitSearch;

    // 8. Indicatore regionale nominato (AIFA, ANPR, GSE CER, BDAP LEA)
    // Gli indicatori regionali arriveranno con il producer I-13.

    // 9. Riconoscimento intenti preimpostati con soglia minima di pertinenza
    const matchedIntent = matchPresetIntent(queryNorm);
    if (matchedIntent) {
      return buildPresetAnswer(matchedIntent, locale);
    }

    // 10. Ricerca locale nei dati degli adapter con soglia di pertinenza anti-falsi-positivi
    const freeSearch = handleFreeCatalogSearch(queryNorm, locale);
    if (freeSearch) return freeSearch;

    // 11. Due fallback distinti (contenuto non trovato vs domanda fuori tema), sempre con 3 domande
    if (looksLikeCatalogContentLookup(raw, queryNorm)) {
      return buildNotFoundFallback(locale, 'catalog');
    }
    return buildOffTopicFallback(locale);
  },
};

/* -------------------------------------------------------------------------- */
/* Scorciatoie verso pagine specifiche (percorsi finali della piattaforma)    */
/* -------------------------------------------------------------------------- */

/**
 * Richieste esplicite di una pagina nota ("stati di sistema", "documentazione tecnica",
 * "console SQL"): rispondono con il link alla pagina finale invece di cadere sulla
 * ricerca generica nei progetti o nei dataset. Percorsi sempre da `buildPath`.
 */
function handlePageShortcut(queryNorm: string, locale: Locale): AssistantGenerateResponse | null {
  const isIt = locale === 'it';
  const q = queryNorm.trim();

  const wantsSql = /\b(console sql|sql console|query sql|sql query)\b/.test(q);
  const wantsStates = /\b(stati di sistema|system states?|stati verificabili|verifiable (system )?states?)\b/.test(q);
  const wantsDocs =
    /\b(documentazione tecnica|technical documentation)\b/.test(q) ||
    /^(la |the )?(documentazione|documentation)$/.test(q);

  if (!wantsSql && !wantsStates && !wantsDocs) {
    return null;
  }

  let text: string;
  let followUpIds: AssistantIntentId[];
  if (wantsSql) {
    text = isIt
      ? `La Console SQL è in attesa di I-19.`
      : `The SQL console is pending I-19.`;
    followUpIds = ['what-in-lab-ops', 'how-data-processed', 'find-datasets'];
  } else if (wantsStates) {
    text = isIt
      ? `Gli Stati di sistema sono in attesa di I-20.`
      : `The System states are pending I-20.`;
    followUpIds = ['what-in-lab-ops', 'how-data-processed', 'find-datasets'];
  } else {
    const path = buildPath('documentation', locale);
    text = isIt
      ? `La [Documentazione tecnica](${path}) è nella sezione Metodo: raccoglie strumenti, contratto \`dataset.yml\` e guide operative.`
      : `The [Technical documentation](${path}) is in the Methodology section: it covers tools, the \`dataset.yml\` contract and operating guides.`;
    followUpIds = ['how-data-processed', 'what-in-lab-ops', 'how-to-contribute'];
  }

  return {
    text,
    followUpSuggestions: getFollowUpSuggestions(followUpIds, locale),
    matchedIntentId: 'page-shortcut',
    source: 'local',
  };
}