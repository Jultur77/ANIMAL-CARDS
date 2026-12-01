// Ouverture de booster : séquence cinématique (déchirure, envol des cartes,
// révélation une à une, aura par rareté, secousse, vibrations, sons synthétisés).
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
function tone(freqs, duration = 0.18, type = 'sine', gain = 0.06, delay = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay;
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
function hiss(duration = 0.32, gain = 0.12, cut = 1500) {
  const a = ac(); if (!a) return;
  const len = Math.max(1, Math.floor(a.sampleRate * duration));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = cut; f.Q.value = 0.8;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination); src.start();
}
const LADDER = [[523], [587, 784], [659, 880], [523, 659, 988], [523, 784, 1047, 1319], [440, 660, 880, 1320, 1760], [392, 523, 784, 1047, 1568, 2093]];

function haptic(pattern) {
  if (reducedMotion()) return;
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* ignoré */ }
}
function shake(intensity) {
  if (reducedMotion()) return;
  document.body.style.setProperty('--shake', intensity + 'px');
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
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const parts = Array.from({ length: amount }, () => {
    const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * spread;
    return {
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 1,
      size: (confetti ? 4 : 2) + Math.random() * (confetti ? 6 : 4),
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      color: Math.random() < 0.35 ? '#ffffff' : color
    };
  });
  const step = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = false;
    for (const p of parts) {
      if (p.l <= 0) continue;
      alive = true;
      p.x += p.vx; p.y += p.vy; p.vy += gravity; p.vx *= 0.985; p.l -= life; p.rot += p.vr;
      ctx.globalAlpha = Math.max(p.l, 0);
      ctx.fillStyle = p.color;
      if (confetti) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0, p.size * p.l), 0, Math.PI * 2); ctx.fill();
      }
    }
    if (alive) requestAnimationFrame(step); else canvas.remove();
  };
  requestAnimationFrame(step);
}

const $all = (sel, root) => [...root.querySelectorAll(sel)];

