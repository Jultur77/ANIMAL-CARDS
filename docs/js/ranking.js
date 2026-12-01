// ANIMAL CARDS : classement des joueurs (pièces, chance).
// Module indépendant : il reçoit les utilitaires du jeu au lieu de les importer,
// pour ne rien changer à l'architecture existante.
export function createRanking({ S, esc, pct, $, $$, sb }) {
  const TABS = [['balance', 'Pièces'], ['luck', 'Chance']];
  const COIN = '🪙';
  const num = n => Number(n || 0).toLocaleString('fr-FR');

  function renderRanking() {
    const tab = S.rank.tab;
    return `<section class="view" data-view="classement" aria-labelledby="h-classement">
      <div class="view-head"><h1 id="h-classement">Classement</h1>
        <p class="muted">Les plus grosses fortunes et les plus grandes chances du jeu, mis à jour à chaque visite.</p></div>
      <div class="toolbar" role="tablist" aria-label="Critère du classement">
        ${TABS.map(([v, l]) => `<button type="button" class="rank-tab" role="tab" data-rank-tab="${v}" aria-selected="${tab === v}">${l}</button>`).join('')}
      </div>
      <div class="panel" id="rank-list" aria-live="polite"><p class="muted">Chargement…</p></div>
    </section>`;
  }

  async function updateRanking(first) {
    const box = $('#rank-list');
    if (!box) return;
    const paint = () => $$('[data-rank-tab]').forEach(b => {
      const on = b.dataset.rankTab === S.rank.tab;
      b.setAttribute('aria-selected', String(on));
      b.setAttribute('aria-pressed', String(on));
    });

    if (first) {
      $$('[data-rank-tab]').forEach(b => b.addEventListener('click', () => {
        S.rank.tab = b.dataset.rankTab;
        paint();
        load();
      }));
    }
    paint();

    async function load() {
      const col = S.rank.tab;
      box.innerHTML = '<p class="muted">Chargement…</p>';
      const { data, error } = await sb.from('profiles')
        .select('username,balance,luck')
        .order(col, { ascending: false })
        .limit(50);
      if (error) {
        box.innerHTML = '<div class="empty">Classement indisponible pour le moment.</div>';
        return;
      }
      if (!data || !data.length) {
        box.innerHTML = '<div class="empty">Aucun joueur classé pour l\'instant.</div>';
        return;
      }
      const me = String((S.profile && S.profile.username) || '').toLowerCase();
      box.innerHTML = '<ol class="rank-list">' + data.map((p, i) => {
        const mine = me && String(p.username).toLowerCase() === me;
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);
        const value = col === 'luck' ? `🍀 +${pct(p.luck, 2)}` : `${COIN} ${num(p.balance)}`;
        return `<li class="rank-row${mine ? ' me' : ''}">
          <span class="rank-pos">${medal}</span>
          <span class="rank-name">${esc(p.username)}${mine ? '<span class="rank-me">toi</span>' : ''}</span>
          <span class="rank-value">${value}</span>
        </li>`;
      }).join('') + '</ol>';
    }

    await load();
  }

  return { renderRanking, updateRanking };
}
