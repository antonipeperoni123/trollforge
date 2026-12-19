import { api } from '../api.js';
import { computeBuildStats, getChampion, getItem, getKeystone, getSpell } from '../ddragon.js';
import { escapeHtml } from '../state.js';
import { renderTrollBadge } from '../components/buildCard.js';
import { showToast } from '../components/toast.js';

const COMPARE_STATS = [
  { key: 'ap', label: 'Moc um. (AP)', suffix: '', color: '#c084fc' },
  { key: 'ad', label: 'Obrażenia (AD)', suffix: '', color: '#fb923c' },
  { key: 'crit', label: 'Szansa na krytyk', suffix: '%', color: '#facc15' },
  { key: 'as', label: 'Prędkość ataku', suffix: '%', color: '#fbbf24' },
  { key: 'ah', label: 'Przyspieszenie (AH)', suffix: '', color: '#38bdf8' },
  { key: 'lethality', label: 'Destrukcja', suffix: '', color: '#f43f5e' },
  { key: 'magicPen', label: 'Przeb. magii', suffix: '', color: '#a855f7' },
  { key: 'magicPenPct', label: 'Przeb. magii (%)', suffix: '%', color: '#a855f7' },
  { key: 'armorPenPct', label: 'Przeb. pancerza (%)', suffix: '%', color: '#f97316' },
  { key: 'hp', label: 'Zdrowie (HP)', suffix: '', color: '#4ade80' },
  { key: 'armor', label: 'Pancerz', suffix: '', color: '#cbd5e1' },
  { key: 'mr', label: 'Odp. na magię (MR)', suffix: '', color: '#67e8f9' },
  { key: 'ms', label: 'Prędkość ruchu', suffix: '', color: '#2dd4bf' },
  { key: 'msPct', label: 'Prędkość ruchu (%)', suffix: '%', color: '#2dd4bf' },
  { key: 'lifesteal', label: 'Kradzież życia', suffix: '%', color: '#fb7185' },
  { key: 'omnivamp', label: 'Wszechwampiryzm', suffix: '%', color: '#f472b6' },
  { key: 'mana', label: 'Mana', suffix: '', color: '#60a5fa' },
];

