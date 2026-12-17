/**
 * content.mjs — trasformazione sicura di Markdown esterno in pagine Observable Framework.
 *
 * Il contenuto arriva da repository e percorsi autorizzati (catalog/content-sources.json)
 * ed è trattato come NON fidato: Observable Framework esegue i blocchi ```js e le
 * espressioni ${...} nel Markdown, quindi un file remoto non può essere copiato così com'è.
 *
 * Funzioni pure, senza I/O: testate in tests/content.test.mjs.
 */
import MarkdownIt from "markdown-it";
import { HTML_TAG_RE } from "markdown-it/lib/common/html_re.mjs";
import { Tokenizer, TokenizerMode } from "parse5";
import { counterpartHref } from "../../src/import/i18n/routes.js";
import { italianMarker } from "../../src/import/i18n/strings.js";
import { TEXT as DOC_TEXT } from "../../src/import/pages/documentation.js";

/**
 * Modello di minaccia (sintesi). Il contenuto e' di repository dell'organizzazione ma
 * resta NON fidato. La difesa primaria e' l'allowlist di sorgenti e percorsi
 * (SAFE_REPO / SAFE_PATH in build_docs.mjs). Il sanitizer e' la seconda barriera e
 * lavora sulla struttura, non su espressioni regolari:
 *  - markdown-it (lo stesso parser di Observable Framework) divide il documento in
 *    blocchi: il codice recintato o indentato non viene mai toccato, salvo ridurre a
 *    `text` il linguaggio dei blocchi che Observable eseguirebbe;
 *  - nel testo Markdown i code span vengono mascherati con la stessa precedenza di
 *    markdown-it (escape, autolink e tag HTML prima dei backtick);
 *  - il tokenizer HTML5 di parse5 legge l'HTML come lo legge il browser (commenti,
 *    RAWTEXT/RCDATA, virgolette, entita'): i tag attivi vengono rimossi, gli attributi
 *    on*, srcdoc e gli URL pericolosi eliminati o sostituiti con "#";
 *  - `${` fuori dal codice diventa `&#36;{`, che Observable non valuta;
 *  - renderPage verifica infine l'HTML renderizzato e rifiuta la pagina (fail closed)
 *    se vi trova ancora contenuto attivo.
 * Le modifiche sono puntuali: testo, entita' legittime ed esempi di codice restano
 * come scritti.
 */
const NAMED_ENTITIES = { colon: ":", tab: "\t", newline: "\n", nbsp: " " };

/** Decodifica le entita' che servono a nascondere schemi URL o tag. */
export function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]{1,6});?/gi, (m, h) => safeCodePoint(parseInt(h, 16), m))
    .replace(/&#(\d{1,7});?/g, (m, d) => safeCodePoint(parseInt(d, 10), m))
    .replace(/&(colon|tab|newline|nbsp);/gi, (m, n) => NAMED_ENTITIES[n.toLowerCase()]);
}

function safeCodePoint(cp, original) {
  if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return original;
  try {
    return String.fromCodePoint(cp);
  } catch {
    return original;
  }
}

/** Schema URL pericoloso, tollerando spazi/controlli tra le lettere (java\tscript:). */
const GAP = "[\\s\\u0000-\\u001f]*";
const DANGEROUS_SCHEME = ["javascript", "vbscript", "data"]
  .map((s) => s.split("").join(GAP))
  .join("|");