// result : réponse de buy_booster ; lookup(cardId) -> { card, rarity }
export function openPack(result, lookup, boosterRarity) {
  return new Promise(resolve => {
    const items = result.cards.map(c => ({ ...c, ...lookup(c.card_id) }));
    const best = Math.max(...items.map(i => i.rarity.id));
    const fast = reducedMotion();

    const overlay = document.createElement('div');
    overlay.className = 'pk-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Ouverture du booster');

    const fan = items.map((it, i) => {
      const mid = (items.length - 1) / 2;
      const x = (i - mid) * Math.min(78, 62 - items.length * 3);
      const rot = (i - mid) * 6.5;
      return `<div class="pk-slot" data-slot="${i}" style="--i:${i};--x:${x}px;--rot:${rot}deg;--rc:${it.rarity.color};--rz:${i + 1}">
        <button class="pk-card r${Math.min(it.rarity.id, 6)}" data-i="${i}" aria-label="Retourner la carte ${i + 1}">
          <span class="pk-inner">
            <span class="pk-face pk-back r${Math.min(it.rarity.id, 6)}"><span class="pk-sigil">🐾</span></span>
            <span class="pk-face pk-front">${cardHTML(it.card, it.rarity, { tag: 'div' })}
              ${it.is_new ? `<span class="new-badge">NOUVEAU · +${pct(it.luck_gained)} chance${it.reward ? ` · +${coins(it.reward)} 🪙` : ''}</span>` : ''}
            </span>
          </span>
        </button>
      </div>`;
    }).join('');

    overlay.innerHTML = `
      <div class="pk-vignette"></div>
      <div class="pk-stage">
        <div class="pk-rays r${Math.min(boosterRarity.id, 6)}" aria-hidden="true"></div>
        <button class="pk-pack r${boosterRarity.id}" style="--rc:${boosterRarity.color}" aria-label="Ouvrir le booster ${esc(boosterRarity.name)}">
          ${boosterSVG(boosterRarity, { cards: items.length })}
          <span class="booster-foil"></span>
          <span class="pk-tear" aria-hidden="true"></span>
          <span class="pk-hint">Touche pour déchirer</span>
        </button>
        <div class="pk-cards" hidden>${fan}</div>
        <div class="pk-hud" hidden>
          <span class="pk-count" aria-live="polite">0 / ${items.length}</span>
          <button class="pk-skip" type="button">Passer ⏭</button>
        </div>
        <div class="pk-summary" hidden></div>
      </div>`;

    document.body.append(overlay);
    document.body.classList.add('pk-open');

    const pack = $('.pk-pack', overlay);
    const cardsBox = $('.pk-cards', overlay);
    const hud = $('.pk-hud', overlay);
    const count = $('.pk-count', overlay);
    const summary = $('.pk-summary', overlay);
    pack.focus();

    let revealed = 0;
    let done = false;

    const close = () => {
      overlay.classList.add('out');
      document.body.classList.remove('pk-open');
      setTimeout(() => { overlay.remove(); resolve(); }, 240);
    };

    const finish = () => {
      if (done) return;
      done = true;
      const bestItem = items.find(i => i.rarity.id === best);
      const fresh = items.filter(i => i.is_new);
      const gainLuck = fresh.reduce((s, c) => s + Number(c.luck_gained || 0), 0);
      const gainCoins = items.reduce((s, c) => s + Number(c.reward || 0), 0);
      const r = bestItem.rarity;
      summary.hidden = false;
      summary.style.setProperty('--rc', r.color);
      summary.innerHTML = `
        <p class="pk-sum-label">Meilleure carte</p>
        <p class="pk-sum-card">${esc(bestItem.card.name)} <span class="pk-sum-rar">${esc(r.name)}</span></p>
        <div class="pk-sum-stats">
          ${fresh.length ? `<span>✨ ${fresh.length} nouvelle${fresh.length > 1 ? 's' : ''} espèce${fresh.length > 1 ? 's' : ''}${gainLuck ? ` · +${pct(gainLuck)} chance` : ''}</span>` : '<span>Aucune nouvelle espèce cette fois…</span>'}
          ${gainCoins ? `<span>🪙 +${coins(gainCoins)}</span>` : ''}
        </div>
        <button class="btn btn-primary pk-continue" type="button">Continuer</button>`;
      const b = summary.getBoundingClientRect();
      particles(b.left + b.width / 2, b.top, r.color, 90, { confetti: true, spread: 10, gravity: 0.16, life: 0.008 });
      tone([523, 659, 784, 1047], 0.3, 'sine', 0.05);
      $('.pk-continue', summary).focus();
    };

    const reveal = (card, silent) => {
      if (!card || card.classList.contains('flipped')) return;
      card.classList.add('flipped');
      const it = items[Number(card.dataset.i)];
      const id = it.rarity.id;
      if (!silent) {
        tone(LADDER[id], 0.22 + id * 0.05);
        const r = card.getBoundingClientRect();
        particles(r.left + r.width / 2, r.top + r.height / 2, it.rarity.color, 18 + id * 26);
        haptic(id >= 4 ? [18, 40, 28, 60, 45] : 12 + id * 4);
        if (id >= 2) flash(it.rarity.color);
        if (id >= 4) shake(2 + (id - 3) * 3);
        card.closest('.pk-slot').classList.add('shine');
      }
      revealed = $all('.pk-card.flipped', overlay).length;
      count.textContent = `${revealed} / ${items.length}`;
      if (revealed === items.length) {
        hud.querySelector('.pk-skip').textContent = 'Terminer ✔';
        setTimeout(finish, fast ? 0 : 520);
      }
    };

    const revealAll = () => {
      $all('.pk-card', overlay).forEach((c, i) => setTimeout(() => reveal(c, i > 0), fast ? 0 : i * 110));
    };

    const burst = () => {
      if (pack.dataset.ripped) return;
      pack.dataset.ripped = '1';
      pack.classList.add('rip');
      hiss(0.36, 0.14, 1800);
      tone([180, 240], 0.22, 'triangle', 0.05);
      haptic([10, 30, 14]);
      if (best >= 4) shake(4);
      flash(best >= 5 ? items.find(i => i.rarity.id === best).rarity.color : '#ffffff');
      const r = pack.getBoundingClientRect();
      particles(r.left + r.width / 2, r.top + r.height / 2, boosterRarity.color, 70, { spread: 11, gravity: 0.14, life: 0.01, confetti: true });
      setTimeout(() => {
        pack.classList.add('gone');
        cardsBox.hidden = false;
        hud.hidden = false;
        if (best >= 5) overlay.classList.add('epic');
        overlay.style.setProperty('--best', items.find(i => i.rarity.id === best).rarity.color);
        $('.pk-card', overlay)?.focus();
      }, fast ? 0 : 420);
    };

    pack.addEventListener('click', burst, { once: true });
    overlay.addEventListener('click', e => {
      const card = e.target.closest('.pk-card');
      if (card) return reveal(card);
      if (e.target.closest('.pk-skip')) {
        if (revealed === items.length) return close();
        revealAll();
        hud.querySelector('.pk-skip').textContent = 'Terminer ✔';
      }
      if (e.target.closest('.pk-continue')) close();
    });
    overlay.addEventListener('keydown', e => {
      if (e.key === 'Escape' && revealed === items.length) close();
    });
  });
}

