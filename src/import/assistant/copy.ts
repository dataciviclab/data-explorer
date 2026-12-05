/** Copy bilingue dal prototipo; il monitoraggio segue il workflow Radar canonico. */
export const AUTOMATION_PROCESSES = [
  {
    id: 'pr-validation',
    name_it: 'Validazione in Pull Request',
    name_en: 'Pull Request validation',
    detail_it: 'Verifica automatica di configurazioni (dataset.yml) e test prima del merge.',
    detail_en: 'Automated checks on configurations (dataset.yml) and tests prior to merge.',
  },
  {
    id: 'post-merge-pipeline',
    name_it: 'Esecuzione post-merge e aggiornamento registro',
    name_en: 'Post-merge execution & registry update',
    detail_it:
      'Dopo il merge, esecuzione della pipeline tramite toolkit (raw → clean → mart), sincronizzazione su Google Cloud Storage e aggiornamento del registry.',
    detail_en:
      'After merge, toolkit runs the raw → clean → mart pipeline, syncs outputs to Google Cloud Storage, and updates the registry.',
  },
  {
    id: 'daily-radar',
    name_it: 'Radar delle fonti pubbliche',
    name_en: 'Public-source radar',
    detail_it:
      'Il workflow Radar programma ogni giorno un controllo delle fonti monitorate.',
    detail_en:
      'The Radar workflow schedules a daily check of monitored sources.',
  },
  {
    id: 'shared-workflows',
    name_it: 'Workflow condivisi in .github',
    name_en: 'Shared workflows in .github',
    detail_it:
      'Automazioni centralizzate e riusabili tra i repository dell’organizzazione tramite il repository .github.',
    detail_en:
      'Centralized reusable automations shared across organization repositories via the .github repository.',
  },
];

export const COLLABORATION_AREAS = [
  {
    title_it: 'Analisi di dati pubblici',
    title_en: 'Public data analysis',
    description_it: 'Indagini riproducibili su fenomeni territoriali, economici, sociali e istituzionali con metodologia trasparente.',
    description_en: 'Reproducible analyses on territorial, economic, social, and institutional phenomena with transparent methods.',
  },
  {
    title_it: 'Pipeline e cataloghi aperti',
    title_en: 'Open pipelines & catalogs',
    description_it: 'Strutturazione di fonti frammentate in cataloghi documentati, aggiornabili e verificabili tramite dataset.yml.',
    description_en: 'Structuring fragmented public sources into documented, maintainable catalogs via dataset.yml.',
  },
  {
    title_it: 'Osservatori e dashboard',
    title_en: 'Observatories & dashboards',
    description_it: 'Strumenti di monitoraggio continuo con visualizzazioni accessibili WCAG 2.2 AA e tabelle esportabili.',
    description_en: 'Continuous monitoring tools with WCAG 2.2 AA accessible visualizations and exportable tables.',
  },
  {
    title_it: 'Qualità dei dati e formazione aperta',
    title_en: 'Data quality & open training',
    description_it: 'Supporto metodologico su metadati, verifica licenze, standard di qualità e trasferimento di competenze.',
    description_en: 'Methodological support on metadata, license verification, quality standards, and skills transfer.',
  },
];

export const DATASET_LIFECYCLE_LABELS = [
  {
    label: 'intake',
    meaning_it: 'Fonte valutata positivamente nello scouting e accolta per l’avvio della pipeline.',
    meaning_en: 'Source positively evaluated during scouting and accepted to start pipeline work.',
  },
  {
    label: 'incubating',
    meaning_it: 'Pipeline in sviluppo in dataset-incubator con contratto dataset.yml e trasformazioni SQL.',
    meaning_en: 'Pipeline under active work in dataset-incubator with dataset.yml contract and SQL transforms.',
  },
  {
    label: 'ready-for-promotion',
    meaning_it: 'Controlli automatici superati su RAW → CLEAN → MART; pronto per la promozione.',
    meaning_en: 'Automated checks passed on RAW → CLEAN → MART; ready for promotion.',
  },
  {
    label: 'promoted',
    meaning_it: 'Dataset promosso e reso consultabile nel Data Explorer.',
    meaning_en: 'Dataset promoted and published in the Data Explorer.',
  },
  {
    label: 'support dataset',
    meaning_it: 'Base dati trasversale riutilizzabile (es. anagrafiche o confini) a supporto di più analisi.',
    meaning_en: 'Reusable cross-cutting reference dataset (e.g. directories or boundaries) supporting multiple analyses.',
  },
];

export const FUNNEL_PUBLIC_STEPS = [
  {
    step: '01',
    name_it: 'Domanda',
    name_en: 'Question',
    summary_it:
      'Chiunque apre una Discussion di tipo «Domanda» per segnalare un problema di interesse pubblico che merita dati chiari e verificabili.',
    summary_en:
      'Anyone can open a «Question» Discussion to flag a public-interest issue that deserves clear, verifiable data.',
    detail_it: 'GitHub Discussions · categoria «Domanda»',
    detail_en: 'GitHub Discussions · «Question» category',
  },
  {
    step: '02',
    name_it: 'Scouting',
    name_en: 'Scouting',
    summary_it:
      'Valutazione delle fonti istituzionali con source-observatory e source-check su copertura, formati, licenza e continuità.',
    summary_en:
      'Evaluation of institutional sources with source-observatory and source-check across coverage, formats, license, and continuity.',
    detail_it: 'Esiti: intake · watchlist · no-go',
    detail_en: 'Outcomes: intake · watchlist · no-go',
  },
  {
    step: '03',
    name_it: 'Incubazione',
    name_en: 'Incubation',
    summary_it:
      'Sviluppo in dataset-incubator con toolkit secondo il contratto tecnico (dataset.yml, sql/clean.sql, sql/mart.sql) nei livelli RAW → CLEAN → MART.',
    summary_en:
      'Development in dataset-incubator with toolkit following the technical contract (dataset.yml, sql/clean.sql, sql/mart.sql) across RAW → CLEAN → MART.',
    detail_it: 'Stati: intake · incubating · ready-for-promotion · promoted',
    detail_en: 'States: intake · incubating · ready-for-promotion · promoted',
  },
  {
    step: '04',
    name_it: 'Esplorazione',
    name_en: 'Exploration',
    summary_it:
      'Pubblicazione nel Data Explorer (sito statico Observable Framework) con pagine /dataset/<slug> e /schede/<slug> (KPI, serie, mappa, classifiche).',
    summary_en:
      'Publication in the Data Explorer (static Observable Framework site) with /dataset/<slug> and /schede/<slug> pages (KPIs, series, map, rankings).',
    detail_it: 'Observable Framework · /dataset/<slug> · /schede/<slug>',
    detail_en: 'Observable Framework · /dataset/<slug> · /schede/<slug>',
  },
];

