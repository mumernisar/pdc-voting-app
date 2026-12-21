// Cat & mouse "who's winning" stage for the result page.
// Two stacked <video> elements: the next clip starts underneath and fades in on top,
// so there is never a black frame. Idle clips loop; transition clips play once and
// are never interrupted. A lead must be at least `minLead` votes and hold for
// `holdMs` before the stage switches (hysteresis), so a tie or 1-vote lead does nothing.
// `tom` = option A (the cat), `jerry` = option B (the mouse).

const pick = (base) => {
  const v = document.createElement('video');
  return v.canPlayType('video/webm; codecs="vp9"') ? `${base}.webm` : `${base}.mp4`;
};

async function preload(map) {
  const out = {};
  await Promise.all(Object.entries(map).map(async ([k, url]) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`missing clip ${url}`);
    out[k] = URL.createObjectURL(await res.blob());
  }));
  return out;
}

export async function createCatMouseStage(root, {
  base = '/catmouse',
  initial = 'tom',          // 'tom' | 'jerry'
  minLead = 1,                 // any lead counts (held for holdMs); ties keep the current owner
  holdMs = 1000,
  fadeMs = 150,
} = {}) {
  root.style.position = 'relative';
  root.style.overflow = 'hidden';
  root.style.aspectRatio = '16 / 9';

  // Reduced motion: posters only
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const img = document.createElement('img');
    Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'cover', display: 'block' });
    img.alt = '';
    root.appendChild(img);
    let shown = initial;
    img.src = `${base}/posters/${shown}_idle.jpg`;
    return {
      setScores(tom, jerry) {
        const d = tom - jerry;
        if (Math.abs(d) >= minLead) {
          const w = d > 0 ? 'tom' : 'jerry';
          if (w !== shown) { shown = w; img.src = `${base}/posters/${w}_idle.jpg`; }
        }
      },
      destroy() { img.remove(); },
    };
  }

  // Poster underneath the videos: shown while clips load and as a last-resort fallback.
  const poster = document.createElement('img');
  Object.assign(poster.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover' });
  poster.alt = '';
  poster.src = `${base}/posters/${initial}_idle.jpg`;
  root.appendChild(poster);

  const urls = await preload({
    tom_idle:       pick(`${base}/clips/tom_idle`),
    jerry_idle:     pick(`${base}/clips/jerry_idle`),
    jerry_takeover: pick(`${base}/clips/jerry_takeover`),
    tom_takeover:   pick(`${base}/clips/tom_takeover`),
  });

  const vids = [0, 1].map(() => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('aria-hidden', 'true');
    Object.assign(v.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%',
      objectFit: 'cover', opacity: '0', transition: `opacity ${fadeMs}ms linear`,
    });
    root.appendChild(v);
    return v;
  });

  let front = -1;
  let owner = initial;      // who is currently resting on screen
  let target = initial;     // who should be resting
  let busy = false;
  let pending = null, timer = null;

  async function show(key, loop) {
    const next = vids[front === 0 ? 1 : 0];
    const prev = front >= 0 ? vids[front] : null;
    next.src = urls[key];
    next.loop = loop;
    next.currentTime = 0;
    next.style.zIndex = '2';
    if (prev) prev.style.zIndex = '1';
    await next.play();
    // wait for a painted frame before fading in
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    next.style.opacity = '1';
    if (prev) setTimeout(() => { prev.style.opacity = '0'; prev.pause(); }, fadeMs);
    front = vids.indexOf(next);
    return next;
  }

  async function step() {
    if (busy || target === owner) return;
    busy = true;
    const to = target;
    const v = await show(to === 'jerry' ? 'jerry_takeover' : 'tom_takeover', false);
    await new Promise(r => v.addEventListener('ended', r, { once: true }));
    owner = to;
    root.dataset.owner = owner;
    await show(`${to}_idle`, true);
    busy = false;
    step(); // chain if the lead flipped during the transition
  }

  await show(`${initial}_idle`, true);
  root.dataset.owner = owner;

  return {
    /** Call whenever the vote counts change. */
    setScores(tom, jerry) {
      const d = tom - jerry;
      const leader = Math.abs(d) >= minLead ? (d > 0 ? 'tom' : 'jerry') : null;
      if (!leader || leader === target) { pending = null; clearTimeout(timer); return; }
      if (pending === leader) return;
      pending = leader;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (pending === leader) { target = leader; pending = null; step(); }
      }, holdMs);
    },
    destroy() {
      clearTimeout(timer);
      vids.forEach(v => { v.pause(); v.remove(); });
      poster.remove();
      Object.values(urls).forEach(URL.revokeObjectURL);
    },
  };
}
