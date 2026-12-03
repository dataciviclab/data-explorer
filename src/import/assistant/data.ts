import { OFFICIAL_CHANNELS } from './copy';
import type { AssistantCatalogContext } from './types';

export type Locale = 'it' | 'en';
export type RouteId = string;

type Dataset = {
  slug: string; name: string; published: boolean; path: string; source_id: string; source_label: string;
  category: string; category_label_it: string; category_label_en: string; summary_it: string; summary_en: string;
  tags: string[]; period: { start: number | string; end: number | string };
  columns: { name: string; type: string }[]; license: string | null; license_status: 'verified' | 'unverified';
};
type Project = {
  slug: string; title: string; path: string; description: string; repo: string; site: string; topics: string[];
  status: string; featured: boolean; datasetSlugs: string[]; stats: { label: string; value: number }[];
};
type Member = { id: string; displayName: string; fullName?: string; roles: string[]; public: true; links: { github?: string } };
type Data = { datasets: Dataset[]; projects: Project[]; members: Member[]; updatedAt?: string };
declare const __DCL_ASSISTANT_DATA__: Data;

const data = __DCL_ASSISTANT_DATA__;
const routes: Record<string, string> = {
  home: '/', explorer: '/esplora', catalog: '/catalogo', projects: '/progetti/',
  methodology: '/metodo/', documentation: '/metodo/documentazione/', about: '/chi-siamo',
  collaborations: '/collaborazioni', community: '/community', contacts: '/contatti',
};

export const DATASETS = data.datasets;
export const CATALOG_PROJECTS = data.projects;
export const TEAM_DATA = { members: data.members };
export const PUBLISHED_COUNT = DATASETS.filter((dataset) => dataset.published).length;
export const ACTIVE_PROJECTS_COUNT = CATALOG_PROJECTS.filter((project) => project.status === 'active').length;
export const REFERENCE_PROJECTS_COUNT = CATALOG_PROJECTS.filter((project) => project.status === 'reference').length;

export function getSortedProjects(projects = CATALOG_PROJECTS) {
  return [...projects].sort((a, b) => Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title));
}

const datasetPaths = new Map<string, string>(DATASETS.map((dataset) => [dataset.slug, dataset.path]));
const projectPaths = new Map<string, string>(CATALOG_PROJECTS.map((project) => [project.slug, project.path]));
export const INTERNAL_PATHS = new Set([...Object.values(routes), ...datasetPaths.values(), ...projectPaths.values()].filter(Boolean));
export const EXTERNAL_PATHS = new Set([
  ...OFFICIAL_CHANNELS.map((channel) => channel.url),
  ...CATALOG_PROJECTS.map((project) => project.site),
  ...TEAM_DATA.members.map((member) => member.links?.github),
].filter((url): url is string => typeof url === 'string' && url.startsWith('https://')));

export function buildPath(id: RouteId, _locale: Locale, params: { slug?: string; sourceId?: string } = {}) {
  // EN traduce il dialogo; i link usano le pagine pubbliche IT finché U-05 è aperta.
  if (id === 'dataset-detail') return datasetPaths.get(params.slug ?? '') ?? '';
  if (id === 'project-detail') return projectPaths.get(params.slug ?? '') ?? '';
  return routes[id] ?? '';
}

export function buildContext(locale: Locale, pathname: string): AssistantCatalogContext {
  const page = Object.entries(routes).find(([, path]) => path === pathname);
  const dataset = DATASETS.find((item) => item.path === pathname);
  const project = CATALOG_PROJECTS.find((item) => item.path === pathname);
  const currentRoute = {
    locale, pathname,
    routeId: page?.[0] ?? (dataset ? 'dataset-detail' : project ? 'project-detail' : 'not-found'),
    activeSlug: dataset?.slug ?? project?.slug,
  };
  return { locale, currentRoute, platformDate: data.updatedAt ?? '' };
}
