// Ouverture de booster façon Pokémon TCG Pocket : le paquet flotte, on glisse
// le doigt sur le haut pour le déchirer, la carte sort du sachet, se retourne
// une à une (la plus rare en dernier), avec halo selon la rareté.
import { cardHTML, boosterSVG } from './art.js';
import { esc, pct, coins, reducedMotion, $ } from './ui.js';

const SOUND_KEY = 'animal-cards.sound';
export const sound = {
  get on() { return localStorage.getItem(SOUND_KEY) !== 'off'; },
  set on(v) { localStorage.setItem(SOUND_KEY, v ? 'on' : 'off'); }
};

let audio;
function ac() {
  if (!sound.on) return null;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    return audio;
  } catch { return null; }
}
function tone(freqs, duration = 0.18, type = 'sine', gain = 0.06) {
  const a = ac(); if (!a) return;
  const t = a.currentTime;
  freqs.forEach((f, i) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = f;
    const at = t + i * 0.07;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    o.connect(g).connect(a.destination);
    o.start(at); o.stop(at + duration + 0.05);
  });
}
function hiss(duration = 0.34, gain = 0.13, cut = 1600) {
  const a = ac(); if (!a) return;
  const len = Math.max(1, Math.floor(a.sampleRate * duration));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = cut; f.Q.value = 0.9;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination); src.start();
}
const LADDER = [[523], [587, 784], [659, 880], [523, 659, 988], [523, 784, 1047, 1319], [440, 660, 880, 1320, 1760], [392, 523, 784, 1047, 1568, 2093]];

function haptic(p) { if (reducedMotion()) return; try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* ignoré */ } }
function shake(i) {
  if (reducedMotion()) return;
  document.body.style.setProperty('--shake', i + 'px');
  document.body.classList.remove('shaking'); void document.body.offsetWidth;
  document.body.classList.add('shaking');
  setTimeout(() => document.body.classList.remove('shaking'), 600);
}
function flash(color) {
  if (reducedMotion()) return;
  const el = document.createElement('div');
  el.className = 'fx-flash'; el.style.setProperty('--rc', color);
  document.body.append(el);
  setTimeout(() => el.remove(), 900);
}
function particles(x, y, color, amount, opts = {}) {
  if (reducedMotion()) return;
  const { spread = 8, gravity = 0.12, life = 0.012, confetti = false } = opts;
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas';
  canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const parts = Array.from({ length: amount }, () => {
    const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * spread;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 1,
      size: (confetti ? 4 : 2) + Math.random() * (confetti ? 6 : 4),
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      color: Math.random() < 0.35 ? '#ffffff' : color };
  });
  const step = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = false;
    for (const p of parts) {
      if (p.l <= 0) continue;
      alive = true;
      p.x += p.vx; p.y += p.vy; p.vy += gravity; p.vx *= 0.985; p.l -= life; p.rot += p.vr;
      ctx.globalAlpha = Math.max(p.l, 0); ctx.fillStyle = p.color;
      if (confetti) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore(); }
      else { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0, p.size * p.l), 0, Math.PI * 2); ctx.fill(); }
    }
    if (alive) requestAnimationFrame(step); else canvas.remove();
  };
  requestAnimationFrame(step);
}
const $all = (s, r) => [...r.querySelectorAll(s)];