export const GOVERNANCE_ROLES = [
  {
    role: 'Maintainer',
    summary_it: 'Cura direzione tecnica, revisione finale, merge e risposta ai contributi entro 7 giorni.',
    summary_en: 'Stewards technical direction, final reviews, merges, and responds to contributions within 7 days.',
  },
  {
    role: 'Core contributor',
    summary_it:
      'Ruolo riconosciuto con almeno 2 contributi integrati, interesse dichiarato e proposta di un maintainer.',
    summary_en:
      'Recognized role with at least 2 merged contributions, declared interest, and a maintainer proposal.',
  },
  {
    role: 'Contributor',
    summary_it:
      'Chiunque partecipi tramite Discussion, issue, Pull Request, segnalazione di fonti o documentazione.',
    summary_en:
      'Anyone participating via Discussions, issues, Pull Requests, source scouting, or documentation.',
  },
  {
    role: 'Reviewer',
    summary_it:
      'Ruolo trasversale dedicato alla revisione di qualità su dati, SQL, metodologia e chiarezza documentale.',
    summary_en:
      'Cross-cutting role focused on quality review across data, SQL, methodology, and documentation clarity.',
  },
];

export const OPERATING_PRINCIPLES = [
  {
    title_it: 'Dati al ritmo giusto',
    title_en: 'Data at the right pace',
    body_it:
      'Privilegiamo qualità, verificabilità e riproducibilità rispetto alla fretta di pubblicare numeri non controllati.',
    body_en:
      'We prioritize quality, verifiability, and reproducibility over rushing out unchecked numbers.',
  },
  {
    title_it: 'Pubblico per default',
    title_en: 'Public by default',
    body_it:
      'Codice, scelte metodologiche, discussioni e limiti noti restano aperti e ispezionabili da chiunque.',
    body_en:
      'Code, methodological choices, discussions, and known limits remain open and inspectable by anyone.',
  },
  {
    title_it: 'Senza barriere',
    title_en: 'Without barriers',
    body_it:
      'Riduciamo le soglie di ingresso tecniche e informative, rendendo i dati leggibili anche a chi non scrive SQL.',
    body_en:
      'We lower technical and informational barriers so public data is readable even without writing SQL.',
  },
  {
    title_it: 'Domande, non solo dati',
    title_en: 'Questions, not just data',
    body_it:
      'Partiamo da domande concrete di interesse pubblico per decidere quali fonti cercare e quali strumenti costruire.',
    body_en:
      'We start from concrete public-interest questions to decide which sources to scout and which tools to build.',
  },
];

/**
 * Unica configurazione dei canali ufficiali di DataCivicLab.
 * Nessun indirizzo email finché non sarà fornito ufficialmente.
 */

export interface OfficialChannel {
  id: string;
  label_it: string;
  label_en: string;
  description_it: string;
  description_en: string;
  url: string | null;
  category: 'community' | 'platform' | 'governance' | 'social';
}

export const OFFICIAL_CHANNELS: OfficialChannel[] = [
  {
    id: 'github-discussions',
    label_it: 'GitHub Discussions',
    label_en: 'GitHub Discussions',
    description_it: 'Canale principale per aprire una «Domanda», proporre fonti o discutere decisioni.',
    description_en: 'Primary channel to open a «Question», propose public sources, or discuss decisions.',
    url: 'https://github.com/orgs/dataciviclab/discussions',
    category: 'community',
  },
  {
    id: 'discord',
    label_it: 'Discord',
    label_en: 'Discord',
    description_it: 'Coordinamento rapido della community open source e confronto su dati e codice.',
    description_en: 'Real-time open source community coordination on data and code.',
    url: 'https://discord.gg/ppmxB98cZ',
    category: 'community',
  },
  {
    id: 'linkedin',
    label_it: 'LinkedIn',
    label_en: 'LinkedIn',
    description_it: 'Aggiornamenti pubblici del laboratorio e contatto per proposte di collaborazione.',
    description_en: 'Public lab updates and contact point for collaboration proposals.',
    url: 'https://www.linkedin.com/company/dataciviclab',
    category: 'social',
  },
  {
    id: 'open-board',
    label_it: 'Open Board e Roadmap (GitHub Projects)',
    label_en: 'Open Board & Roadmap (GitHub Projects)',
    description_it: 'Stato pubblico delle attività, priorità e ticket etichettati good first issue e core-team.',
    description_en: 'Public status of work, priorities, and issues labeled good first issue and core-team.',
    url: 'https://github.com/orgs/dataciviclab/projects',
    category: 'governance',
  },
];
