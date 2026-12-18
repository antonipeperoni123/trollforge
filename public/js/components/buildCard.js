import { getChampion, getItem, getKeystone, getRuneTree, getSpell, getTrollMeta } from '../ddragon.js';
import { escapeHtml } from '../state.js';

export function renderTrollBadge(level) {
  const meta = getTrollMeta(level);
  const skulls = '🔥'.repeat(meta.level);
  return `<span class="troll-badge" style="color: ${meta.color};" title="${escapeHtml(meta.desc)}">${skulls} ${escapeHtml(meta.label)}</span>`;
}

export function renderBuildCard(build, { showOwnerActions = false, currentUserId = null } = {}) {
  const champ = getChampion(build.championId);
  const champName = champ ? champ.name : build.championId;
  const champIcon = champ ? champ.iconUrl : '';
  const isOwner = currentUserId && Number(build.authorId) === Number(currentUserId);

  const itemsHtml = (build.items || Array(6).fill(null))
    .slice(0, 6)
    .map((itemId, idx) => {
      if (!itemId) {
        return `<div class="item-slot-mini" title="Pusty slot ${idx + 1}">·</div>`;
      }
      const item = getItem(itemId);
      const itemTitle = item ? `${item.name} (${item.gold} zł)` : `Przedmiot #${itemId}`;
      const imgTag = item
        ? `<img src="${escapeHtml(item.iconUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" onerror="this.style.display='none'; this.parentElement.textContent='#${escapeHtml(itemId)}';" />`
        : `#${escapeHtml(itemId)}`;
      return `<div class="item-slot-mini" title="${escapeHtml(itemTitle)}">${imgTag}</div>`;
    })
    .join('');

  const keystone = getKeystone(build.keystoneId);
  const secTree = getRuneTree(build.secondaryRuneTree);
  const spell1 = getSpell(build.spell1Id);
  const spell2 = getSpell(build.spell2Id);

  const runesSpellsHtml = `
    <div class="runes-spells-mini">
      ${
        keystone
          ? `<img class="rune-mini" src="${escapeHtml(keystone.iconUrl)}" alt="${escapeHtml(keystone.name)}" title="Runa kluczowa: ${escapeHtml(keystone.name)}" />`
          : ''
      }
      ${
        secTree
          ? `<img class="rune-mini" style="width:24px;height:24px;" src="${escapeHtml(secTree.iconUrl)}" alt="${escapeHtml(secTree.name)}" title="Drugorzędna: ${escapeHtml(secTree.name)}" />`
          : ''
      }
      ${
        spell1
          ? `<img class="spell-mini" src="${escapeHtml(spell1.iconUrl)}" alt="${escapeHtml(spell1.name)}" title="${escapeHtml(spell1.name)}" />`
          : ''
      }
      ${
        spell2
          ? `<img class="spell-mini" src="${escapeHtml(spell2.iconUrl)}" alt="${escapeHtml(spell2.name)}" title="${escapeHtml(spell2.name)}" />`
          : ''
      }
    </div>
  `;

  const tagsHtml = (build.tags || []).length
    ? `<div class="tags-row">${build.tags
        .map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`)
        .join('')}</div>`
    : '';

  const ownerControlsHtml =
    showOwnerActions && isOwner
      ? `
      <div class="owner-actions">
        ${
          build.status === 'draft'
            ? `<button type="button" class="btn btn-success btn-xs" data-action="publish" data-id="${build.id}">Opublikuj innym</button>`
            : `<button type="button" class="btn btn-ghost btn-xs" data-action="unpublish" data-id="${build.id}">Cofnij do szkicu</button>`
        }
        <button type="button" class="btn btn-outline btn-xs" data-action="edit" data-id="${build.id}">Edytuj</button>
        <button type="button" class="btn btn-danger btn-xs" data-action="delete" data-id="${build.id}">Usuń</button>
      </div>
    `
      : '';

  const wins = Number(build.winCount || 0);
  const losses = Number(build.lossCount || 0);
  const totalGames = wins + losses;
  const wrPct = totalGames > 0 ? Math.round((wins / totalGames) * 100) : null;
  const wrHtml =
    build.status === 'published' && totalGames > 0
      ? `<span class="wr-pill ${wrPct >= 50 ? 'good' : 'bad'}" title="Winrate społeczności: ${wins} wygranych / ${losses} przegranych">${wrPct}% WR (${totalGames})</span>`
      : '';

  return `
    <article class="build-card ${build.status === 'draft' ? 'build-card-draft' : ''}" data-build-card="${build.id}">
      <div class="build-card-header">
        <a href="#/champion/${encodeURIComponent(build.championId)}" title="${escapeHtml(champName)}">
          ${
            champIcon
              ? `<img class="build-champ-icon" src="${escapeHtml(champIcon)}" alt="${escapeHtml(champName)}" loading="lazy" />`
              : `<div class="build-champ-icon" style="display:grid;place-items:center;font-weight:800;">${escapeHtml(champName.slice(0, 2))}</div>`
          }
        </a>
        <div class="build-header-info">
          <a href="#/build/${build.id}" class="build-card-title">${escapeHtml(build.title)}</a>
          <div class="build-meta-row">
            <strong>${escapeHtml(champName)}</strong>
            <span class="lane-badge">${escapeHtml(build.lane)}</span>
            ${wrHtml}
            ${
              showOwnerActions || build.status === 'draft'
                ? `<span class="status-badge ${build.status}">${build.status === 'draft' ? 'Szkic prywatny' : 'Opublikowany'}</span>`
                : ''
            }
          </div>
        </div>
        ${renderTrollBadge(build.trollLevel)}
      </div>

      <div class="build-loadout">
        <div class="items-strip">${itemsHtml}</div>
        ${runesSpellsHtml}
      </div>

      ${tagsHtml}

      <div class="build-card-footer">
        <div class="author-info">
          ${escapeHtml(build.authorName)} <span class="tag">${escapeHtml(build.authorTag || '')}</span>
        </div>
        <div class="card-stats-actions">
          ${
            build.status === 'published'
              ? `
            <button type="button" class="vote-btn ${build.hasVoted ? 'voted' : ''}" data-action="vote" data-id="${build.id}" title="Daj +1 Troll">
              ▲ <span data-vote-count="${build.id}">${build.voteCount}</span>
            </button>
            <a href="#/build/${build.id}" class="btn btn-ghost btn-xs" title="Komentarze">💬 ${build.commentCount}</a>
          `
              : ''
          }
          <a href="#/build/${build.id}" class="btn btn-outline btn-xs">Szczegóły</a>
        </div>
      </div>

      ${ownerControlsHtml}
    </article>
  `;
}
