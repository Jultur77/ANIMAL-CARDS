// Codes promo + panneau admin. Le formulaire est réutilisable : en onglet
// « Codes » comme dans la fenêtre Mon compte.
import { openPack } from './fx.js';

const PASS_KEY = 'animal-cards.admin-pass';

function friendly(msg) {
  const m = String(msg || '');
  const missing = /Could not find the function|does not exist|schema cache|not find/i.test(m);
  if (missing && /admin_(grant|players|restock)/i.test(m)) {
    return 'Les outils admin (dons, restock) ne sont pas encore installés côté base : colle supabase/admin_tools.sql dans le SQL Editor de Supabase.';
  }
  if (missing && /admin_(overview|codes|create_code|toggle_code)/i.test(m)) {
    return 'Le panneau admin n\'est pas installé côté base : colle supabase/promo_codes.sql dans le SQL Editor de Supabase.';
  }
  if (missing && /redeem_code/i.test(m)) {
    return 'Les codes promo ne sont pas installés côté base : colle supabase/promo_codes.sql dans le SQL Editor de Supabase.';
  }
  if (missing) return 'Cette fonction n\'existe pas encore côté base : exécute les scripts SQL du dossier supabase.';
  return m || 'Une erreur est survenue.';
}

export function createPromoForm(ctx) {
  const { sb, toast, lookup, rarity, coins } = ctx;
  const wrap = document.createElement('div');
  wrap.className = 'promo-inline';
  const fieldId = 'promo-' + Math.random().toString(36).slice(2, 8);
  wrap.innerHTML = `
    <form class="promo-form" novalidate>
      <label class="sr-only" for="${fieldId}">Code promo</label>
      <input id="${fieldId}" name="code" type="text" inputmode="text" autocomplete="off"
             placeholder="EX : BIENVENUE" maxlength="24" required>
      <button class="btn btn-primary" type="submit">Utiliser le code</button>
    </form>
    <p class="promo-msg" role="status" aria-live="polite"></p>`;
  const form = wrap.querySelector('form');
  const input = wrap.querySelector('input');
  const btn = wrap.querySelector('button');
  const msg = wrap.querySelector('.promo-msg');

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const code = input.value.trim().toUpperCase();
    if (!code) return;
    btn.disabled = true; btn.textContent = 'Vérification…';
    msg.className = 'promo-msg'; msg.textContent = '';
    try {
      const { data, error } = await sb.rpc('redeem_code', { p_code: code });
      if (error) throw new Error(friendly(error.message));
      if (!data || !data.ok) throw new Error(data?.message || 'Code refusé.');
      msg.className = 'promo-msg ok';
      msg.textContent = data.message || 'Code accepté !';
      input.value = '';
      if (data.cards && data.cards.length) {
        await openPack({ cards: data.cards, tier: data.tier }, lookup, rarity(data.tier));
        if (data.coins) toast(`${coins(data.coins)} 🪙 crédités.`, 'success', 5000);
      } else if (data.coins) {
        toast(`${coins(data.coins)} 🪙 crédités.`, 'success', 6000);
      }
      await ctx.sync();
    } catch (err) {
      msg.className = 'promo-msg ko';
      msg.textContent = friendly(err.message);
    } finally {
      btn.disabled = false; btn.textContent = 'Utiliser le code';
    }
  });
  return wrap;
}

export function openPromo(ctx) {
  const node = document.createElement('div');
  node.className = 'promo-overlay';
  node.innerHTML = `
    <div class="promo-card" role="dialog" aria-modal="true" aria-labelledby="promo-h">
      <button class="promo-x" type="button" aria-label="Fermer">✕</button>
      <h2 id="promo-h">🎁 Code promo</h2>
      <p class="promo-sub">Un code ne fonctionne qu'une fois par joueur. Il peut donner des pièces ou un booster offert.</p>
    </div>`;
  document.body.append(node);
  const card = node.querySelector('.promo-card');
  card.append(createPromoForm(ctx));
  const close = () => { node.classList.add('out'); setTimeout(() => node.remove(), 180); };
  node.querySelector('.promo-x').addEventListener('click', close);
  node.addEventListener('click', e => { if (e.target === node) close(); });
  node.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  card.querySelector('input')?.focus();
}

