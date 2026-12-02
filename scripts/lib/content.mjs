/**
 * content.mjs — trasformazione sicura di Markdown esterno in pagine Observable Framework.
 *
 * Il contenuto arriva da repository e percorsi autorizzati (catalog/content-sources.json)
 * ed è trattato come NON fidato: Observable Framework esegue i blocchi ```js e le
 * espressioni ${...} nel Markdown, quindi un file remoto non può essere copiato così com'è.
 *
 * Funzioni pure, senza I/O: testate in tests/content.test.mjs.
 */

// Linguaggi dei blocchi di codice che restano blocchi di sola visualizzazione.
// Tutto il resto (js, jsx, ts, tsx, sql, tex, dot, mermaid, ...) viene ridotto a testo:
// in Observable Framework alcuni di questi vengono eseguiti o interpretati.
const SAFE_FENCE_LANGS = new Set([
  "bash", "sh", "shell", "console", "powershell", "ps1", "cmd",
  "yaml", "yml", "json", "toml", "ini", "diff", "text", "txt", "plaintext",
  "markdown", "md", "python", "py", "html", "xml", "css", "dockerfile", "makefile",
]);

const BLOCK_TAGS = [
  "script", "style", "iframe", "object", "embed", "form", "link", "meta", "base", "svg", "math",
];

