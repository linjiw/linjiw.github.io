const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (...parts) => parts.filter(Boolean).join(' ');
export function linkHTML({ label, href }) {
  const away = /^https?:/.test(href) && !href.startsWith('https://linjiw.github.io');
  return `<a href="${esc(href)}"${away ? ' target="_blank" rel="noopener"' : ''}>${esc(label)}</a>`;
}
export const linksHTML = (links) => links.length ? `<ul class="links">${links.map((l) => `<li>${linkHTML(l)}</li>`).join('')}</ul>` : '';
const bar = (cls, share) => `<i class="${cls}" style="--share:${share}"></i>`;
function pairHTML(p, bars) {
  const ours = `<b class="ours">${esc(p.ours)}</b>`, base = `<span class="base">${esc(p.base)}</span>`;
  const [a, b] = p.rising ? [base, ours] : [ours, base];
  const drawn = !p.share ? '' : p.rising ? bar('base', p.share[1]) + bar('ours', p.share[0]) : bar('ours', p.share[0]) + bar('base', p.share[1]);
  return `<li><span class="say">${words(p.before && `<span class="when">${esc(p.before)}</span>`, a, esc(p.word), b, p.after && esc(p.after))}</span>`
    + `${bars && drawn ? `<span class="bars" aria-hidden="true">${drawn}</span>` : ''}</li>`;
}
function factsHTML(facts, bars) {
  return facts.map((f) => f.pairs
    ? `<div class="fact"><p class="fact-label">${esc(f.label)}</p><ul class="pairs">${f.pairs.map((p) => pairHTML(p, bars)).join('')}</ul></div>`
    : `<p class="fact line">${f.label ? `<b>${esc(f.label)}</b> ` : ''}${esc(f.text)}</p>`).join('');
}
const body = (s, bars) => `${s.status ? `<p class="status">${esc(s.status)}</p>` : ''}${s.lead ? `<p class="lead">${esc(s.lead)}</p>` : ''}` + factsHTML(s.facts, bars);
const noteHTML = (s) => (s.note ? `<p class="note">${esc(s.note)}</p>` : '');
const lines = (s) => esc(s).replace(/([.?!]) (?=[A-Z])/g, '$1 <br>');
export const labelHTML = (s) => `${s.name === s.title ? '' : `<p class="name">${esc(s.name)}</p>`}<p class="title" role="heading" aria-level="2">${esc(s.title)}</p>${body(s, false)}${linksHTML(s.links)}${noteHTML(s)}`;
const intro = (p) => `<p class="status now">${esc(p.now)}</p><p class="lead">${esc(p.summary)}</p><p class="more">${esc(p.more)}</p>`;
export const idleHTML = (p) => `<p class="title" role="heading" aria-level="2">${lines(p.tagline)}</p><p class="status role">${esc(p.role)}</p>${intro(p)}${linksHTML(p.reach)}`;
export const stopHTML = (s, i) => `<li><a href="#${s.id}" data-id="${s.id}"><span class="n">${i + 1}</span>${esc(s.short)}</a></li>`;
export const sectionHTML = (s, i) => `<section class="station" id="${s.id}" aria-labelledby="${s.id}-title">
  <p class="tab"><span class="n">${i + 1}</span>${esc(s.short)}</p>
  <div class="text">
    <h2 id="${s.id}-title">${esc(s.title)}</h2>
    ${body(s, true)}
    ${linksHTML(s.links)}
    <button type="button" class="send" data-id="${s.id}" aria-label="Send the robot there: ${esc(s.name)}" hidden>Send the robot there</button>
  </div>
</section>`;
export const letterheadHTML = (p) => `<p class="tagline">${lines(p.tagline)}</p>
<p class="role">${esc(p.role)}</p>
<p class="now">${esc(p.now)}</p>
<p class="summary">${esc(p.summary)}</p>
<p class="summary">${esc(p.more)}</p>`;