export function openAdmin(ctx) {
  const { esc, sb, coins, pct, toast, rarity, lookup } = ctx;
  let pass = sessionStorage.getItem(PASS_KEY) || '';
  const node = document.createElement('div');
  node.className = 'promo-overlay admin';
  node.innerHTML = `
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
    </div>`;
  document.body.append(node);

  const close = () => { node.classList.add('out'); setTimeout(() => node.remove(), 180); };
  node.querySelector('.promo-x').addEventListener('click', close);
  node.addEventListener('click', e => { if (e.target === node) close(); });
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
      gate.hidden = true; body.hidden = false;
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
    const o = ov.data || {}, codes = cd.data || [];
    body.innerHTML = `
      <div class="adm-kpis">
        <div><span>Joueurs</span><strong>${coins(o.players || 0)}</strong></div>
        <div><span>Cartes possédées</span><strong>${coins(o.cards || 0)}</strong></div>
        <div><span>Pièces en circulation</span><strong>🪙 ${coins(o.coins || 0)}</strong></div>
        <div><span>Boosters ouverts</span><strong>${coins(o.packs || 0)}</strong></div>
        <div><span>Boosters 24 h</span><strong>${coins(o.packs_24h || 0)}</strong></div>
        <div><span>Codes</span><strong>${coins(o.redemptions || 0)} utils. / ${coins(o.codes || 0)}</strong></div>
      </div>
      <h3>Dons</h3>
      <form class="adm-grant" novalidate>
        <select name="target" aria-label="Destinataire">
          <option value="me">Moi</option>
          <option value="all">Tous les joueurs</option>
          <option value="one">Un joueur précis…</option>
        </select>
        <input name="username" placeholder="Pseudo du joueur" list="adm-players" hidden>
        <datalist id="adm-players"></datalist>
        <input name="coins" type="number" min="0" step="50" placeholder="Pièces" value="0">
        <select name="tier" aria-label="Booster">
          <option value="">Pas de booster</option>
          ${[0,1,2,3,4,5,6].map(i => `<option value="${i}">Booster ${esc(rarity(i).name)}</option>`).join('')}
        </select>
        <select name="card" aria-label="Carte">
          <option value="">Pas de carte précise</option>
          ${(ctx.S.cards || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
        </select>
        <button class="btn btn-primary" type="submit">Envoyer</button>
      </form>
      <h3>Restock de la boutique</h3>
      <form class="adm-restock" novalidate>
        <select name="tier" required aria-label="Rareté à restocker">
          ${[0,1,2,3,4,5,6].map(i => `<option value="${i}">${esc(rarity(i).name)}</option>`).join('')}
        </select>
        <input name="stock" type="number" min="1" step="1" placeholder="Stock (vide = illimité)">
        <input name="price" type="number" min="1" step="10" placeholder="Prix (optionnel)">
        <button class="btn btn-primary" type="submit">Restocker pour tous</button>
      </form>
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

    // Dons
    body.querySelector('.adm-grant').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const target = f.target.value;
      const tier = f.tier.value === '' ? null : Number(f.tier.value);
      const card = f.card.value || null;
      const coins = Number(f.coins.value || 0);
      if (!coins && tier === null && !card) return toast('Choisis au moins une chose à donner.', 'error');
      const btn = f.querySelector('button');
      btn.disabled = true; btn.textContent = 'Envoi…';
      try {
        const { data, error } = await sb.rpc('admin_grant', {
          p_pass: pass, p_target: target,
          p_username: target === 'one' ? f.username.value.trim() : null,
          p_coins: coins, p_tier: tier, p_card: card
        });
        if (error) throw new Error(error.message);
        toast(`Don envoyé à ${data.players} joueur${data.players > 1 ? 's' : ''}.`, 'success');
        if (target === 'me' && data.cards && data.cards.length && lookup) {
          await openPack({ cards: data.cards, tier }, lookup, tier === null ? null : rarity(tier));
        }
        await load();
      } catch (err) {
        toast(friendly(err.message), 'error');
      } finally { btn.disabled = false; btn.textContent = 'Envoyer'; }
    });
    body.querySelector('.adm-grant [name="target"]').addEventListener('change', e => {
      body.querySelector('.adm-grant [name="username"]').hidden = e.target.value !== 'one';
    });
    sb.rpc('admin_players', { p_pass: pass }).then(({ data }) => {
      const dl = body.querySelector('#adm-players');
      if (dl && data) dl.innerHTML = data.map(pl => `<option value="${esc(pl.username)}">${coins(pl.balance)} pièces</option>`).join('');
    }).catch(() => {});
    // Restock
    body.querySelector('.adm-restock').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const { data, error } = await sb.rpc('admin_restock', {
        p_pass: pass, p_tier: Number(f.tier.value),
        p_stock: f.stock.value === '' ? null : Number(f.stock.value),
        p_price: f.price.value === '' ? null : Number(f.price.value)
      });
      if (error) return toast(friendly(error.message), 'error');
      toast(`Boutique restockée : ${data.updated} offre(s) mise(s) à jour.`, 'success');
    });

    body.querySelector('.adm-new').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const code = f.code.value.trim().toUpperCase();
      if (!code) return;
      const { error } = await sb.rpc('admin_create_code', {
        p_pass: pass, p_code: code, p_coins: Number(f.coins.value || 0),
        p_tier: f.tier.value === '' ? null : Number(f.tier.value),
        p_max: f.max.value === '' ? null : Number(f.max.value), p_note: null
      });
      if (error) return toast(friendly(error.message), 'error');
      toast(`Code ${code} créé.`, 'success');
      await load();
    });
  }

  if (pass) load().then(() => { gate.hidden = true; body.hidden = false; }).catch(() => {});
}
