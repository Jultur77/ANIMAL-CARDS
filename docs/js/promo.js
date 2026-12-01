// Codes promo + panneau admin. Interface autonome : elle reçoit les utilitaires
// du jeu (ctx) pour ne pas dépendre de l'ordre de chargement de main.js.
import { openPack } from './fx.js';

const PASS_KEY = 'animal-cards.admin-pass';

function el(html, cls) {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  document.body.append(d);
  return d;
}
function closeOnBackdrop(node, onClose) {
  node.addEventListener('click', e => { if (e.target === node) onClose(); });
}
function friendly(msg) {
  const m = String(msg || '');
  if (/Could not find the function|does not exist|schema cache/i.test(m)) return 'Les codes ne sont pas encore installés côté serveur. Colle le script promo_codes.sql dans Supabase.';
  if (/already been registered/i.test(m)) return m;
  return m || 'Une erreur est survenue.';
}

export function openPromo(ctx) {
  const { esc, sb, toast, lookup, rarity, coins } = ctx;
  const node = el(`
    <div class="promo-card" role="dialog" aria-modal="true" aria-labelledby="promo-h">
      <button class="promo-x" type="button" aria-label="Fermer">✕</button>
      <h2 id="promo-h">🎁 Code promo</h2>
      <p class="promo-sub">Entre un code pour recevoir des pièces ou un booster offert. Un code ne marche qu'une fois par joueur.</p>
      <form class="promo-form" novalidate>
        <label class="sr-only" for="promo-input">Code</label>
        <input id="promo-input" name="code" type="text" inputmode="text" autocomplete="off"
               placeholder="EX : POULET" maxlength="24" required>
        <button class="btn btn-primary" type="submit">Utiliser</button>
      </form>
      <p class="promo-msg" role="status" aria-live="polite"></p>
      <p class="promo-tip">Astuce : les codes sont sans accents et sans espaces.</p>
    </div>`, 'promo-overlay');

  const close = () => { node.classList.add('out'); setTimeout(() => node.remove(), 180); };
  const input = node.querySelector('#promo-input');
  const msg = node.querySelector('.promo-msg');
  const btn = node.querySelector('button[type="submit"]');
  const form = node.querySelector('form');
  input.focus();

  node.querySelector('.promo-x').addEventListener('click', close);
  closeOnBackdrop(node, close);
  node.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const code = input.value.trim().toUpperCase();
    if (!code) return;
    btn.disabled = true; btn.textContent = 'Vérification…';
    msg.className = 'promo-msg';
    msg.textContent = '';
    try {
      const { data, error } = await sb.rpc('redeem_code', { p_code: code });
      if (error) throw new Error(friendly(error.message));
      if (!data || !data.ok) throw new Error(data?.message || 'Code refusé.');
      msg.className = 'promo-msg ok';
      msg.textContent = data.message || 'Code accepté !';
      if (data.cards && data.cards.length) {
        close();
        const r = rarity(data.tier);
        await openPack({ cards: data.cards, tier: data.tier }, lookup, r);
        if (data.coins) toast(`${coins(data.coins)} 🪙 crédités.`, 'success', 5000);
        await ctx.sync();
      } else {
        if (data.coins) toast(`${coins(data.coins)} 🪙 crédités.`, 'success', 6000);
        await ctx.sync();
        setTimeout(close, 1200);
      }
    } catch (err) {
      msg.className = 'promo-msg ko';
      msg.textContent = friendly(err.message);
    } finally {
      btn.disabled = false; btn.textContent = 'Utiliser';
    }
  });
}

