// PDC project: after a vote, a big paw print is stamped on the right side of the page.
// Tom (a) -> cat print; Jerry (b) -> dog print (Spike, Jerry's bodyguard).
// Called from index.html only on the page returned by the vote POST.  stampPrint('a' | 'b')

const PRINTS = {
  // cat: rounded three-lobed main pad + four oval toes, no claws
  a: { color: '#5d7396', svg: `
    <path d="M100 118c-22 0-44 14-52 34-6 14-2 30 12 34 12 4 22-4 40-4s28 8 40 4c14-4 18-20 12-34-8-20-30-34-52-34z"/>
    <ellipse cx="44" cy="92" rx="17" ry="22" transform="rotate(-28 44 92)"/>
    <ellipse cx="78" cy="62" rx="17" ry="23" transform="rotate(-8 78 62)"/>
    <ellipse cx="122" cy="62" rx="17" ry="23" transform="rotate(8 122 62)"/>
    <ellipse cx="156" cy="92" rx="17" ry="22" transform="rotate(28 156 92)"/>` },
  // dog: broader heart-shaped pad + four toes, each with a claw mark
  b: { color: '#c0703a', svg: `
    <path d="M100 112c-26 0-52 22-56 46-3 18 10 30 26 28 12-2 18-10 30-10s18 8 30 10c16 2 29-10 26-28-4-24-30-46-56-46z"/>
    <ellipse cx="42" cy="88" rx="18" ry="24" transform="rotate(-24 42 88)"/>
    <ellipse cx="78" cy="56" rx="18" ry="25" transform="rotate(-6 78 56)"/>
    <ellipse cx="122" cy="56" rx="18" ry="25" transform="rotate(6 122 56)"/>
    <ellipse cx="158" cy="88" rx="18" ry="24" transform="rotate(24 158 88)"/>
    <path d="M30 62l-6-16 12 10zM72 28l-3-17 10 14zM128 28l3-17-10 14zM170 62l6-16-12 10z"/>` },
};

const CSS = `
.paw-print{position:fixed;z-index:50;right:6vw;top:50%;width:min(34vw,300px);height:auto;pointer-events:none;
  opacity:0;transform:translateY(-50%) rotate(14deg) scale(1.6);filter:drop-shadow(0 6px 10px rgba(58,42,30,.25))}
.paw-print.go{animation:print-stamp 2.8s cubic-bezier(.2,.9,.3,1) both}
@keyframes print-stamp{
  0%{opacity:0;transform:translateY(-50%) rotate(14deg) scale(1.6)}
  12%{opacity:1;transform:translateY(-50%) rotate(14deg) scale(.94)}
  18%{transform:translateY(-50%) rotate(14deg) scale(1.03)}
  24%,72%{opacity:.95;transform:translateY(-50%) rotate(14deg) scale(1)}
  100%{opacity:0;transform:translateY(-50%) rotate(14deg) scale(1)}}
.print-dot{position:fixed;z-index:49;width:10px;height:10px;border-radius:50%;pointer-events:none;opacity:0}
.print-dot.go{animation:print-dot .7s ease-out both}
@keyframes print-dot{0%{opacity:.9;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.4)}}
.print-thump{animation:print-thump .3s linear}
@keyframes print-thump{0%,100%{transform:none}25%{transform:translate(-4px,2px)}50%{transform:translate(3px,-2px)}75%{transform:translate(-2px,1px)}}
@media (max-width:520px){.paw-print{right:4vw;width:44vw;top:78%}}
@media (prefers-reduced-motion:reduce){.paw-print.go{animation:print-fade 2.4s both}.print-thump{animation:none}
  @keyframes print-fade{0%,70%{opacity:.95;transform:translateY(-50%) rotate(14deg)}100%{opacity:0;transform:translateY(-50%) rotate(14deg)}}}`;

export function stampPrint(vote) {
  const p = PRINTS[vote];
  if (!p) return;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const wrap = document.createElement('div');
  wrap.innerHTML = `<svg class="paw-print" viewBox="0 0 200 200" fill="${p.color}" aria-hidden="true">${p.svg}</svg>`;
  const el = wrap.firstElementChild;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('go'));
  // impact (when the stamp lands): a few ink specks fly out and the card gives a small thump
  setTimeout(() => {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < 9; i++) {
      const d = document.createElement('div'), t = (i / 9) * 2 * Math.PI + Math.random() * 0.4, len = r.width * (0.55 + Math.random() * 0.25);
      d.className = 'print-dot';
      d.style.cssText = `left:${cx + Math.cos(t) * r.width * 0.42}px;top:${cy + Math.sin(t) * r.height * 0.42}px;background:${p.color};` +
        `--dx:${(Math.cos(t) * len * 0.3).toFixed(0)}px;--dy:${(Math.sin(t) * len * 0.3).toFixed(0)}px`;
      document.body.appendChild(d);
      requestAnimationFrame(() => d.classList.add('go'));
      setTimeout(() => d.remove(), 800);
    }
    const card = document.getElementById('content-container-center');
    if (card) { card.classList.add('print-thump'); setTimeout(() => card.classList.remove('print-thump'), 320); }
  }, 330);
  setTimeout(() => el.remove(), 3000);
}
