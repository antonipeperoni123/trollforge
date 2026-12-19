import {
  computeBuildStats,
  getChampion,
  getItem,
  getKeystone,
  getRuneTree,
  getSpell,
  getTrollMeta,
} from '../ddragon.js';
import { state } from '../state.js';
import { showToast } from '../components/toast.js';

function slugify(str) {
  return String(str || 'build')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42) || 'build';
}

function aggregateItemsForBlock(itemIds) {
  const counts = new Map();
  for (const rawId of itemIds) {
    if (!rawId) continue;
    const id = String(rawId);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return Array.from(counts.entries()).map(([id, count]) => ({ id, count }));
}

export function buildLolItemSet(build) {
  const champ = getChampion(build.championId);
  const starterItems = (build.starterItems || []).filter(Boolean).map(String);
  const situationalItems = (build.situationalItems || []).filter(Boolean).map(String);
  const validItems = (build.items || []).filter(Boolean).map(String);
  const boots = [];
  const core = [];

  for (const id of validItems) {
    const item = getItem(id);
    if (item?.isBoot) boots.push(id);
    else core.push(id);
  }

  const blocks = [];
  if (starterItems.length) {
    blocks.push({
      type: 'TrollForge — Start',
      items: aggregateItemsForBlock(starterItems),
    });
  }
  if (boots.length) {
    blocks.push({
      type: 'TrollForge — Buty',
      items: aggregateItemsForBlock(boots),
    });
  }
  if (core.length) {
    blocks.push({
      type: `TrollForge — Główny build (${build.lane || 'ANY'})`,
      items: aggregateItemsForBlock(core),
    });
  }
  if (situationalItems.length) {
    blocks.push({
      type: 'TrollForge — Zamienniki sytuacyjne',
      items: aggregateItemsForBlock(situationalItems),
    });
  }
  if (!blocks.length) {
    blocks.push({
      type: 'TrollForge — Przedmioty',
      items: [],
    });
  }

  return {
    title: `TrollForge: ${build.title}`,
    associatedMaps: build.lane === 'ARAM' ? [12] : [11],
    associatedChampions: champ?.key ? [champ.key] : [],
    blocks,
  };
}

export async function copyLolItemSet(build) {
  const itemSet = buildLolItemSet(build);
  const json = JSON.stringify(itemSet, null, 2);
  try {
    await navigator.clipboard.writeText(json);
    showToast('Skopiowano zestaw JSON! W LoL-u: Kolekcja → Przedmioty → Importuj → Wklej.', 'success');
    return true;
  } catch {
    downloadLolItemSet(build);
    return false;
  }
}

export async function openLolExportModal(build) {
  const root = document.getElementById('modal-root');
  if (!root) return copyLolItemSet(build);

  const itemSet = buildLolItemSet(build);
  const json = JSON.stringify(itemSet, null, 2);
  let copied = false;
  try {
    await navigator.clipboard.writeText(json);
    copied = true;
  } catch {
    copied = false;
  }

  const close = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  const safeJson = json
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  root.innerHTML = `
    <div class="modal-backdrop" id="export-backdrop">
      <div class="modal-card" style="max-width:560px;" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h2 class="modal-title">Eksport do klienta LoL-a</h2>
          <button class="modal-close" id="export-close" aria-label="Zamknij">×</button>
        </div>
        <div class="modal-body">
          ${copied ? `<div class="demo-hint" style="margin-top:0;margin-bottom:14px;"><span>✅ <strong>JSON został już skopiowany do schowka!</strong></span></div>` : ''}
          <ol class="export-steps">
            <li>Otwórz klienta <strong>League of Legends</strong> i przejdź do zakładki <strong>Kolekcja → Przedmioty</strong>.</li>
            <li>Kliknij ikonę <strong>Importuj zestaw przedmiotów</strong> (strzałka w dół obok przycisku „+”) i wybierz <strong>Wklej skopiowany zestaw</strong> (lub plik <code>.json</code>).</li>
            <li>Zapisz zestaw — w sklepie podczas gry pojawi się automatycznie!</li>
          </ol>
          <pre class="export-json-preview">${safeJson}</pre>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost btn-sm" id="export-done">Zamknij</button>
          <div class="toolbar-group">
            <button type="button" class="btn btn-outline btn-sm" id="export-dl-btn">⬇ Pobierz .json</button>
            <button type="button" class="btn btn-gold btn-sm" id="export-copy-btn">📋 Skopiuj ponownie</button>
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#export-close')?.addEventListener('click', close);
  root.querySelector('#export-done')?.addEventListener('click', close);
  root.querySelector('#export-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'export-backdrop') close();
  });
  root.querySelector('#export-dl-btn')?.addEventListener('click', () => downloadLolItemSet(build));
  root.querySelector('#export-copy-btn')?.addEventListener('click', () => copyLolItemSet(build));
}

export function downloadLolItemSet(build) {
  const itemSet = buildLolItemSet(build);
  const json = JSON.stringify(itemSet, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `trollforge-${slugify(build.championId)}-${slugify(build.title)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Pobrano plik JSON do importu w kliencie LoL-a!', 'success');
}

/* ---------- Discord Share Card (HTML5 Canvas PNG) ---------- */

async function loadCanvasImage(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      if (typeof createImageBitmap === 'function') {
        return await createImageBitmap(blob);
      }
      const objUrl = URL.createObjectURL(blob);
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => {
          URL.revokeObjectURL(objUrl);
          resolve(el);
        };
        el.onerror = () => {
          URL.revokeObjectURL(objUrl);
          reject(new Error('img load error'));
        };
        el.src = objUrl;
      });
      return img;
    }
  } catch {
    // Fallback below
  }
  return null;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const iw = img.width;
  const ih = img.height;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) * 0.25;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let linesDrawn = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      linesDrawn += 1;
      if (linesDrawn >= maxLines) {
        let truncated = line;
        while (ctx.measureText(`${truncated}…`).width > maxWidth && truncated.length > 0) {
          truncated = truncated.slice(0, -1);
        }
        ctx.fillText(`${truncated}…`, x, y);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

export async function downloadBuildCardPng(build) {
  showToast('Generuję kartę PNG na Discorda...', 'info');
  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const champ = getChampion(build.championId);
  const champName = champ ? champ.name : build.championId;
  const trollMeta = getTrollMeta(build.trollLevel);
  const keystone = getKeystone(build.keystoneId);
  const secTree = getRuneTree(build.secondaryRuneTree);
  const spell1 = getSpell(build.spell1Id);
  const spell2 = getSpell(build.spell2Id);
  const itemIds = (build.items || Array(6).fill(null)).slice(0, 6);
  const statsInfo = computeBuildStats(itemIds);
  const patchVer = state.gameData?.version || '';

  // Preload images in parallel
  const [splashImg, champImg, keyImg, secImg, sp1Img, sp2Img, ...itemImgs] = await Promise.all([
    loadCanvasImage(champ?.splashUrl),
    loadCanvasImage(champ?.iconUrl),
    loadCanvasImage(keystone?.iconUrl),
    loadCanvasImage(secTree?.iconUrl),
    loadCanvasImage(spell1?.iconUrl),
    loadCanvasImage(spell2?.iconUrl),
    ...itemIds.map((id) => (id ? loadCanvasImage(getItem(id)?.iconUrl) : Promise.resolve(null))),
  ]);

  // Base background
  ctx.fillStyle = '#070b13';
  ctx.fillRect(0, 0, W, H);

  if (splashImg) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    drawCoverImage(ctx, splashImg, 0, 0, W, H);
    ctx.restore();
  }

  // Dark gradient scrim
  const gradX = ctx.createLinearGradient(0, 0, W, 0);
  gradX.addColorStop(0, 'rgba(7, 11, 19, 0.96)');
  gradX.addColorStop(0.58, 'rgba(9, 16, 29, 0.85)');
  gradX.addColorStop(1, 'rgba(7, 11, 19, 0.92)');
  ctx.fillStyle = gradX;
  ctx.fillRect(0, 0, W, H);

  const gradY = ctx.createLinearGradient(0, 0, 0, H);
  gradY.addColorStop(0, 'rgba(217, 70, 239, 0.14)');
  gradY.addColorStop(0.45, 'rgba(0, 0, 0, 0)');
  gradY.addColorStop(1, 'rgba(7, 11, 19, 0.94)');
  ctx.fillStyle = gradY;
  ctx.fillRect(0, 0, W, H);

  // Outer Hextech gold frame
  ctx.strokeStyle = 'rgba(200, 170, 110, 0.72)';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 18, 18, W - 36, H - 36, 22);
  ctx.stroke();

  // Top bar
  ctx.fillStyle = '#f0e6d2';
  ctx.font = '700 22px Georgia, serif';
  ctx.fillText('TROLLFORGE', 54, 68);

  if (patchVer) {
    ctx.fillStyle = '#0ac8b9';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(`PATCH ${patchVer}`, 225, 67);
  }

  // Lane badge top-right
  const laneText = String(build.lane || 'MID');
  ctx.font = '800 15px system-ui, sans-serif';
  const laneW = ctx.measureText(laneText).width + 26;
  drawRoundedRect(ctx, W - 54 - laneW, 44, laneW, 34, 8);
  ctx.fillStyle = 'rgba(200, 170, 110, 0.22)';
  ctx.fill();
  ctx.strokeStyle = '#c8aa6e';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#f0e6d2';
  ctx.fillText(laneText, W - 54 - laneW + 13, 66);

  // Troll badge left of lane
  const trollText = `${'🔥'.repeat(build.trollLevel)} ${trollMeta.label}`;
  ctx.font = '800 15px system-ui, sans-serif';
  const trollW = ctx.measureText(trollText).width + 26;
  const trollX = W - 54 - laneW - 14 - trollW;
  drawRoundedRect(ctx, trollX, 44, trollW, 34, 17);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fill();
  ctx.strokeStyle = trollMeta.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = trollMeta.color;
  ctx.fillText(trollText, trollX + 13, 66);

  // Champion portrait + Build title
  const heroY = 112;
  drawRoundedRect(ctx, 54, heroY, 108, 108, 16);
  ctx.fillStyle = '#0d1422';
  ctx.fill();
  if (champImg) {
    ctx.save();
    drawRoundedRect(ctx, 54, heroY, 108, 108, 16);
    ctx.clip();
    drawCoverImage(ctx, champImg, 54, heroY, 108, 108);
    ctx.restore();
  }
  ctx.strokeStyle = '#c8aa6e';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 54, heroY, 108, 108, 16);
  ctx.stroke();

  ctx.fillStyle = '#f0e6d2';
  ctx.font = '800 40px system-ui, sans-serif';
  const afterTitleY = wrapText(ctx, build.title, 186, heroY + 42, 690, 48, 2);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 20px system-ui, sans-serif';
  const authorLine = build.authorName
    ? `${champName}  •  Autor: ${build.authorName} ${build.authorTag || ''}`
    : `${champName}  •  Troll Roulette`;
  ctx.fillText(authorLine, 186, Math.max(afterTitleY + 4, heroY + 98));

  // Section label: 6 Items
  const itemsY = 278;
  ctx.fillStyle = '#c8aa6e';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(`6 PRZEDMIOTÓW  —  KOSZT: ${statsInfo.totalGold.toLocaleString('pl-PL')} ZŁ`, 54, itemsY - 14);

  const slotSize = 104;
  const slotGap = 14;
  for (let i = 0; i < 6; i++) {
    const sx = 54 + i * (slotSize + slotGap);
    drawRoundedRect(ctx, sx, itemsY, slotSize, slotSize, 12);
    ctx.fillStyle = 'rgba(7, 11, 19, 0.85)';
    ctx.fill();

    const img = itemImgs[i];
    if (img) {
      ctx.save();
      drawRoundedRect(ctx, sx, itemsY, slotSize, slotSize, 12);
      ctx.clip();
      ctx.drawImage(img, sx, itemsY, slotSize, slotSize);
      ctx.restore();
    } else if (itemIds[i]) {
      ctx.fillStyle = '#8b9ab2';
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(`#${itemIds[i]}`, sx + 22, itemsY + 58);
    }

    ctx.strokeStyle = itemIds[i] ? '#c8aa6e' : 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, sx, itemsY, slotSize, slotSize, 12);
    ctx.stroke();
  }

  // Right column card: Runes, Spells, Skills, Winrate
  const rx = 790;
  const ry = 264;
  const rw = 356;
  const rh = 248;
  drawRoundedRect(ctx, rx, ry, rw, rh, 16);
  ctx.fillStyle = 'rgba(13, 20, 34, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200, 170, 110, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#c8aa6e';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('RUNY & CZARY', rx + 22, ry + 32);

  // Keystone + secondary
  if (keyImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(rx + 52, ry + 80, 28, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(keyImg, rx + 24, ry + 52, 56, 56);
    ctx.restore();
  }
  ctx.strokeStyle = '#c8aa6e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(rx + 52, ry + 80, 28, 0, Math.PI * 2);
  ctx.stroke();

  if (secImg) {
    ctx.drawImage(secImg, rx + 92, ry + 62, 36, 36);
  }

  // Spells
  if (sp1Img) {
    ctx.save();
    drawRoundedRect(ctx, rx + 158, ry + 54, 52, 52, 8);
    ctx.clip();
    ctx.drawImage(sp1Img, rx + 158, ry + 54, 52, 52);
    ctx.restore();
  }
  if (sp2Img) {
    ctx.save();
    drawRoundedRect(ctx, rx + 222, ry + 54, 52, 52, 8);
    ctx.clip();
    ctx.drawImage(sp2Img, rx + 222, ry + 54, 52, 52);
    ctx.restore();
  }

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(keystone?.name || 'Runa główna', rx + 22, ry + 138);

  ctx.fillStyle = '#0ac8b9';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(`Skille: ${build.skillOrder || 'Q > W > E'}`, rx + 22, ry + 178);

  const wins = Number(build.winCount || 0);
  const losses = Number(build.lossCount || 0);
  const totalGames = wins + losses;
  if (totalGames > 0) {
    const wr = Math.round((wins / totalGames) * 100);
    ctx.fillStyle = wr >= 50 ? '#4ade80' : '#f87171';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText(`Winrate: ${wr}%  (${wins}W / ${losses}L)`, rx + 22, ry + 218);
  } else {
    ctx.fillStyle = '#8b9ab2';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('Brak zgłoszonych gier społeczności', rx + 22, ry + 218);
  }

  // Bottom stat chips
  const chipsY = 432;
  ctx.fillStyle = '#c8aa6e';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('SUMA STATYSTYK Z PRZEDMIOTÓW', 54, chipsY - 12);

  let cx = 54;
  let cy = chipsY;
  ctx.font = '700 15px system-ui, sans-serif';
  for (const entry of statsInfo.entries.slice(0, 9)) {
    const tw = ctx.measureText(entry.text).width + 24;
    if (cx + tw > 748) {
      cx = 54;
      cy += 42;
      if (cy > 515) break;
    }
    drawRoundedRect(ctx, cx, cy, tw, 32, 8);
    ctx.fillStyle = 'rgba(13, 20, 34, 0.9)';
    ctx.fill();
    ctx.strokeStyle = entry.color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = entry.color;
    ctx.fillText(entry.text, cx + 12, cy + 21);
    cx += tw + 10;
  }

  // Footer tags & watermark
  ctx.fillStyle = '#f0abfc';
  ctx.font = '700 14px system-ui, sans-serif';
  const tagsStr = (build.tags || []).slice(0, 4).map((t) => `#${t}`).join('   ');
  if (tagsStr) {
    ctx.fillText(tagsStr, 54, H - 52);
  }

  ctx.fillStyle = '#8b9ab2';
  ctx.font = '600 14px system-ui, sans-serif';
  const wm = 'TROLLFORGE  •  League of Legends Troll Builds';
  const wmW = ctx.measureText(wm).width;
  ctx.fillText(wm, W - 54 - wmW, H - 52);

  // Export PNG
  canvas.toBlob((blob) => {
    if (!blob) {
      showToast('Nie udało się wygenerować pliku PNG.', 'error');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trollforge-${slugify(build.championId)}-${slugify(build.title)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Pobrano kartę PNG gotową na Discorda!', 'success');
  }, 'image/png');
}