/**
 * Modello di minaccia (sintesi). Il contenuto e' di repository dell'organizzazione ma
 * resta NON fidato. La difesa primaria e' l'allowlist di sorgenti e percorsi
 * (SAFE_REPO / SAFE_PATH in build_docs.mjs) e la neutralizzazione di ```js e ${...},
 * che Observable Framework eseguirebbe. Il sanitizer e' una seconda barriera:
 * decodifica le entita' numeriche (e &colon; &Tab; &NewLine;) PRIMA dei controlli, cosi'
 * `&#106;avascript:` non aggira il filtro degli schemi, e rimuove i tag attivi
 * (script, iframe, svg, ...). Non e' un sanitizer HTML generico.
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

/** Riduce a testo i blocchi di codice con linguaggio non in allowlist. */
export function neutralizeFences(body) {
  let fence = null;
  return body
    .split("\n")
    .map((line) => {
      if (fence) {
        const close = line.match(/^\s*(`{3,}|~{3,})\s*$/);
        if (close && close[1][0] === fence.marker && close[1].length >= fence.size) fence = null;
        return line;
      }
      const open = line.match(/^(\s*)(`{3,}|~{3,})\s*([^\s`{]*)(.*)$/);
      if (!open) return line;
      fence = { marker: open[2][0], size: open[2].length };
      const lang = open[3].toLowerCase();
      if (!lang || SAFE_FENCE_LANGS.has(lang)) return `${open[1]}${open[2]}${open[3]}`;
      return `${open[1]}${open[2]}text`;
    })
    .join("\n");
}

/** Filtri sul contenuto attivo; applicati fuori dal codice inline. */
function filterActive(segment) {
  let t = segment.replace(/<!--[\s\S]*?-->/g, "");
    for (const tag of BLOCK_TAGS) {
      t = t.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, "gi"), "");
      t = t.replace(new RegExp(`<${tag}\\b[^>]*/?>`, "gi"), "");
    }
    t = t.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    // Decodifica e normalizzazione servono SOLO a riconoscere un bersaglio pericoloso:
    // il testo sicuro resta com'e' (entita' legittime ed esempi di codice non cambiano).
    // Link Markdown inline, link di riferimento e autolink.
    t = t.replace(/\]\(\s*([^)]*)\)/g, (m, target) => (isDangerousTarget(target) ? "](#)" : m));
    t = t.replace(/^(\s*\[[^\]]+\]:\s*)(\S+)/gm, (m, pre, target) => (isDangerousTarget(target) ? `${pre}#` : m));
    t = t.replace(/<([^<>\s][^<>]*)>/g, (m, inner) => (isDangerousTarget(inner) && /:/.test(inner) && !/\s/.test(inner) ? "" : m));
    // Attributi HTML URL: con virgolette doppie, singole o senza.
    t = t.replace(
      /\b(href|src|xlink:href|action|formaction|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi,
      (m, name, dq, sq, bare) => (isDangerousTarget(dq ?? sq ?? bare ?? "") ? `${name}="#"` : m)
    );
  return t;
}

/** Applica fn solo fuori dai code span inline: gli esempi restano come scritti. */
function outsideInlineCode(text, fn) {
  return text
    .split(/(`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : fn(part)))
    .join("");
}

/** Rimuove HTML attivo e schemi URL pericolosi; scrive `${` in forma non valutabile. */
export function sanitizeMarkdown(body) {
  const sanitized = outsideFences(body, (chunk) => {
    let t = outsideInlineCode(chunk, filterActive);
    // Le espressioni ${...} sono valutate da Observable Framework: restano testo.
    t = t.replace(/\$\{/g, "&#36;{");
    return t;
  });
  return neutralizeFences(sanitized);
}

/**
 * Riscrive i link relativi.
 *  - link ad altre pagine ospitate → percorso della nuova piattaforma (linkMap)
 *  - altri link relativi → URL assoluto sul repository di origine (mai link rotti)
 *  - immagini relative → URL raw del repository di origine, o nota testuale se mancante
 * Restituisce { text, warnings }.
 */
export function rewriteLinks(
  body,
  { sourcePath, repo, ref, linkMap = {}, pageByPath = {}, hasFile = () => true }
) {
  const warnings = [];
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
      if (!bang && linkMap[key]) return `[${label}](${linkMap[key]}${hash}${title})`;
      const project = !bang && key.match(/^\/progetti\/([a-z0-9-]+)\/$/);
      if (project) return `[${label}](/progetti/${project[1]}${hash}${title})`;
      const rel = resolveRel(href.replace(/[?#].*$/, ""));
      if (!bang && pageByPath[rel]) return `[${label}](${pageByPath[rel]}${hash}${title})`;
      if (bang) {
        if (!hasFile(rel)) {
          warnings.push(`immagine mancante: ${rel}`);
          return label ? `_(immagine non disponibile: ${label})_` : "_(immagine non disponibile)_";
        }
        return `![${label}](https://raw.githubusercontent.com/${repo}/${ref}/${rel}${title})`;
      }
      if (!hasFile(rel)) warnings.push(`link a file non trovato: ${rel}`);
      return `[${label}](https://github.com/${repo}/blob/${ref}/${rel}${hash}${title})`;
    })
  );
  return { text, warnings };
}

/** Blocco di attribuzione mostrato in coda a ogni pagina renderizzata. */
export function attributionBlock({ repo, ref, path, license }) {
  const url = `https://github.com/${repo}/blob/${ref}/${path}`;
  const lic = license ? ` Licenza: <a href="${license.url}">${license.label}</a>.` : "";
  return `\n\n---\n\n<p class="dcl-attribution"><small>Fonte: <a href="${url}">${repo}/${path}</a>.${lic} Il contenuto è mostrato come nel repository di origine, con i link adattati alla nuova piattaforma.</small></p>\n`;
}

const yamlString = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Assembla la pagina Observable Framework a partire da un file sorgente. */
export function renderPage({ raw, source, linkMap, pageByPath, hasFile, license }) {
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
  });
  const hasH1 = /^#\s+/m.test(text);
  const head = description
    ? `head: ${yamlString(`<meta name="description" content="${description.replace(/"/g, "&quot;")}">`)}\n`
    : "";
  const page =
    `---\ntitle: ${yamlString(title)}\n${head}toc: true\n---\n\n${hasH1 ? "" : `# ${title}\n\n`}${text.trim()}${attributionBlock({ repo: source.repo, ref: source.ref, path: source.path, license })}`;
  return { page, title, description, warnings };
}
