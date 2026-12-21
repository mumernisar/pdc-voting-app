// Wires the cat & mouse stage to the live scores that app.js receives over socket.io.
// app.js dispatches a `vote-scores` event ({a, b}) for every update.
// Add ?debug to the URL for "Tom +1 / Jerry +1" buttons that drive the stage locally.
import { createCatMouseStage } from './stage.js';

const root = document.getElementById('cat-mouse-stage');
let stage = null;
let latest = null;
let starting = false;
const debug = new URLSearchParams(location.search).has('debug');
const fake = { a: 0, b: 0 };

async function start(a, b) {
  if (stage || starting || !root) return;
  starting = true;
  try {
    stage = await createCatMouseStage(root, { initial: a >= b ? 'tom' : 'jerry' });
    if (latest) stage.setScores(latest.a, latest.b);
  } catch (e) {
    console.warn('cat-mouse stage disabled:', e.message);
    root.hidden = true;
  }
}

function onScores(a, b) {
  latest = { a, b };
  if (stage) stage.setScores(a, b); else start(a, b);
}

window.addEventListener('vote-scores', (e) => {
  if (!debug) onScores(e.detail.a, e.detail.b);
});

if (debug && root) {
  const panel = document.createElement('div');
  panel.className = 'cm-debug';
  panel.innerHTML = '<button data-k="a">Tom +1</button><button data-k="b">Jerry +1</button><span></span>';
  const label = panel.querySelector('span');
  panel.addEventListener('click', (e) => {
    const k = e.target.dataset && e.target.dataset.k;
    if (!k) return;
    fake[k] += 1;
    label.textContent = ` ${fake.a} : ${fake.b}`;
    onScores(fake.a, fake.b);
  });
  root.after(panel);
  onScores(0, 0);
}
