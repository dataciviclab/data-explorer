import { icon } from '../icons.js';
import { ASSISTANT_CONFIG } from './config';
import { ASSISTANT_COPY, ASSISTANT_CATEGORIES, getPresetSuggestionsByCategory } from './intents';
import { buildContext, EXTERNAL_PATHS, INTERNAL_PATHS } from './data';
import { generate } from './provider';
import css from './panel.css';
import type { AssistantMessage, AssistantSuggestion } from './types';
import type { AssistantCategoryId } from './types';

const previewLanguage = new URLSearchParams(location.search).get('dcl-assistant-lang');
const locale = (previewLanguage ?? document.documentElement.lang) === 'en' ? 'en' : 'it';
const copy = ASSISTANT_COPY[locale];
const panelId = 'dcl-data-assistant-panel';
const context = buildContext(locale, location.pathname);
const categories = [{ id: 'all' as const, label: copy.allCategories }, ...ASSISTANT_CATEGORIES.map((item) => ({
  id: item.id, label: item.label[locale],
}))];

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function control(label: string, svg?: string) {
  const button = element('button', 'dcl-assistant-control', svg ? '' : label);
  button.type = 'button';
  if (svg) {
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = svg; // SVG statica dal repertorio icone locale.
  }
  return button;
}

function appendInline(parent: HTMLElement, value: string) {
  const tokens = /\[([^\]\n]+)\]\(([^)\s]*)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`|\*([^*\n]+)\*/g;
  let index = 0;
  for (const match of value.matchAll(tokens)) {
    parent.append(value.slice(index, match.index));
    const [, label, url, strong, code, emphasis] = match;
    if (label !== undefined) {
      const external = EXTERNAL_PATHS.has(url);
      if (external || INTERNAL_PATHS.has(url)) {
        const link = element('a', '', label);
        link.href = url;
        if (external) {
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
        parent.append(link);
      } else {
        parent.append(label);
      }
    } else {
      parent.append(strong ? element('strong', '', strong) : code ? element('code', '', code) : element('em', '', emphasis));
    }
    index = match.index + match[0].length;
  }
  parent.append(value.slice(index));
}

function renderReply(container: HTMLElement, text: string) {
  let list: HTMLUListElement | undefined;
  for (const line of text.split('\n')) {
    if (line.startsWith('- ')) {
      if (!list) {
        list = element('ul');
        container.append(list);
      }
      const item = element('li');
      appendInline(item, line.slice(2));
      list.append(item);
      continue;
    }
    list = undefined;
    if (line.trim()) {
      const paragraph = element('p');
      appendInline(paragraph, line.replace(/^#{1,4}\s+/, ''));
      container.append(paragraph);
    }
  }
}

function mountAssistant() {
  const root = element('div', 'dcl-assistant');
  root.lang = locale;
  const style = element('style', '', css);
  const trigger = control(copy.title, icon('message-circle'));
  trigger.classList.add('dcl-assistant-trigger');
  trigger.setAttribute('aria-controls', panelId);
  trigger.setAttribute('aria-expanded', 'false');
  const backdrop = element('div', 'dcl-assistant-backdrop');
  backdrop.hidden = true;
  backdrop.setAttribute('aria-hidden', 'true');
  const panel = element('aside', 'dcl-assistant-panel');
  panel.id = panelId;
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.setAttribute('aria-labelledby', 'dcl-assistant-title');
  const header = element('div', 'dcl-assistant-header');
  const brand = element('span', 'dcl-assistant-brand');
  const mark = document.querySelector('.dcl-brand svg')?.cloneNode(true) as SVGElement | undefined;
  if (mark) {
    mark.setAttribute('width', '18');
    mark.setAttribute('height', '18');
    mark.setAttribute('aria-hidden', 'true');
    brand.append(mark);
  }
  const title = element('h2', '', copy.title);
  title.id = 'dcl-assistant-title';
  brand.append(title);
  const reset = control(copy.resetLabel, icon('rotate-ccw'));
  reset.hidden = true;
  const dismiss = control(copy.closeLabel, icon('x'));
  const actions = element('div', 'dcl-assistant-actions');
  actions.append(reset, dismiss);
  header.append(brand, actions);

  const notice = element('p', 'dcl-assistant-notice', copy.platformNotice);
  const body = element('div', 'dcl-assistant-body');
  const thread = element('div', 'dcl-assistant-thread');
  thread.setAttribute('role', 'log');
  thread.setAttribute('aria-live', 'polite');
  thread.setAttribute('aria-relevant', 'additions text');
  const presetsToggle = control(copy.showPresetsLabel);
  presetsToggle.classList.add('dcl-assistant-preset-toggle');
  presetsToggle.hidden = true;
  presetsToggle.setAttribute('aria-controls', 'dcl-assistant-presets');
  const presets = element('div', 'dcl-assistant-presets');
  presets.id = 'dcl-assistant-presets';
  const welcome = element('p', '', copy.welcome);
  const tabs = element('div', 'dcl-assistant-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', copy.showPresetsLabel);
  const prompts = element('div', 'dcl-assistant-prompts');
  prompts.id = 'dcl-assistant-prompts';
  prompts.setAttribute('role', 'tabpanel');
  presets.append(welcome, tabs, prompts);
  body.append(thread, presetsToggle, presets);

  const form = element('form', 'dcl-assistant-form');
  const label = element('label', 'dcl-assistant-sr', copy.placeholder);
  const input = element('input');
  input.id = 'dcl-assistant-input';
  label.htmlFor = input.id;
  input.type = 'text';
  input.placeholder = copy.placeholder;
  input.maxLength = ASSISTANT_CONFIG.maxMessageChars;
  input.autocomplete = 'off';
  const submit = control(copy.sendLabel, icon('send'));
  submit.type = 'submit';
  submit.disabled = true;
  form.append(label, input, submit);
  panel.append(header, notice, body, form);
  root.append(style, trigger, backdrop, panel);
  document.body.append(root);

  let messages: AssistantMessage[] = [];
  let active: AssistantCategoryId | 'all' = 'all';
  let expanded = false;
  let busy = false;

  function setOpen(open: boolean) {
    trigger.setAttribute('aria-expanded', String(open));
    trigger.hidden = open;
    panel.hidden = !open;
    backdrop.hidden = !open;
    if (open) input.focus({ preventScroll: true });
    else trigger.focus({ preventScroll: true });
  }
  function suggestionButton(suggestion: AssistantSuggestion) {
    const button = control(suggestion.label);
    button.classList.add('dcl-assistant-prompt');
    button.addEventListener('click', () => void send(suggestion.prompt));
    return button;
  }
  function updatePresets() {
    const hasMessages = messages.length > 0;
    reset.hidden = !hasMessages;
    welcome.hidden = hasMessages;
    presetsToggle.hidden = !hasMessages;
    presetsToggle.setAttribute('aria-expanded', String(expanded));
    presets.hidden = hasMessages && !expanded;
    for (const [index, tab] of tabButtons.entries()) {
      const selected = categories[index].id === active;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected) prompts.setAttribute('aria-labelledby', tab.id);
    }
    prompts.replaceChildren(...getPresetSuggestionsByCategory(locale, active === 'all' ? undefined : active).map(suggestionButton));
  }
  const tabButtons = categories.map((item, index) => {
    const tab = control(item.label);
    tab.id = 'dcl-assistant-tab-' + item.id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', prompts.id);
    tab.addEventListener('click', () => { active = item.id; updatePresets(); });
    tab.addEventListener('keydown', (event) => {
      const length = categories.length;
      const next = ({ ArrowRight: (index + 1) % length, ArrowLeft: (index + length - 1) % length, Home: 0, End: length - 1 } as Record<string, number>)[event.key];
      if (next === undefined) return;
      event.preventDefault();
      active = categories[next].id;
      updatePresets();
      tabButtons[next].focus();
    });
    return tab;
  });
  tabs.append(...tabButtons);

  function appendMessage(message: AssistantMessage, suggestions: AssistantSuggestion[] = []) {
    const user = message.role === 'user';
    const entry = element('div', 'dcl-assistant-entry' + (user ? ' is-user' : ''));
    const bubble = element('div', 'dcl-assistant-message');
    if (user) bubble.textContent = message.content;
    else renderReply(bubble, message.content);
    entry.append(element('div', 'dcl-assistant-byline', user ? copy.userLabel : copy.assistantLabel), bubble);
    if (suggestions.length) {
      const followUp = element('div', 'dcl-assistant-followup');
      followUp.append(element('span', '', copy.followUpHeading), ...suggestions.map(suggestionButton));
      entry.append(followUp);
    }
    thread.append(entry);
  }

  async function send(raw: string) {
    const content = raw.trim();
    if (!content || busy) return;
    busy = true;
    const message = { role: 'user' as const, content };
    messages.push(message);
    appendMessage(message);
    input.value = '';
    submit.disabled = true;
    expanded = false;
    updatePresets();
    try {
      const reply = await generate(messages, context);
      const response = { role: 'assistant' as const, content: reply.text };
      messages.push(response);
      appendMessage(response, reply.followUpSuggestions);
    } catch (error) {
      console.error('DataCivicLab assistant:', error);
      appendMessage({ role: 'assistant', content: copy.notFoundMessage });
    } finally {
      busy = false;
      if (!panel.hidden) {
        body.scrollTop = body.scrollHeight;
        input.focus({ preventScroll: true });
      }
    }
  }
  trigger.addEventListener('click', () => setOpen(true));
  dismiss.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (event) => {
    if (!panel.hidden && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }, true);
  input.addEventListener('input', () => { submit.disabled = busy || !input.value.trim(); });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void send(input.value);
  });
  reset.addEventListener('click', () => {
    if (busy) return;
    messages = [];
    active = 'all';
    expanded = false;
    thread.replaceChildren();
    input.value = '';
    submit.disabled = true;
    updatePresets();
    input.focus();
  });
  presetsToggle.addEventListener('click', () => { expanded = !expanded; updatePresets(); });
  updatePresets();
}
mountAssistant();
