import { buildSync } from 'esbuild';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { isMigrated, resolveDataset } from '../src/import/i18n/routes.js';

export function assistantPreviewEnabled(env = process.env) {
  return env.DCL_ASSISTANT_PREVIEW === '1';
}

export function assistantData({ catalog, projects, team, exists }) {
  const text = (value) => typeof value === 'string' ? value : '';
  const publishedPath = (path) => typeof path === 'string' && /^\/(?:catalogo|dataset|schede|progetti)\/[a-z0-9-]+$/.test(path) && exists(path) ? path : '';
  return {
    updatedAt: catalog.updated_at,
    datasets: catalog.datasets.map((dataset) => {
      const confirmed = dataset.license_status === 'verified' && text(dataset.license).trim();
      return {
        slug: dataset.slug, name: dataset.name, published: Boolean(dataset.published),
        path: publishedPath(resolveDataset(dataset).href) || publishedPath(resolveDataset({ ...dataset, has_page: false }).href),
        source_id: text(dataset.source_id), source_label: text(dataset.source?.name ?? dataset.source?.label ?? dataset.source ?? dataset.source_id),
        category: text(dataset.category), category_label_it: text(dataset.theme_name), category_label_en: '',
        summary_it: text(dataset.description), summary_en: '',
        tags: Array.isArray(dataset.tags) ? dataset.tags.filter((tag) => typeof tag === 'string') : [],
        period: { start: dataset.period?.start ?? '—', end: dataset.period?.end ?? '—' },
        columns: (dataset.columns ?? []).map(({ name, type }) => ({ name, type })),
        license: confirmed ? dataset.license : null,
        license_status: confirmed ? 'verified' : 'unverified',
      };
    }),
    projects: projects.projects.flatMap((project) => {
      const path = publishedPath(`/progetti/${project.slug}`);
      if (!path) return [];
      return [{
        path, slug: project.slug, title: project.name, description: text(project.description),
        repo: text(project.url), site: text(project.site), topics: [project.domain].filter(Boolean),
        status: project.status, featured: Boolean(project.featured),
        datasetSlugs: (project.datasets ?? []).map((dataset) => dataset.slug),
        stats: [{ label: 'dataset', value: project.n_datasets }].filter((stat) => Number.isFinite(stat.value)),
      }];
    }),
    members: team.members.filter((member) => member.public === true).map(({ id, displayName, fullName, roles, links }) => ({
      id, displayName, fullName, roles, public: true, links: { github: links?.github },
    })),
  };
}

export function buildAssistantPreview(root, catalog, projects) {
  const src = resolve(root, 'src');
  const team = JSON.parse(readFileSync(resolve(src, 'data/team.json'), 'utf8'));
  const cardsPath = resolve(src, 'data/cards.json');
  const cards = existsSync(cardsPath) ? JSON.parse(readFileSync(cardsPath, 'utf8')) : {};
  const data = assistantData({
    catalog, projects, team,
    exists: (path) => path.startsWith('/catalogo/') ? isMigrated(path.slice('/catalogo/'.length)) : path.startsWith('/schede/') ? Object.hasOwn(cards, path.slice('/schede/'.length)) : [`.${path}.md`, `.${path}.md.js`].some((file) => existsSync(resolve(src, file))),
  });
  buildSync({
    entryPoints: [resolve(src, 'import/assistant/mount.ts')], bundle: true, format: 'esm',
    outfile: resolve(src, 'import/assistant-preview.js'), define: { __DCL_ASSISTANT_DATA__: JSON.stringify(data) },
    loader: { '.css': 'text' }, target: 'es2022',
  });
}
