import { getItem, getRune, getRuneTree, getSpell, renderStatsChipsHtml } from '../ddragon.js';
import { escapeHtml } from '../state.js';

let tooltipEl = null;
let currentTarget = null;

function ensureTooltip() {
  if (tooltipEl) return tooltipEl;
  tooltipEl = document.createElement('div');
  tooltipEl.id = 'tf-tooltip';
  tooltipEl.className = 'tf-tooltip hidden';
  tooltipEl.setAttribute('role', 'tooltip');
  document.body.appendChild(tooltipEl);
  return tooltipEl;
}

function buildContent(el) {
  if (el.dataset.ttItem) {
    const item = getItem(el.dataset.ttItem);
    if (!item) return null;
    const statsHtml = renderStatsChipsHtml([item.id]);
    const hasStats = !statsHtml.includes('stats-empty-hint');
    return `
      <div class="tt-head">
        <img src="${escapeHtml(item.iconUrl)}" alt="" />
        <div>
          <div class="tt-title">${escapeHtml(item.name)}</div>
          <div class="tt-gold">${item.gold.toLocaleString('pl-PL')} zł</div>
        </div>
      </div>
      ${hasStats ? `<div class="tt-stats">${statsHtml}</div>` : ''}
      ${item.plaintext ? `<div class="tt-desc">${escapeHtml(item.plaintext)}</div>` : item.description ? `<div class="tt-desc">${escapeHtml(item.description.slice(0, 180))}</div>` : ''}
    `;
  }

  if (el.dataset.ttRune) {
    const rune = getRune(el.dataset.ttRune);
    if (!rune) return null;
    return `
      <div class="tt-head">
        <img src="${escapeHtml(rune.iconUrl)}" alt="" class="round" />
        <div>
          <div class="tt-title">${escapeHtml(rune.name)}</div>
          <div class="tt-sub">${rune.slotIndex === 0 ? 'Runa kluczowa' : 'Runa'}</div>
        </div>
      </div>
      ${rune.shortDesc ? `<div class="tt-desc">${escapeHtml(rune.shortDesc.slice(0, 220))}</div>` : ''}
    `;
  }

  if (el.dataset.ttTree) {
    const tree = getRuneTree(el.dataset.ttTree);
    if (!tree) return null;
    return `
      <div class="tt-head">
        <img src="${escapeHtml(tree.iconUrl)}" alt="" class="round" />
        <div>
          <div class="tt-title">${escapeHtml(tree.name)}</div>
          <div class="tt-sub">Drzewko run</div>
        </div>
      </div>
    `;
  }

  if (el.dataset.ttSpell) {
    const spell = getSpell(el.dataset.ttSpell);
    if (!spell) return null;
    return `
      <div class="tt-head">
        <img src="${escapeHtml(spell.iconUrl)}" alt="" />
        <div>
          <div class="tt-title">${escapeHtml(spell.name)}</div>
          <div class="tt-sub">Czar przywoływacza</div>
        </div>
      </div>
      ${spell.description ? `<div class="tt-desc">${escapeHtml(spell.description.slice(0, 220))}</div>` : ''}
    `;
  }

  return null;
}

function positionTooltip(clientX, clientY) {
  const tip = ensureTooltip();
  const margin = 14;
  const rect = tip.getBoundingClientRect();
  let left = clientX + margin;
  let top = clientY + margin;

  if (left + rect.width > window.innerWidth - 12) {
    left = Math.max(12, clientX - rect.width - margin);
  }
  if (top + rect.height > window.innerHeight - 12) {
    top = Math.max(12, clientY - rect.height - margin);
  }

  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function hideTooltip() {
  currentTarget = null;
  if (tooltipEl) {
    tooltipEl.classList.add('hidden');
  }
}

export function initGlobalTooltips() {
  ensureTooltip();

  document.addEventListener('pointerover', (e) => {
    const target = e.target.closest?.('[data-tt-item], [data-tt-rune], [data-tt-tree], [data-tt-spell]');
    if (!target) return;
    if (target === currentTarget) return;
    const html = buildContent(target);
    if (!html) return;
    currentTarget = target;
    tooltipEl.innerHTML = html;
    tooltipEl.classList.remove('hidden');
    positionTooltip(e.clientX, e.clientY);
  });

  document.addEventListener('pointermove', (e) => {
    if (!currentTarget || !tooltipEl || tooltipEl.classList.contains('hidden')) return;
    positionTooltip(e.clientX, e.clientY);
  });

  document.addEventListener('pointerout', (e) => {
    if (!currentTarget) return;
    const related = e.relatedTarget?.closest?.('[data-tt-item], [data-tt-rune], [data-tt-tree], [data-tt-spell]');
    if (related !== currentTarget) {
      hideTooltip();
    }
  });

  window.addEventListener('scroll', hideTooltip, { passive: true });
  document.addEventListener('click', hideTooltip, { passive: true });
}
