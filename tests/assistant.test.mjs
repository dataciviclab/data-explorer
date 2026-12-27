import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { assistantData, assistantPreviewEnabled } from '../scripts/build-assistant-preview.mjs';

const data = assistantData({
  catalog: {
    datasets: [
      { slug: 'aifa_spesa_consumo', name: 'Spesa farmaceutica AIFA', source_id: 'AIFA', published: true, url_slug: 'spesa-farmaceutica', has_page: true, page_url: '/dataset/spesa-farmaceutica', license: 'CC0', license_status: 'unverified' },
      { slug: 'ameco', name: 'Ameco', has_card: true, url_slug: 'ameco' },
    ],
  },
  projects: { projects: [{ slug: 'rifiuti-urbani', name: 'Rifiuti urbani', status: 'active' }] },
  team: { members: [{ id: 'public', displayName: 'Pubblico', public: true, roles: [] }, { id: 'private', displayName: 'Privato' }] },
  exists: (path) => path !== '/schede/ameco',
});
const bundled = buildSync({
  entryPoints: ['src/import/assistant/provider.ts'], bundle: true, format: 'esm', write: false,
  define: { __DCL_ASSISTANT_DATA__: JSON.stringify(data) },
}).outputFiles[0].text;
const { generate } = await import(`data:text/javascript;base64,${Buffer.from(bundled).toString('base64')}`);
const ask = (content, locale = 'it') => generate([{ role: 'user', content }], { locale });

test('assistant preview requires an explicit opt-in', () => {
  assert.equal(assistantPreviewEnabled({}), false);
  assert.equal(assistantPreviewEnabled({ DCL_ASSISTANT_PREVIEW: '0' }), false);
  assert.equal(assistantPreviewEnabled({ DCL_ASSISTANT_PREVIEW: '1' }), true);
});

test('adapter excludes private team members and unverifiable links and license', () => {
  assert.equal(data.members.length, 1);
  assert.equal(data.datasets[1].path, '');
  assert.equal(data.datasets[0].license, null);
  assert.equal(data.datasets[0].path, '/dataset/spesa-farmaceutica');
});

test('catalog counts and dataset links are derived from Explorer in IT and EN', async () => {
  assert.match((await ask('Quanti dataset ci sono?')).text, /\*\*2 voci\*\*.*\*\*1 pubblicate\*\*/);
  assert.match((await ask('How many datasets?', 'en')).text, /\*\*2 entries\*\*/);
  assert.match((await ask('Qual è la licenza del dataset AIFA?')).text, /\/dataset\/spesa-farmaceutica.*Licenza: da verificare/);
  assert.match((await ask('What is the license of the AIFA dataset?', 'en')).text, /License: to verify/);
});

test('unknown content, off-topic queries and unavailable SQL retain distinct responses', async () => {
  const unknown = await ask('Cerca dataset zzzzyyyy');
  const unrelated = await ask('Ricetta per la carbonara');
  assert.match(unknown.text, /Non risulta/);
  assert.match(unrelated.text, /Posso aiutarti/);
  assert.equal(unknown.followUpSuggestions.length, 3);
  assert.equal(unrelated.followUpSuggestions.length, 3);
  const sql = await ask('Console SQL');
  assert.match(sql.text, /attesa di I-19/);
  assert.doesNotMatch(sql.text, /\/lab-ops\/sql/);
});

test('all twelve preset questions respond in both languages', async () => {
  const build = buildSync({ entryPoints: ['src/import/assistant/intents.ts'], bundle: true, format: 'esm', write: false });
  const { ASSISTANT_PRESET_INTENTS } = await import(`data:text/javascript;base64,${Buffer.from(build.outputFiles[0].text).toString('base64')}`);
  for (const locale of ['it', 'en']) {
    for (const intent of ASSISTANT_PRESET_INTENTS) {
      const result = await ask(intent.question[locale], locale);
      assert.equal(result.matchedIntentId, intent.id);
      assert.doesNotMatch(result.text, /\bundefined\b|\bNaN\b|\/(?:lab-ops|osservatori|visualizzazioni)[/)\s]/);
    }
  }
});