/** Vero se, decodificate le entita' e rimossi spazi/controlli, il bersaglio e' uno schema pericoloso. */
export function isDangerousTarget(target) {
  const decoded = decodeEntities(String(target)).replace(/^[\s\u0000-\u001f]+/, "");
  return new RegExp(`^(?:${DANGEROUS_SCHEME})${GAP}:`, "i").test(decoded);
}
/** Separa il frontmatter YAML (sottoinsieme chiave: valore) dal corpo. */
export function parseFrontmatter(raw) {
  const text = (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { data: {}, body: text };
  const data = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    data[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return { data, body: text.slice(m[0].length) };
}

/** Applica `fn` solo fuori dai blocchi di codice recintati (``` o ~~~). */
function outsideFences(body, fn) {
  const lines = body.split("\n");
  const out = [];
  let buffer = [];
  let fence = null;
  const flush = () => {
    if (buffer.length) out.push(fn(buffer.join("\n")));
    buffer = [];
  };
  for (const line of lines) {
    const open = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (!fence && open) {
      flush();
      fence = { marker: open[2][0], size: open[2].length };
      out.push(line);
    } else if (fence) {
      const close = line.match(/^\s*(`{3,}|~{3,})\s*$/);
      out.push(line);
      if (close && close[1][0] === fence.marker && close[1].length >= fence.size) fence = null;
    } else {
      buffer.push(line);
    }
  }
  flush();
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// Sanitizer strutturale
// ---------------------------------------------------------------------------

// Linguaggi dei blocchi di codice che restano blocchi di sola visualizzazione.
// Tutto il resto (js, jsx, ts, tsx, sql, tex, dot, mermaid, html, ...) viene ridotto a
// testo: in Observable Framework alcuni di questi vengono eseguiti o interpretati.
const SAFE_FENCE_LANGS = new Set([
  "bash", "sh", "shell", "console", "powershell", "ps1", "cmd",
  "yaml", "yml", "json", "toml", "ini", "diff", "text", "txt", "plaintext",
  "markdown", "md", "python", "py", "xml", "css", "dockerfile", "makefile",
]);

// Elementi rimossi con tutto il loro contenuto.
const BLOCKED_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "form", "link", "meta", "base", "svg", "math",
  "frame", "frameset", "applet", "noscript", "textarea", "title", "xmp", "noembed", "noframes",
  "plaintext", "template",
]);
// Elementi bloccati senza chiusura: si rimuove solo il tag.
const VOID_BLOCKED = new Set(["link", "meta", "base", "embed", "frame"]);
// Stato del tokenizer dopo il tag di apertura, come nel browser.
const RAW_STATE = {
  script: "SCRIPT_DATA",
  style: "RAWTEXT", iframe: "RAWTEXT", xmp: "RAWTEXT", noembed: "RAWTEXT", noframes: "RAWTEXT", noscript: "RAWTEXT",
  textarea: "RCDATA", title: "RCDATA",
  plaintext: "PLAINTEXT",
};
const URL_ATTRS = new Set([
  "href", "src", "xlink:href", "action", "formaction", "poster", "data", "background",
  "lowsrc", "dynsrc", "cite", "longdesc", "ping", "manifest",
]);
const ATTR_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/;
const AUTOLINK_RE = /^<([a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^<>\x00-\x20]*)>/;
const EMAIL_RE =
  /^<[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*>/;

const md = MarkdownIt({ html: true, linkify: true });
const { parseLinkDestination, parseLinkTitle } = md.helpers;

/** Tokenizza `text` come il browser (parse5) e restituisce tag, commenti e doctype con gli offset. */
function scanHtml(text) {
  const tokens = [];
  let maxEnd = 0;
  const seen = (t) => {
    if (t.location && t.location.endOffset > maxEnd) maxEnd = t.location.endOffset;
  };
  const tokenizer = new Tokenizer(
    { sourceCodeLocationInfo: true },
    {
      onStartTag(t) {
        seen(t);
        tokens.push({ kind: "start", t });
        const state = RAW_STATE[t.tagName];
        if (state) tokenizer.state = TokenizerMode[state];
      },
      onEndTag(t) { seen(t); tokens.push({ kind: "end", t }); },
      onComment(t) { seen(t); tokens.push({ kind: "comment", t }); },
      onDoctype(t) { seen(t); tokens.push({ kind: "doctype", t }); },
      onCharacter: seen,
      onNullCharacter: seen,
      onWhitespaceCharacter: seen,
      onEof() {},
      onParseError() {},
    }
  );
  tokenizer.write(text, true);
  return { tokens, maxEnd };
}

const escAttr = (v) =>
  v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\$\{/g, "&#36;{");

/** Attributi ripuliti, o null se il tag e' gia' sicuro. */
function cleanAttrs(attrs) {
  let changed = false;
  const out = [];
  for (const a of attrs) {
    const name = a.name.toLowerCase();
    if (!ATTR_NAME.test(a.name) || name.startsWith("on") || name === "srcdoc") {
      changed = true;
    } else if (URL_ATTRS.has(name) && isDangerousTarget(a.value)) {
      changed = true;
      out.push({ name: a.name, value: "#" });
    } else {
      out.push(a);
    }
  }
  return changed ? out : null;
}

/** Modifiche dettate dalla lettura HTML di un segmento (offset relativi al segmento). */
function htmlEdits(text, { isBlock }) {
  const { tokens, maxEnd } = scanHtml(text);
  const edits = [];
  const tagRanges = [];
  const loc = (t) => [t.location.startOffset, Math.min(t.location.endOffset ?? text.length, text.length)];
  for (let i = 0; i < tokens.length; i++) {
    const { kind, t } = tokens[i];
    const [start, end] = loc(t);
    if (kind === "comment" || kind === "doctype") {
      edits.push({ start, end, text: "" });
      continue;
    }
    tagRanges.push([start, end]);
    if (BLOCKED_TAGS.has(t.tagName)) {
      if (kind === "end" || VOID_BLOCKED.has(t.tagName)) {
        edits.push({ start, end, text: "" });
        continue;
      }
      // Rimuove fino alla chiusura corrispondente (o alla fine del segmento).
      let depth = 1;
      let stop = text.length;
      let j = i + 1;
      for (; j < tokens.length; j++) {
        const o = tokens[j];
        if (o.kind === "comment" || o.kind === "doctype" || o.t.tagName !== t.tagName) continue;
        depth += o.kind === "start" ? 1 : -1;
        if (depth === 0) {
          stop = loc(o.t)[1];
          break;
        }
      }
      edits.push({ start, end: stop, text: "" });
      i = j;
      continue;
    }
    if (kind === "end") {
      if (t.attrs && t.attrs.length) edits.push({ start, end, text: `</${t.tagName}>` });
      continue;
    }
    const attrs = cleanAttrs(t.attrs);
    if (attrs) {
      const rebuilt = attrs.map((a) => ` ${a.name}="${escAttr(a.value)}"`).join("");
      edits.push({ start, end, text: `<${t.tagName}${rebuilt}${t.selfClosing ? " /" : ""}>` });
    }
  }
  // Blocco HTML che termina dentro un tag o un attributo: il resto verrebbe fuso col
  // contenuto successivo dal browser, quindi si elimina.
  if (isBlock && maxEnd < text.length && text.slice(maxEnd).trim()) {
    edits.push({ start: maxEnd, end: text.length, text: "" });
  }
  return { edits, tagRanges };
}

const skipSpace = (s, p, max) => {
  while (p < max && /[ \t\n]/.test(s[p])) p++;
  return p;
};

/** Salta destinazione e titolo di un link, come fa markdown-it. */
function skipLinkTail(s, p, max) {
  const dest = parseLinkDestination(s, skipSpace(s, p, max), max);
  if (!dest.ok) return p;
  const after = skipSpace(s, dest.pos, max);
  const title = parseLinkTitle(s, after, max);
  return title.ok ? title.pos : dest.pos;
}

/** Code span e autolink in [from, to), con la precedenza delle regole inline di markdown-it. */
function inlineSpans(s, from, to, spans) {
  let i = from;
  while (i < to) {
    const c = s[i];
    if (c === "\\") {
      i += 2;
    } else if (c === "<") {
      const rest = s.slice(i, to);
      const auto = AUTOLINK_RE.exec(rest) || EMAIL_RE.exec(rest);
      const tag = !auto && HTML_TAG_RE.exec(rest);
      if (auto) spans.push({ start: i, end: i + auto[0].length, kind: "autolink", target: auto[1] });
      i += auto ? auto[0].length : tag ? tag[0].length : 1;
    } else if (c === "]" && s[i + 1] === "(") {
      i = Math.max(i + 2, skipLinkTail(s, i + 2, to));
    } else if (c === "`") {
      let j = i;
      while (j < to && s[j] === "`") j++;
      let k = j;
      let close = -1;
      while (k < to) {
        if (s[k] !== "`") {
          k++;
          continue;
        }
        let e = k;
        while (e < to && s[e] === "`") e++;
        if (e - k === j - i) {
          close = e;
          break;
        }
        k = e;
      }
      if (close < 0) {
        i = j;
      } else {
        spans.push({ start: i, end: close, kind: "code" });
        i = close;
      }
    } else {
      i++;
    }
  }
}

const mask = (s, spans, kinds) => {
  let out = s;
  for (const sp of spans) {
    if (kinds.includes(sp.kind)) out = out.slice(0, sp.start) + " ".repeat(sp.end - sp.start) + out.slice(sp.end);
  }
  return out;
};

/** Modifiche per `${`: nel testo Markdown `\${` diventa `&#36;{` (lo escape resta valido). */
function dollarEdits(s, tagRanges, markdown) {
  const edits = [];
  for (let i = s.indexOf("${"); i >= 0; i = s.indexOf("${", i + 1)) {
    let start = i;
    const inTag = tagRanges.some(([a, b]) => i >= a && i < b);
    if (markdown && !inTag) {
      let n = 0;
      while (i - n - 1 >= 0 && s[i - n - 1] === "\\") n++;
      if (n % 2) start = i - 1;
    }
    edits.push({ start, end: i + 1, text: "&#36;" });
  }
  return edits;
}

/** Modifiche per un segmento di testo Markdown (paragrafo, titolo, riga di tabella, ...). */
function markdownEdits(s, { table }) {
  const spans = [];
  if (table) {
    let from = 0;
    for (let i = 0; i <= s.length; i++) {
      if (i === s.length || (s[i] === "|" && s[i - 1] !== "\\")) {
        inlineSpans(s, from, i, spans);
        from = i + 1;
      }
    }
  } else {
    inlineSpans(s, 0, s.length, spans);
  }
  const noCode = mask(s, spans, ["code"]);
  const plain = mask(s, spans, ["code", "autolink"]);
  const edits = [];
  for (const sp of spans) {
    if (sp.kind === "autolink" && isDangerousTarget(sp.target)) edits.push({ start: sp.start, end: sp.end, text: "" });
  }
  const html = htmlEdits(plain, { isBlock: false });
  edits.push(...html.edits);
  // Destinazioni di link inline `](...)` e di riferimento `]: ...`.
  for (const m of plain.matchAll(/\]\(|\]:/g)) {
    const p = skipSpace(plain, m.index + 2, plain.length);
    const res = parseLinkDestination(plain, p, plain.length);
    if (!res.ok || res.pos <= p) continue;
    const raw = plain.slice(p, res.pos).replace(/^<|>$/g, "");
    if (isDangerousTarget(raw) || isDangerousTarget(res.str)) edits.push({ start: p, end: res.pos, text: "#" });
  }
  edits.push(...dollarEdits(noCode, html.tagRanges, true));
  return edits;
}

/** Modifica del linguaggio di un blocco recintato: resta solo se in allowlist. */
function fenceEdit(src, tok, lineEnd) {
  const info = tok.info;
  if (!info) return null;
  const start = lineEnd - info.length;
  if (src.slice(start, lineEnd) !== info) throw new Error("posizione del linguaggio del blocco non coerente");
  const lang = info.trim().match(/^[^\s`{]*/)[0];
  if (SAFE_FENCE_LANGS.has(lang.toLowerCase())) {
    return info === lang ? null : { start, end: lineEnd, text: lang.toLowerCase() };
  }
  return { start, end: lineEnd, text: "text" };
}

/** Analizza il documento e restituisce le modifiche (offset assoluti). */
function analyze(src, { fencesOnly = false } = {}) {
  const tokens = md.parse(src, {});
  const lineStarts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") lineStarts.push(i + 1);
  const nLines = lineStarts.length;
  const at = (line) => (line < nLines ? lineStarts[line] : src.length);
  const lineEnd = (line) => (line + 1 < nLines ? lineStarts[line + 1] - 1 : src.length);

  const edits = [];
  // Proprietario di ogni riga: blocco di codice, blocco HTML, testo inline o riga di tabella.
  const owner = new Array(nLines).fill(null);
  const claim = (map, value) => {
    for (let l = map[0]; l < map[1] && l < nLines; l++) if (!owner[l]) owner[l] = value;
  };
  let id = 0;
  for (const tok of tokens) {
    if (!tok.map) continue;
    if (tok.type === "fence") {
      const e = fenceEdit(src, tok, lineEnd(tok.map[0]));
      if (e) edits.push(e);
      claim(tok.map, { kind: "code", id: id++ });
    } else if (tok.type === "code_block") {
      claim(tok.map, { kind: "code", id: id++ });
    } else if (tok.type === "html_block") {
      claim(tok.map, { kind: "html", id: id++ });
    } else if (tok.type === "table_open") {
      for (let l = tok.map[0]; l < tok.map[1]; l++) claim([l, l + 1], { kind: "table", id: id++ });
    } else if (tok.type === "inline") {
      claim(tok.map, { kind: "inline", id: id++ });
    }
  }
  if (fencesOnly) return edits;

  // Segmenti: righe consecutive con lo stesso proprietario; le righe libere
  // (definizioni di riferimento, separatori, righe vuote) formano segmenti Markdown.
  for (let l = 0; l < nLines; ) {
    const o = owner[l];
    let e = l + 1;
    while (e < nLines && (o ? owner[e] === o : !owner[e])) e++;
    const base = at(l);
    const text = src.slice(base, at(e));
    l = e;
    if (o && o.kind === "code") continue;
    const local =
      o && o.kind === "html"
        ? [...htmlEdits(text, { isBlock: true }).edits, ...dollarEdits(text, [], false)]
        : markdownEdits(text, { table: Boolean(o && o.kind === "table") });
    for (const x of local) edits.push({ start: x.start + base, end: x.end + base, text: x.text });
  }
  return edits;
}

/**
 * Applica modifiche non sovrapposte. Una modifica contenuta in un'altra e' superflua;
 * una sovrapposizione parziale viene rinviata al passaggio successivo del punto fisso.
 */
function applyEdits(text, edits) {
  const sorted = [...edits].sort((a, b) => a.start - b.start || b.end - a.end);
  let out = "";
  let pos = 0;
  for (const e of sorted) {
    if (e.start < pos) continue;
    out += text.slice(pos, e.start) + e.text;
    pos = e.end;
  }
  return out + text.slice(pos);
}

const normalize = (s) => String(s).replace(/\r\n?/g, "\n").replace(/\0/g, "�");

/** Riduce a testo i blocchi di codice con linguaggio non in allowlist. */
export function neutralizeFences(body) {
  const src = normalize(body);
  return applyEdits(src, analyze(src, { fencesOnly: true }));
}

/** Rimuove HTML attivo e schemi URL pericolosi; scrive `${` in forma non valutabile. */
export function sanitizeMarkdown(body) {
  let text = normalize(body);
  // Punto fisso: una rimozione puo' far emergere un nuovo tag (es. <<script>script>).
  for (let i = 0; i < 10; i++) {
    const edits = analyze(text);
    if (!edits.length) return text;
    text = applyEdits(text, edits);
  }
  throw new Error("sanitizer: il contenuto non converge");
}

/** Verifica finale (fail closed): l'HTML renderizzato non deve contenere contenuto attivo. */
function assertRenderedSafe(markdown) {
  if (analyze(markdown).length) throw new Error("contenuto non sicuro: la pagina non e' stabile al sanitizer");
  const { tokens } = scanHtml(md.render(markdown));
  for (const { kind, t } of tokens) {
    if (kind === "comment" || kind === "doctype") throw new Error("contenuto non sicuro: commento HTML nella pagina");
    if (kind !== "start") continue;
    if (BLOCKED_TAGS.has(t.tagName)) throw new Error(`contenuto non sicuro: <${t.tagName}>`);
    for (const a of t.attrs) {
      const name = a.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc" || (URL_ATTRS.has(name) && isDangerousTarget(a.value))) {
        throw new Error(`contenuto non sicuro: attributo ${name} su <${t.tagName}>`);
      }
    }
  }
}

/**
 * Riscrive i link relativi.
 *  - link ad altre pagine ospitate → percorso della nuova piattaforma (linkMap)
 *  - altri link relativi → URL assoluto sul repository di origine (mai link rotti)
 *  - immagini relative → URL raw del repository di origine, o nota testuale se mancante
 * In inglese (U-05 lotto 4) una pagina ospitata porta alla controparte inglese
 * se è tradotta (tabella delle rotte), altrimenti resta italiana con « · IT»;
 * « · IT» anche sui documenti Markdown del repository di origine (D-L4-9), non
 * sulle pagine dell'interfaccia GitHub.
 * Restituisce { text, warnings }.
 */
export function rewriteLinks(
  body,
  { sourcePath, repo, ref, linkMap = {}, pageByPath = {}, hasFile = () => true, locale = "it" }
) {
  const warnings = [];
  const en = locale === "en";
  const T = DOC_TEXT[en ? "en" : "it"];
  const escText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escHref = (s) => escText(s).replace(/"/g, "&quot;");
  // Link verso un contenuto italiano da una pagina inglese: HTML con lingua e marcatore.
  const italian = (label, href, title) => {
    const t = title ? ` title="${escHref(title.trim().slice(1, -1))}"` : "";
    return `<a href="${escHref(href)}" hreflang="it"${t}>${escText(label)}${italianMarker("en")}</a>`;
  };
  const site = (label, path, hash, title) => {
    if (!en) return `[${label}](${path}${hash}${title})`;
    const target = counterpartHref(path, "en");
    return target ? `[${label}](${target}${hash}${title})` : italian(label, `${path}${hash}`, title);
  };
  const baseDir = sourcePath.split("/").slice(0, -1);
  const resolveRel = (href) => {
    const parts = href.startsWith("/") ? [] : [...baseDir];
    for (const seg of href.replace(/^\//, "").split("/")) {
      if (seg === "." || seg === "") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts.join("/");
  };
  const isExternal = (h) => /^([a-z][a-z0-9+.-]*:|\/\/|#|mailto:)/i.test(h);
  const normalize = (h) => `${h.replace(/[?#].*$/, "").replace(/\/+$/, "")}/`;

  const text = outsideFences(body, (chunk) =>
    chunk.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g, (all, bang, label, href, title = "") => {
      if (isExternal(href)) return all;
      const hash = (href.match(/#.*$/) || [""])[0];
      const key = normalize(href);
      if (!bang && linkMap[key]) return site(label, linkMap[key], hash, title);
      const project = !bang && key.match(/^\/progetti\/([a-z0-9-]+)\/$/);
      if (project) return site(label, `/progetti/${project[1]}`, hash, title);
      const rel = resolveRel(href.replace(/[?#].*$/, ""));
      if (!bang && pageByPath[rel]) return site(label, pageByPath[rel], hash, title);
      if (bang) {
        if (!hasFile(rel)) {
          warnings.push(`immagine mancante: ${rel}`);
          return T.imageMissing(label);
        }
        return `![${label}](https://raw.githubusercontent.com/${repo}/${ref}/${rel}${title})`;
      }
      if (!hasFile(rel)) warnings.push(`link a file non trovato: ${rel}`);
      const blob = `https://github.com/${repo}/blob/${ref}/${rel}${hash}`;
      if (en && /\.md$/i.test(rel)) return italian(label, blob, title);
      return `[${label}](${blob}${title})`;
    })
  );
  return { text, warnings };
}

/**
 * Blocco di attribuzione mostrato in coda a ogni pagina renderizzata. In
 * inglese dichiara la traduzione e il commit dell'originale italiano (D-L4-6).
 */
export function attributionBlock({ repo, ref, path, license, locale = "it", commit = "" }) {
  const url = `https://github.com/${repo}/blob/${ref}/${path}`;
  const en = locale === "en";
  const body = DOC_TEXT[en ? "en" : "it"].attribution({
    url, label: `${repo}/${path}`, licence: license, commit: String(commit).slice(0, 7), marker: en ? italianMarker("en") : "",
  });
  return `\n\n---\n\n<p class="dcl-attribution"><small>${body}</small></p>\n`;
}

const yamlString = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Assembla la pagina Observable Framework a partire da un file sorgente. */
export function renderPage({ raw, source, linkMap, pageByPath, hasFile, license, locale = "it", commit = "" }) {
  const { data, body } = parseFrontmatter(raw);
  const h1 = body.match(/^#\s+(.+)$/m);
  const title = data.title || (h1 && h1[1].trim()) || source.title || source.slug;
  const description = data.description || source.description || "";
  const clean = sanitizeMarkdown(body);
  const { text, warnings } = rewriteLinks(clean, {
    sourcePath: source.path,
    repo: source.repo,
    ref: source.ref,
    linkMap,
    pageByPath,
    hasFile,
    locale,
  });
  const hasH1 = /^#\s+/m.test(text);
  // Il titolo puo' venire dal frontmatter: passa dal sanitizer come il resto del corpo.
  const content = sanitizeMarkdown(`${hasH1 ? "" : `# ${title}\n\n`}${text.trim()}`);
  const markdown = `${content}${attributionBlock({ repo: source.repo, ref: source.ref, path: source.path, license, locale, commit })}`;
  assertRenderedSafe(markdown);
  const head = description
    ? `head: ${yamlString(`<meta name="description" content="${description.replace(/"/g, "&quot;")}">`)}\n`
    : "";
  const page = `---\ntitle: ${yamlString(title)}\n${head}toc: true\n---\n\n${markdown}`;
  return { page, title, description, warnings };
}
