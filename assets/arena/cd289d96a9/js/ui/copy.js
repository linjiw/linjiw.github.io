const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (...parts) => parts.filter(Boolean).join(' ');
export function linkHTML({ label, href }) {
  const away = /^https?:/.test(href) && !href.startsWith('https://linjiw.github.io');
  return `<a href="${esc(href)}"${away ? ' target="_blank" rel="noopener"' : ''}>${esc(label)}</a>`;
}
export const linksHTML = (links) => links.length ? `<ul class="links">${links.map((l) => `<li>${linkHTML(l)}</li>`).join('')}</ul>` : '';
function pairHTML(p) {
  const ours = `<b class="ours">${esc(p.ours)}</b>`, base = `<span class="base">${esc(p.base)}</span>`, [a, b] = p.rising ? [base, ours] : [ours, base];
  return `<li><span class="say">${words(p.before && `<span class="when">${esc(p.before)}</span>`, a, esc(p.word), b, p.after && esc(p.after))}</span></li>`;
}
const factsHTML = (facts) => facts.map((f) => (f.pairs
  ? `<div class="fact"><p class="fact-label">${esc(f.label)}</p><ul class="pairs">${f.pairs.map(pairHTML).join('')}</ul></div>`
  : `<p class="fact line">${f.label ? `<b>${esc(f.label)}</b> ` : ''}${esc(f.text)}</p>`)).join('');
export const bodyHTML = (s) => `${s.status ? `<p class="status">${esc(s.status)}</p>` : ''}${s.lead ? `<p class="lead">${esc(s.lead)}</p>` : ''}${factsHTML(s.facts)}`;
const noteHTML = (s) => (s.note ? `<p class="note">${esc(s.note)}</p>` : '');
export const labelHTML = (s) => `${s.name === s.title ? '' : `<p class="name">${esc(s.name)}</p>`}<p class="title" role="heading" aria-level="2">${esc(s.title)}</p>${bodyHTML(s)}${linksHTML(s.links)}${noteHTML(s)}`;
export const stopHTML = (s, i) => `<li><a href="#${s.id}" data-id="${s.id}"><span class="n">${i + 1}</span>${esc(s.short)}</a></li>`;