export function openAdmin(ctx) {
  const { esc, sb, coins, pct, toast, rarity } = ctx;
  let pass = sessionStorage.getItem(PASS_KEY) || '';

  const node = el(`
    <div class="adm-card" role="dialog" aria-modal="true" aria-labelledby="adm-h">
      <button class="promo-x" type="button" aria-label="Fermer">✕</button>
      <h2 id="adm-h">🛠 Panneau admin</h2>
      <div class="adm-gate">
        <p class="promo-sub">Accès réservé. Entre le mot de passe admin.</p>
        <form class="promo-form" novalidate>
          <label class="sr-only" for="adm-pass">Mot de passe</label>
          <input id="adm-pass" type="password" autocomplete="off" placeholder="Mot de passe" required>
          <button class="btn btn-primary" type="submit">Entrer</button>
        </form>
        <p class="promo-msg" role="status" aria-live="polite"></p>
      </div>
      <div class="adm-body" hidden></div>
    </div>`, 'promo-overlay admin');

  const close = () => { node.classList.add('out'); setTimeout(() => node.remove(), 180); };
  node.querySelector('.promo-x').addEventListener('click', close);
  closeOnBackdrop(node, close);
  node.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  const gate = node.querySelector('.adm-gate');
  const body = node.querySelector('.adm-body');
  const gmsg = gate.querySelector('.promo-msg');
  const passInput = node.querySelector('#adm-pass');
  passInput.focus();

  gate.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    pass = passInput.value.trim();
    gmsg.textContent = '';
    try {
      await load();
      sessionStorage.setItem(PASS_KEY, pass);
      gate.hidden = true;
      body.hidden = false;
    } catch (err) {
      gmsg.className = 'promo-msg ko';
      gmsg.textContent = friendly(err.message);
    }
  });

  async function load() {
    const [ov, cd] = await Promise.all([
      sb.rpc('admin_overview', { p_pass: pass }),
      sb.rpc('admin_codes', { p_pass: pass })
    ]);
    if (ov.error) throw new Error(ov.error.message);
    if (cd.error) throw new Error(cd.error.message);
    const o = ov.data || {};
    const codes = cd.data || [];
    body.innerHTML = `
      <div class="adm-kpis">
        <div><span>Joueurs</span><strong>${coins(o.players || 0)}</strong></div>
        <div><span>Cartes possédées</span><strong>${coins(o.cards || 0)}</strong></div>
        <div><span>Pièces en circulation</span><strong>🪙 ${coins(o.coins || 0)}</strong></div>
        <div><span>Boosters ouverts</span><strong>${coins(o.packs || 0)}</strong></div>
        <div><span>Boosters 24 h</span><strong>${coins(o.packs_24h || 0)}</strong></div>
        <div><span>Codes utilisés</span><strong>${coins(o.redemptions || 0)} / ${coins(o.codes || 0)}</strong></div>
      </div>
      <h3>Codes promo</h3>
      <div class="adm-table-wrap">
        <table class="adm-table"><thead><tr><th>Code</th><th>Pièces</th><th>Booster</th><th>Usages</th><th>Actif</th><th></th></tr></thead>
        <tbody>${codes.map(c => `<tr>
          <td><code>${esc(c.code)}</code></td>
          <td>${c.coins ? coins(c.coins) : '—'}</td>
          <td>${c.booster_tier === null ? '—' : esc(rarity(c.booster_tier).name)}</td>
          <td>${coins(c.uses)}${c.max_uses ? ' / ' + coins(c.max_uses) : ''}</td>
          <td>${c.active ? '✅' : '⛔'}</td>
          <td><button class="btn btn-ghost btn-small" data-toggle="${esc(c.code)}" data-active="${c.active}">${c.active ? 'Désactiver' : 'Activer'}</button></td>
        </tr>`).join('')}</tbody></table>
      </div>
      <h3>Créer un code</h3>
      <form class="adm-new" novalidate>
        <input name="code" placeholder="NOUVEAU-CODE" maxlength="24" required>
        <input name="coins" type="number" min="0" step="50" placeholder="Pièces" value="0">
        <select name="tier"><option value="">Pas de booster</option>
          ${[0,1,2,3,4,5,6].map(i => `<option value="${i}">Booster ${esc(rarity(i).name)}</option>`).join('')}</select>
        <input name="max" type="number" min="1" step="1" placeholder="Usages max">
        <button class="btn btn-primary" type="submit">Créer</button>
      </form>
      <p class="promo-msg" role="status" aria-live="polite"></p>
      <h3>Top joueurs</h3>
      <ol class="adm-top">${(o.top || []).map(p => `<li><b>${esc(p.username)}</b> <span>🪙 ${coins(p.balance)} · 🍀 +${pct(p.luck)} · ${coins(p.cards)} cartes</span></li>`).join('')}</ol>
      <h3>Derniers boosters</h3>
      <ul class="adm-recent">${(o.recent || []).map(p => `<li><b>${esc(p.username)}</b> <span>${esc(rarity(p.tier).name)} · ${p.price ? '🪙 ' + coins(p.price) : 'offert'}</span></li>`).join('')}</ul>`;

    body.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', async () => {
      const code = b.dataset.toggle, active = b.dataset.active === 'true';
      b.disabled = true;
      const { error } = await sb.rpc('admin_toggle_code', { p_pass: pass, p_code: code, p_active: !active });
      b.disabled = false;
      if (error) return toast(friendly(error.message), 'error');
      toast(`Code ${code} ${active ? 'désactivé' : 'activé'}.`);
      await load();
    }));

    body.querySelector('.adm-new').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const code = f.code.value.trim().toUpperCase();
      if (!code) return;
      const { error } = await sb.rpc('admin_create_code', {
        p_pass: pass,
        p_code: code,
        p_coins: Number(f.coins.value || 0),
        p_tier: f.tier.value === '' ? null : Number(f.tier.value),
        p_max: f.max.value === '' ? null : Number(f.max.value),
        p_note: null
      });
      if (error) return toast(friendly(error.message), 'error');
      toast(`Code ${code} créé.`, 'success');
      await load();
    });
  }

  if (pass) { load().then(() => { gate.hidden = true; body.hidden = false; }).catch(() => {}); }
}