export function openPack(result, lookup, boosterRarity) {
  return new Promise(resolve => {
    const items = (result.cards || []).map(c => {
      let found = {};
      try { found = lookup(c.card_id) || {}; } catch { found = {}; }
      return { ...c, ...found };
    }).filter(i => i.card && i.rarity)
      .sort((a, b) => a.rarity.id - b.rarity.id);   // la plus rare en dernier
    if (!items.length) { resolve(); return; }
    const best = items[items.length - 1];
    boosterRarity = boosterRarity || best.rarity;
    const fast = reducedMotion();
    let index = 0, flipped = false, torn = false;

    const overlay = document.createElement('div');
    overlay.className = 'po-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Ouverture du booster');
    overlay.innerHTML = `
      <div class="po-glow" style="--rc:${boosterRarity.color}"></div>
      <div class="po-stage">
        <div class="po-packwrap">
          <button class="po-pack r${boosterRarity.id}" style="--rc:${boosterRarity.color}" aria-label="Glisse sur le haut du paquet pour le déchirer">
            ${boosterSVG(boosterRarity, { cards: items.length })}
            <span class="booster-foil"></span>
          </button>
          <div class="po-tear" aria-hidden="true"><span class="po-tear-line"></span><span class="po-spark"></span></div>
          <p class="po-hint">Glisse sur le haut pour déchirer</p>
        </div>
        <div class="po-view" hidden>
          <p class="po-count" aria-live="polite"></p>
          <div class="po-cardstage"></div>
          <div class="po-actions">
            <button class="po-next" type="button" hidden>Suivant ▸</button>
            <button class="po-skip" type="button">Passer ⏭</button>
          </div>
        </div>
        <div class="po-summary" hidden></div>
      </div>`;
    document.body.append(overlay);
    document.body.classList.add('pk-open');

    const packwrap = $('.po-packwrap', overlay);
    const pack = $('.po-pack', overlay);
    const tearZone = $('.po-tear', overlay);
    const line = $('.po-tear-line', overlay);
    const spark = $('.po-spark', overlay);
    const view = $('.po-view', overlay);
    const stage = $('.po-cardstage', overlay);
    const counter = $('.po-count', overlay);
    const nextBtn = $('.po-next', overlay);
    const skipBtn = $('.po-skip', overlay);
    const summary = $('.po-summary', overlay);

    pack.focus();
    const tick = p => {
      tearZone.style.setProperty('--p', p);
      spark.style.left = `calc(${Math.min(100, p * 100)}% - 8px)`;
      tearZone.style.setProperty('--on', p > 0.03 ? 1 : 0);
    };

    const close = () => {
      overlay.classList.add('out');
      document.body.classList.remove('pk-open');
      setTimeout(() => { overlay.remove(); resolve(); }, 240);
    };

    const finish = () => {
      const fresh = items.filter(i => i.is_new);
      const gainLuck = fresh.reduce((s, c) => s + Number(c.luck_gained || 0), 0);
      const gainCoins = items.reduce((s, c) => s + Number(c.reward || 0), 0);
      view.hidden = true;
      summary.hidden = false;
      summary.style.setProperty('--rc', best.rarity.color);
      summary.innerHTML = `
        <p class="po-sum-label">Meilleure carte</p>
        <p class="po-sum-card">${esc(best.card.name)} <span class="po-sum-rar">${esc(best.rarity.name)}</span></p>
        <div class="po-sum-stats">
          ${fresh.length ? `<span>✨ ${fresh.length} nouvelle${fresh.length > 1 ? 's' : ''} espèce${fresh.length > 1 ? 's' : ''}${gainLuck ? ` · +${pct(gainLuck)} chance` : ''}</span>` : '<span>Aucune nouvelle espèce cette fois…</span>'}
          ${gainCoins ? `<span>🪙 +${coins(gainCoins)}</span>` : ''}
        </div>
        <button class="btn btn-primary po-continue" type="button">Continuer</button>`;
      const b = summary.getBoundingClientRect();
      particles(b.left + b.width / 2, b.top, best.rarity.color, 80, { confetti: true, spread: 10, gravity: 0.16, life: 0.008 });
      tone([523, 659, 784, 1047], 0.3, 'sine', 0.05);
      $('.po-continue', summary).focus();
    };

    const renderCard = () => {
      const it = items[index];
      const id = it.rarity.id;
      flipped = false;
      counter.textContent = `${index + 1} / ${items.length}`;
      stage.innerHTML = `
        <button class="po-cardback r${Math.min(id, 6)}" style="--rc:${it.rarity.color}" aria-label="Retourner la carte ${index + 1}">
          <span class="po-sigil">🐾</span>
          <span class="po-backglow"></span>
        </button>
        <div class="po-front" hidden>
          ${cardHTML(it.card, it.rarity, { tag: 'div' })}
          ${it.is_new ? `<span class="new-badge">NOUVEAU${it.reward ? ` · +${coins(it.reward)} 🪙` : ''}</span>` : ''}
        </div>`;
      stage.style.setProperty('--rc', it.rarity.color);
      nextBtn.hidden = true;
      $('.po-cardback', stage).addEventListener('click', flipCard);
      $('.po-front', stage).addEventListener('click', () => { if (flipped) advance(); });
      stage.classList.remove('in'); void stage.offsetWidth; stage.classList.add('in');
      if (id >= 4) shake(2);
    };

    const flipCard = () => {
      if (flipped) return;
      flipped = true;
      const it = items[index];
      const id = it.rarity.id;
      const back = $('.po-cardback', stage);
      back.classList.add('flip');
      $('.po-front', stage).hidden = false;
      $('.po-front', stage).classList.add('show');
      const r = stage.getBoundingClientRect();
      tone(LADDER[id], 0.24 + id * 0.05);
      particles(r.left + r.width / 2, r.top + r.height / 2, it.rarity.color, 20 + id * 24);
      haptic(id >= 4 ? [16, 40, 26, 60, 40] : 12 + id * 4);
      if (id >= 3) flash(it.rarity.color);
      if (id >= 4) shake(3 + (id - 4) * 3);
      nextBtn.hidden = false;
      nextBtn.textContent = index + 1 === items.length ? 'Terminer ✔' : 'Suivant ▸';
      nextBtn.focus({ preventScroll: true });
    };

    const advance = () => {
      if (!flipped) return;
      if (index + 1 >= items.length) return finish();
      index += 1;
      stage.classList.add('out');
      setTimeout(() => { stage.classList.remove('out'); renderCard(); }, fast ? 0 : 260);
    };

    const tear = () => {
      if (torn) return;
      torn = true;
      hiss(0.4, 0.15, 1900);
      haptic([10, 30, 16]);
      packwrap.classList.add('ripped');
      const r = pack.getBoundingClientRect();
      particles(r.left + r.width / 2, r.top + r.height / 2, boosterRarity.color, 60, { spread: 10, gravity: 0.14, life: 0.01, confetti: true });
      setTimeout(() => {
        packwrap.classList.add('gone');
        view.hidden = false;
        renderCard();
      }, fast ? 0 : 620);
    };

    // Glisser pour déchirer
    let dragX = null, dragW = 1;
    pack.addEventListener('pointerdown', e => {
      if (torn) return;
      dragX = e.clientX;
      dragW = Math.max(120, pack.getBoundingClientRect().width * 0.7);
      pack.setPointerCapture?.(e.pointerId);
      tearZone.classList.add('live');
    });
    pack.addEventListener('pointermove', e => {
      if (dragX === null || torn) return;
      const p = Math.max(0, Math.min(1, Math.abs(e.clientX - dragX) / dragW));
      tick(p);
      if (p > 0.05 && Math.random() < 0.5) {
        const b = tearZone.getBoundingClientRect();
        particles(b.left + b.width * p, b.top + b.height / 2, boosterRarity.color, 1, { spread: 2, gravity: 0.04, life: 0.03 });
        tone([900 + Math.random() * 400], 0.06, 'triangle', 0.02);
      }
      if (p > 0.55) tear();
    });
    const endDrag = () => { dragX = null; if (!torn) { tick(0); tearZone.classList.remove('live'); } };
    pack.addEventListener('pointerup', endDrag);
    pack.addEventListener('pointercancel', endDrag);
    pack.addEventListener('click', () => { if (!torn) tear(); });   // secours clavier / souris

    overlay.addEventListener('click', e => {
      if (e.target.closest('.po-next')) advance();
      if (e.target.closest('.po-skip')) finish();
      if (e.target.closest('.po-continue')) close();
    });
    overlay.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' && flipped) advance();
      if (e.key === 'Escape' && torn) close();
    });
  });
}