export async function renderCompareView(container, initialParam = null, ctx = {}) {
  container.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Ładowanie buildów do porównania...</p></div>`;

  let builds = [];
  try {
    const res = await api.getBuilds({ sort: 'popular' });
    if (ctx.isStale?.()) return;
    builds = res.builds || [];
  } catch (err) {
    if (ctx.isStale?.()) return;
    container.innerHTML = `<div class="empty-state"><h3>Błąd ładowania</h3><p>${escapeHtml(err.message)}</p></div>`;
    return;
  }

  if (builds.length < 2) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Za mało opublikowanych buildów</h3>
        <p>Do porównania potrzebne są co najmniej 2 opublikowane buildy.</p>
        <a href="#/explore" class="btn btn-gold">Wróć do przeglądania</a>
      </div>
    `;
    return;
  }

  const parts = String(initialParam || '').split('/').filter(Boolean);
  let idA = Number(parts[0]) || builds[0].id;
  let idB = Number(parts[1]) || builds.find((b) => b.id !== idA)?.id || builds[1].id;
  if (!builds.some((b) => b.id === idA)) idA = builds[0].id;
  if (!builds.some((b) => b.id === idB)) idB = builds.find((b) => b.id !== idA)?.id || builds[0].id;

  function renderSideCard(build, statsInfo) {
    const champ = getChampion(build.championId);
    const keystone = getKeystone(build.keystoneId);
    const sp1 = getSpell(build.spell1Id);
    const sp2 = getSpell(build.spell2Id);
    const totalG = build.winCount + build.lossCount;
    const wr = totalG > 0 ? Math.round((build.winCount / totalG) * 100) : null;

    return `
      <div class="panel compare-side-card">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
          ${champ ? `<img src="${escapeHtml(champ.iconUrl)}" alt="" style="width:56px;height:56px;border-radius:10px;border:2px solid var(--gold);" />` : ''}
          <div style="min-width:0;flex:1;">
            <a href="#/build/${build.id}" style="font-size:16px;font-weight:800;color:var(--gold-bright);display:block;line-height:1.25;">${escapeHtml(build.title)}</a>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
              ${escapeHtml(champ?.name || build.championId)} • <span class="lane-badge">${escapeHtml(build.lane)}</span> •
              <a href="#/user/${encodeURIComponent(build.authorName)}" class="author-link">${escapeHtml(build.authorName)}</a>
            </div>
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          ${renderTrollBadge(build.trollLevel)}
          ${wr !== null ? `<span class="wr-pill ${wr >= 50 ? 'good' : 'bad'}">${wr}% WR (${totalG})</span>` : `<span class="role-pill">Brak gier</span>`}
          <span style="font-size:13px;font-weight:700;color:#facc15;margin-left:auto;">${statsInfo.totalGold.toLocaleString('pl-PL')} zł</span>
        </div>

        <div class="items-strip" style="margin-bottom:12px;">
          ${build.items
            .map((id) => {
              const item = id ? getItem(id) : null;
              return item
                ? `<div class="item-slot-mini" data-tt-item="${escapeHtml(item.id)}"><img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" /></div>`
                : `<div class="item-slot-mini">·</div>`;
            })
            .join('')}
        </div>

        <div style="display:flex;align-items:center;gap:8px;">
          ${keystone ? `<img class="rune-mini" src="${escapeHtml(keystone.iconUrl)}" alt="" data-tt-rune="${keystone.id}" />` : ''}
          ${sp1 ? `<img class="spell-mini" src="${escapeHtml(sp1.iconUrl)}" alt="" data-tt-spell="${escapeHtml(sp1.id)}" />` : ''}
          ${sp2 ? `<img class="spell-mini" src="${escapeHtml(sp2.iconUrl)}" alt="" data-tt-spell="${escapeHtml(sp2.id)}" />` : ''}
          <span style="margin-left:auto;font-size:12px;color:var(--cyan);font-weight:700;">${escapeHtml(build.skillOrder)}</span>
        </div>
      </div>
    `;
  }

  function render() {
    const buildA = builds.find((b) => b.id === idA) || builds[0];
    const buildB = builds.find((b) => b.id === idB) || builds[1];
    const statsA = computeBuildStats(buildA.items);
    const statsB = computeBuildStats(buildB.items);

    const activeRows = COMPARE_STATS.filter(
      (def) => (statsA.totals[def.key] || 0) > 0 || (statsB.totals[def.key] || 0) > 0
    );

    const optionsHtml = (selectedId) =>
      builds
        .map((b) => {
          const c = getChampion(b.championId);
          return `<option value="${b.id}" ${b.id === selectedId ? 'selected' : ''}>${escapeHtml(c?.name || b.championId)} — ${escapeHtml(b.title)} (${b.lane})</option>`;
        })
        .join('');

    const goldDiff = statsA.totalGold - statsB.totalGold;

    container.innerHTML = `
      <a href="#/explore" class="back-link">← Wróć do przeglądania</a>

      <section class="hero-card">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow" style="color:var(--cyan);">⚖ Analiza TrollForge</div>
            <h1 class="hero-title">Porównywarka Build vs Build</h1>
            <p class="hero-subtitle">Wybierz dowolne 2 opublikowane buildy i porównaj sumę statystyk, koszt w złocie, winrate oraz poziom trolla.</p>
          </div>
        </div>
      </section>

      <section class="toolbar" style="gap:10px;">
        <select id="cmp-select-a" class="select" style="flex:1;min-width:220px;">${optionsHtml(idA)}</select>
        <button type="button" class="btn btn-outline btn-sm" id="btn-cmp-swap" title="Zamień miejscami">⇄</button>
        <select id="cmp-select-b" class="select" style="flex:1;min-width:220px;">${optionsHtml(idB)}</select>
        <button type="button" class="btn btn-gold btn-sm" id="btn-cmp-copy" title="Kopiuj link do tego porównania">🔗 Link</button>
      </section>

      <div class="compare-grid">
        ${renderSideCard(buildA, statsA)}
        ${renderSideCard(buildB, statsB)}
      </div>

      <section class="panel">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <h2 class="panel-title" style="margin:0;">Porównanie statystyk (Build A vs Build B)</h2>
          <span style="font-size:13px;color:var(--text-soft);">
            Różnica kosztu:
            <strong style="color:${goldDiff < 0 ? '#4ade80' : goldDiff > 0 ? '#f87171' : 'var(--text-muted)'};">
              ${goldDiff === 0 ? 'identyczny' : `${goldDiff > 0 ? '+' : ''}${goldDiff.toLocaleString('pl-PL')} zł`}
            </strong>
          </span>
        </div>

        <div class="compare-table">
          ${
            activeRows.length
              ? activeRows
                  .map((def) => {
                    const a = statsA.totals[def.key] || 0;
                    const b = statsB.totals[def.key] || 0;
                    const max = Math.max(a, b, 1);
                    const pa = Math.round((a / max) * 100);
                    const pb = Math.round((b / max) * 100);
                    return `
                      <div class="cmp-row">
                        <div class="cmp-val cmp-left" style="color:${a >= b && a > 0 ? '#4ade80' : 'var(--text-soft)'};">${a}${def.suffix}</div>
                        <div class="cmp-bar-wrap left"><div class="cmp-bar" style="width:${pa}%;background:${def.color};"></div></div>
                        <div class="cmp-label">${escapeHtml(def.label)}</div>
                        <div class="cmp-bar-wrap right"><div class="cmp-bar" style="width:${pb}%;background:${def.color};"></div></div>
                        <div class="cmp-val cmp-right" style="color:${b >= a && b > 0 ? '#4ade80' : 'var(--text-soft)'};">${b}${def.suffix}</div>
                      </div>
                    `;
                  })
                  .join('')
              : `<div style="color:var(--text-muted);text-align:center;padding:18px;">Brak statystyk do porównania.</div>`
          }
        </div>
      </section>
    `;

    const syncUrl = () => {
      try {
        history.replaceState(null, '', `#/compare/${idA}/${idB}`);
      } catch {
        // ignore
      }
    };
    container.querySelector('#cmp-select-a')?.addEventListener('change', (e) => {
      idA = Number(e.target.value);
      syncUrl();
      render();
    });
    container.querySelector('#cmp-select-b')?.addEventListener('change', (e) => {
      idB = Number(e.target.value);
      syncUrl();
      render();
    });
    container.querySelector('#btn-cmp-swap')?.addEventListener('click', () => {
      const tmp = idA;
      idA = idB;
      idB = tmp;
      syncUrl();
      render();
    });
    container.querySelector('#btn-cmp-copy')?.addEventListener('click', async () => {
      const link = `${window.location.origin}/#/compare/${idA}/${idB}`;
      try {
        await navigator.clipboard.writeText(link);
        showToast('Link do porównania skopiowany do schowka!', 'success');
      } catch {
        showToast(link, 'info');
      }
    });
  }

  render();
}
