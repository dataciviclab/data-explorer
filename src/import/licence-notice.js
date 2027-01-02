/**
 * licence-notice.js — avviso sulla licenza chiudibile (FU-BANNER-LICENZA).
 *
 * Unica implementazione per la cornice delle dashboard e delle schede
 * (`scripts/shell.mjs`) e per la pagina del dataset (`pages/dataset-page.js`).
 *
 * La chiusura si ricorda nel browser (`localStorage`) per dataset e licenza,
 * uguale in italiano e in inglese: se cambia la licenza, o il suo stato, l'avviso torna.
 * Lo stato resta sempre nella scheda metadati. Senza JavaScript il pulsante è
 * nascosto e l'avviso resta visibile; senza memoria del browser la chiusura vale
 * solo per la pagina aperta.
 */
import { icon } from "./icons.js";
import { dict } from "./i18n/strings.js";

export const NOTICE_STORE = "dcl-licence-notice";

/**
 * Attributi dell'avviso. `licence`: la licenza dichiarata nella scheda, o vuota.
 * Maiuscole, spazi e punteggiatura non contano; senza licenza la chiave è una sola.
 */
export const noticeAttrs = (slug, licence) => {
  const nome = String(licence ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9+]+/g, "-").replace(/^-|-$/g, "");
  return ` data-dcl-licence="${slug}:${licence ? `declared-${nome}` : "undeclared"}"`;
};

/** Pulsante di chiusura: lo mostra lo script, che gli dà la funzione. */
export const noticeClose = (locale = "it") =>
  `<button type="button" class="dcl-notice-close" data-dcl-notice-close aria-label="${dict(locale).datasetFrame.closeNotice}" hidden>${icon("x")}</button>`;

/**
 * Per l'`head`: nasconde gli avvisi già chiusi prima che la pagina si disegni.
 * Le chiavi lette dal browser entrano in un selettore: solo quelle ben formate.
 */
export const NOTICE_HEAD_SCRIPT = `<script>(function(){try{var v=JSON.parse(localStorage.getItem("${NOTICE_STORE}")||"{}"),r=Object.keys(v).map(function(k){return k+":"+v[k]}).filter(function(k){return /^[a-z0-9_-]+:(undeclared|declared-[a-z0-9+-]*)$/.test(k)}).map(function(k){return '[data-dcl-licence="'+k+'"]'});if(r.length){var s=document.createElement("style");s.textContent=r.join(",")+"{display:none!important}";document.head.appendChild(s)}}catch(e){}})();</script>`;

/**
 * Nello script della shell, dopo `focusTopTarget`: collega i pulsanti. Alla
 * chiusura il focus va al titolo della pagina, che precede l'avviso.
 */
export const NOTICE_SHELL_CODE = `qa("[data-dcl-licence]").forEach(function(n){var b=q("[data-dcl-notice-close]",n);if(!b)return;b.hidden=false;b.addEventListener("click",function(){
  var k=n.getAttribute("data-dcl-licence").split(":");
  try{var v={};try{v=JSON.parse(localStorage.getItem("${NOTICE_STORE}"))||{}}catch(e){}v[k[0]]=k[1];localStorage.setItem("${NOTICE_STORE}",JSON.stringify(v))}catch(e){}
  n.hidden=true;n.style.display="none";
  qa("h1").some(function(h){return usableTopHeading(h)&&focusTopTarget(h)});
})});`;
