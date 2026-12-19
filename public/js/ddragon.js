const CACHE_PREFIX = 'trollforge_ddragon_v6_';
const DEFAULT_VERSION_FALLBACK = '14.24.1';
const CUSTOM_CHAMPION_ICONS = {
  Ivern: '/img/ivern-custom.jpg',
};

const ROLE_LABELS_PL = {
  Fighter: 'Wojownik',
  Mage: 'Mag',
  Assassin: 'Zabójca',
  Marksman: 'Strzelec',
  Support: 'Wsparcie',
  Tank: 'Obrońca',
};

const TROLL_META = {
  1: { level: 1, label: 'Off-Meta', color: '#22C55E', desc: 'Trochę dziwne, ale działa' },
  2: { level: 2, label: 'Lekki Troll', color: '#84CC16', desc: 'Zdziwiona drużyna, duży potencjał' },
  3: { level: 3, label: 'Certyfikowany Troll', color: '#F59E0B', desc: 'Koledzy już pytają „co budujesz?”' },
  4: { level: 4, label: 'Report x9', color: '#F97316', desc: 'Wysokie ryzyko pingu „?”' },
  5: { level: 5, label: 'Permaban Ryzyko', color: '#D946EF', desc: 'Czyste szaleństwo dla koneserów' },
};

export const PRESET_TAGS = [
  'Full AP',
  'Full Crit',
  'One-Shot',
  'Speed Demon',
  'On-Hit',
  'Tank',
  'Support Diff',
  'Działa w Ironie',
  '0% Winrate',
];

export const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'ARAM'];
export const SKILL_ORDERS = [
  'Q > W > E',
  'Q > E > W',
  'W > Q > E',
  'W > E > Q',
  'E > Q > W',
  'E > W > Q',
];

const SPELL_PRIORITY = [
  'SummonerFlash',
  'SummonerDot',
  'SummonerTeleport',
  'SummonerHaste',
  'SummonerExhaust',
  'SummonerBarrier',
  'SummonerHeal',
  'SummonerBoost',
  'SummonerSmite',
];

let cachedGameData = null;

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function classifyItem(item, rawItemMap = {}) {
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const totalGold = Number(item.gold?.total ?? 0);
  const isBoot = tags.includes('Boots');
  const intoList = Array.isArray(item.into) ? item.into : [];
  // Ignore Ornn masterwork upgrades (>=7000), unpurchasable evolutions, and champion-locked items
  const upgradesIntoPurchasable = intoList.some((nextId) => {
    const numNext = Number(nextId);
    if (!Number.isFinite(numNext) || numNext >= 7000) return false;
    const nextRaw = rawItemMap[String(nextId)];
    if (!nextRaw) return false;
    if (nextRaw.gold?.purchasable !== true || nextRaw.inStore === false) return false;
    if (nextRaw.requiredChampion || nextRaw.requiredAlly) return false;
    return Number(nextRaw.gold?.total ?? 0) > totalGold;
  });
  const isCompleted = (!upgradesIntoPurchasable && totalGold >= 1500) || (isBoot && totalGold >= 900);
  const isStarter =
    !isBoot &&
    totalGold > 0 &&
    totalGold <= 500 &&
    (tags.includes('Lane') || tags.includes('Jungle') || totalGold === 400 || totalGold === 450 || totalGold === 350);
  return {
    isBoot,
    isCompleted,
    isStarter,
    isAP: tags.includes('SpellDamage'),
    isAD: tags.includes('Damage'),
    isCrit: tags.includes('CriticalStrike'),
    isAS: tags.includes('AttackSpeed') || tags.includes('OnHit'),
    isTank: tags.includes('Health') || tags.includes('Armor') || tags.includes('SpellBlock'),
    isMS: tags.includes('NonbootsMovement') || isBoot,
    isComponent: !isCompleted,
  };
}

function parseItemStats(raw) {
  const s = raw?.stats || {};
  const stats = {
    ap: Math.round(Number(s.FlatMagicDamageMod || 0)),
    ad: Math.round(Number(s.FlatPhysicalDamageMod || 0)),
    crit: Math.round(Number(s.FlatCritChanceMod || 0) * 100),
    as: Math.round(Number(s.PercentAttackSpeedMod || 0) * 100),
    hp: Math.round(Number(s.FlatHPPoolMod || 0)),
    armor: Math.round(Number(s.FlatArmorMod || 0)),
    mr: Math.round(Number(s.FlatSpellBlockMod || 0)),
    ms: Math.round(Number(s.FlatMovementSpeedMod || 0)),
    msPct: Math.round(Number(s.PercentMovementSpeedMod || 0) * 100),
    mana: Math.round(Number(s.FlatMPPoolMod || 0)),
    lifesteal: Math.round(Number(s.PercentLifeStealMod || 0) * 100),
    ah: 0,
    lethality: 0,
    magicPen: 0,
    magicPenPct: 0,
    armorPenPct: 0,
    omnivamp: 0,
  };

  // Parse <stats>...</stats> HTML block from description (Polish pl_PL & English fallback)
  const desc = String(raw?.description || '');
  const match = desc.match(/<stats>([\s\S]*?)<\/stats>/i);
  if (match) {
    const lines = match[1]
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .split('\n')
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean);

    for (const line of lines) {
      const numMatch = line.match(/([+-]?\d+(?:[.,]\d+)?)\s*(%?)/);
      if (!numMatch) continue;
      const val = Math.round(parseFloat(numMatch[1].replace(',', '.')));
      const isPct = numMatch[2] === '%';
      if (!Number.isFinite(val) || val === 0) continue;

      if (line.includes('przyspieszeni') || line.includes('ability haste')) {
        stats.ah = Math.max(stats.ah, val);
      } else if (line.includes('destrukcj') || line.includes('lethality')) {
        stats.lethality = Math.max(stats.lethality, val);
      } else if (line.includes('przebici') && line.includes('magi')) {
        if (isPct) stats.magicPenPct = Math.max(stats.magicPenPct, val);
        else stats.magicPen = Math.max(stats.magicPen, val);
      } else if (line.includes('przebici') && line.includes('pancerz')) {
        stats.armorPenPct = Math.max(stats.armorPenPct, val);
      } else if (line.includes('wszechwampiryzm') || line.includes('omnivamp')) {
        stats.omnivamp = Math.max(stats.omnivamp, val);
      } else if (stats.ap === 0 && (line.includes('mocy umiejętności') || line.includes('ability power'))) {
        stats.ap = val;
      } else if (stats.ad === 0 && (line.includes('obrażeń od ataku') || line.includes('attack damage'))) {
        stats.ad = val;
      } else if (stats.crit === 0 && (line.includes('szansy na trafienie krytyczne') || line.includes('critical strike'))) {
        stats.crit = val;
      } else if (stats.as === 0 && (line.includes('prędkości ataku') || line.includes('attack speed'))) {
        stats.as = val;
      } else if (stats.hp === 0 && (line.includes('pkt. zdrowia') || line.includes('zdrowia') || line.includes('health')) && !isPct) {
        stats.hp = val;
      } else if (stats.armor === 0 && (line.includes('pancerza') || line.includes('armor')) && !line.includes('przebici')) {
        stats.armor = val;
      } else if (stats.mr === 0 && (line.includes('odporności na magię') || line.includes('magic resist'))) {
        stats.mr = val;
      } else if (stats.ms === 0 && !isPct && (line.includes('prędkości ruchu') || line.includes('move speed'))) {
        stats.ms = val;
      } else if (stats.msPct === 0 && isPct && (line.includes('prędkości ruchu') || line.includes('move speed'))) {
        stats.msPct = val;
      } else if (stats.mana === 0 && (line.includes('many') || line.includes('mana')) && !line.includes('regen')) {
        stats.mana = val;
      } else if (stats.lifesteal === 0 && (line.includes('kradzieży życia') || line.includes('life steal'))) {
        stats.lifesteal = val;
      }
    }
  }

  return stats;
}

function normalizeData(version, champJson, itemJson, runesJson, spellJson, isOfflineFallback = false) {
  const champions = Object.values(champJson.data || {})
    .map((c) => ({
      id: c.id,
      key: Number(c.key) || null,
      name: c.name,
      title: c.title,
      tags: Array.isArray(c.tags) ? c.tags : [],
      iconUrl:
        CUSTOM_CHAMPION_ICONS[c.id] ||
        `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${c.image.full}`,
      splashUrl: `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));

  const championsById = {};
  for (const c of champions) {
    championsById[c.id] = c;
  }

  const rawItemMap = itemJson.data || {};
  const allItemsById = {};
  const items = [];

  for (const [id, raw] of Object.entries(rawItemMap)) {
    const numId = Number(id);
    const totalGold = Number(raw.gold?.total ?? 0);
    const isSrMap = raw.maps ? raw.maps['11'] === true : true;
    const isAramMap = raw.maps ? raw.maps['12'] === true : false;
    const isAramOnly = !isSrMap && isAramMap;

    const normalized = {
      id: String(id),
      name: raw.name || `Przedmiot #${id}`,
      plaintext: raw.plaintext || '',
      description: stripHtml(raw.description || raw.plaintext || '').slice(0, 320),
      gold: totalGold,
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      iconUrl: `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${raw.image?.full || `${id}.png`}`,
      stats: parseItemStats(raw),
      isAramOnly,
      ...classifyItem(raw, rawItemMap),
    };
    allItemsById[normalized.id] = normalized;

    const isPurchasable = raw.gold ? raw.gold.purchasable === true : true;
    const inStore = raw.inStore !== false;
    const notChampLocked = !raw.requiredChampion && !raw.requiredAlly;
    const isNormalRange = Number.isFinite(numId) && numId > 0 && numId < 10000;
    const notTrinketOrConsumable =
      !normalized.tags.includes('Trinket') &&
      !normalized.tags.includes('Consumable') &&
      !normalized.tags.includes('Vision') &&
      totalGold > 0;

    if (
      isNormalRange &&
      (isSrMap || isAramOnly) &&
      isPurchasable &&
      inStore &&
      notChampLocked &&
      notTrinketOrConsumable
    ) {
      items.push(normalized);
    }
  }

  items.sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? -1 : 1;
    if (b.gold !== a.gold) return b.gold - a.gold;
    return a.name.localeCompare(b.name, 'pl');
  });

  const runeTrees = (Array.isArray(runesJson) ? runesJson : []).map((tree) => {
    const slots = (tree.slots || []).map((slot, slotIndex) =>
      (slot.runes || []).map((r) => ({
        id: Number(r.id),
        key: r.key,
        name: r.name,
        shortDesc: stripHtml(r.shortDesc || ''),
        iconUrl: `https://ddragon.leagueoflegends.com/cdn/img/${r.icon}`,
        treeId: Number(tree.id),
        slotIndex,
      }))
    );
    return {
      id: Number(tree.id),
      key: tree.key,
      name: tree.name,
      // NOTE: Rune icons on Data Dragon do NOT include the patch version segment.
      iconUrl: `https://ddragon.leagueoflegends.com/cdn/img/${tree.icon}`,
      keystones: slots[0] || [],
      slots,
    };
  });

  const runeTreesById = {};
  const keystonesById = {};
  const runesById = {};
  for (const tree of runeTrees) {
    runeTreesById[tree.id] = tree;
    for (const k of tree.keystones) {
      keystonesById[k.id] = k;
    }
    for (const row of tree.slots) {
      for (const r of row) {
        runesById[r.id] = r;
      }
    }
  }

  const spells = Object.values(spellJson.data || {})
    .filter((s) => !s.modes || s.modes.includes('CLASSIC'))
    .map((s) => ({
      id: s.id,
      name: s.name,
      description: stripHtml(s.description || ''),
      iconUrl: `https://ddragon.leagueoflegends.com/cdn/${version}/img/spell/${s.image?.full || `${s.id}.png`}`,
    }))
    .sort((a, b) => {
      const ia = SPELL_PRIORITY.indexOf(a.id);
      const ib = SPELL_PRIORITY.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name, 'pl');
    });

  const spellsById = {};
  for (const s of spells) {
    spellsById[s.id] = s;
  }

  return {
    version,
    isOfflineFallback,
    champions,
    championsById,
    items,
    allItemsById,
    runeTrees,
    runeTreesById,
    keystonesById,
    runesById,
    spells,
    spellsById,
  };
}

function buildOfflineFallback() {
  const v = DEFAULT_VERSION_FALLBACK;
  const fallbackChamps = [
    ['Aatrox', 'Aatrox', 'Ostrze Darkinów', ['Fighter', 'Tank']],
    ['Ahri', 'Ahri', 'Dziewięcioogoniasta Lisica', ['Mage', 'Assassin']],
    ['Alistar', 'Alistar', 'Minotaur', ['Tank', 'Support']],
    ['Amumu', 'Amumu', 'Smutna Mumia', ['Tank', 'Mage']],
    ['Blitzcrank', 'Blitzcrank', 'Wielki Golem Parowy', ['Tank', 'Fighter']],
    ['Braum', 'Braum', 'Serce Freljordu', ['Support', 'Tank']],
    ['ChoGath', "Cho'Gath", 'Postrach Pustki', ['Tank', 'Mage']],
    ['Darius', 'Darius', 'Ręka Noxusu', ['Fighter', 'Tank']],
    ['Draven', 'Draven', 'Wielki Oprawca', ['Marksman']],
    ['Ezreal', 'Ezreal', 'Odkrywca', ['Marksman', 'Mage']],
    ['Garen', 'Garen', 'Potęga Demacii', ['Fighter', 'Tank']],
    ['Jax', 'Jax', 'Mistrz Broni', ['Fighter', 'Assassin']],
    ['Jhin', 'Jhin', 'Wirtuoz', ['Marksman', 'Mage']],
    ['Jinx', 'Jinx', 'Wystrzałowa Wariatka', ['Marksman']],
    ['LeeSin', 'Lee Sin', 'Ślepy Mnich', ['Fighter', 'Assassin']],
    ['Lux', 'Lux', 'Pani Jasności', ['Mage', 'Support']],
    ['Malphite', 'Malphite', 'Okruch Monolitu', ['Tank', 'Mage']],
    ['MasterYi', 'Master Yi', 'Mistrz Wuju', ['Assassin', 'Fighter']],
    ['Nasus', 'Nasus', 'Kustosz Pustyni', ['Fighter', 'Tank']],
    ['Nunu', 'Nunu i Willump', 'Chłopiec i Yeti', ['Tank', 'Mage']],
    ['Pyke', 'Pyke', 'Rozpruwacz z Krwawego Portu', ['Support', 'Assassin']],
    ['Rammus', 'Rammus', 'Pancernik', ['Tank', 'Fighter']],
    ['Shaco', 'Shaco', 'Demoniczny Błazen', ['Assassin']],
    ['Singed', 'Singed', 'Szalony Chemik', ['Tank', 'Mage']],
    ['Sion', 'Sion', 'Nieumarły Niszczyciel', ['Tank', 'Fighter']],
    ['Teemo', 'Teemo', 'Chyży Zwiadowca', ['Marksman', 'Assassin']],
    ['Thresh', 'Thresh', 'Strażnik Łańcuchów', ['Support', 'Fighter']],
    ['Vayne', 'Vayne', 'Nocna Łowczyni', ['Marksman', 'Assassin']],
    ['Yasuo', 'Yasuo', 'Pokutnik', ['Fighter', 'Assassin']],
    ['Yuumi', 'Yuumi', 'Magiczna Kotka', ['Support', 'Mage']],
    ['Zed', 'Zed', 'Władca Cieni', ['Assassin']],
  ];

  const fallbackKeys = {
    Aatrox: 266, Ahri: 103, Alistar: 12, Amumu: 32, Blitzcrank: 53, Braum: 201,
    ChoGath: 31, Darius: 122, Draven: 119, Ezreal: 81, Garen: 86, Jax: 24,
    Jhin: 202, Jinx: 222, LeeSin: 64, Lux: 99, Malphite: 54, MasterYi: 11,
    Nasus: 75, Nunu: 20, Pyke: 555, Rammus: 33, Shaco: 35, Singed: 27,
    Sion: 14, Teemo: 17, Thresh: 412, Vayne: 67, Yasuo: 157, Yuumi: 350, Zed: 238,
  };
  const champData = {};
  for (const [id, name, title, tags] of fallbackChamps) {
    champData[id] = { id, key: fallbackKeys[id] || null, name, title, tags, image: { full: `${id}.png` } };
  }

  const fallbackItems = [
    ['3089', 'Zabójczy Kapelusz Rabadona', 3600, ['SpellDamage']],
    ['3157', 'Klepsydra Zhonyi', 3250, ['SpellDamage', 'Armor']],
    ['3135', 'Kostur Pustki', 3000, ['SpellDamage']],
    ['3100', 'Zmora Licza', 2900, ['SpellDamage', 'NonbootsMovement']],
    ['3115', 'Ząb Nashora', 2900, ['SpellDamage', 'AttackSpeed']],
    ['3165', 'Morellonomicon', 2850, ['SpellDamage', 'Health']],
    ['3116', 'Kryształowy Kostur Rylai', 2600, ['SpellDamage', 'Health']],
    ['3020', 'Obuwie Maga', 1100, ['Boots', 'SpellDamage']],
    ['3006', 'Nagolenniki Berserkera', 1100, ['Boots', 'AttackSpeed']],
    ['3009', 'Buty Prędkości', 1000, ['Boots']],
    ['3031', 'Ostrze Nieskończoności', 3600, ['Damage', 'CriticalStrike']],
    ['3094', 'Ognista Armata', 2650, ['AttackSpeed', 'CriticalStrike', 'NonbootsMovement']],
    ['3046', 'Widmowy Tancerz', 2650, ['AttackSpeed', 'CriticalStrike', 'NonbootsMovement']],
    ['3036', 'Pozdrowienia Lorda Dominika', 3000, ['Damage', 'CriticalStrike']],
    ['3153', 'Ostrze Zniszczonego Króla', 3200, ['Damage', 'AttackSpeed', 'OnHit']],
    ['3124', 'Ostrze Gniewu Guinsoo', 3000, ['Damage', 'SpellDamage', 'AttackSpeed', 'OnHit']],
    ['3091', 'Koniec Rozumu', 2800, ['AttackSpeed', 'SpellBlock', 'OnHit']],
    ['3087', 'Kosa Statikka', 2700, ['Damage', 'AttackSpeed', 'NonbootsMovement']],
    ['3078', 'Moc Trójcy', 3333, ['Damage', 'AttackSpeed', 'Health']],
    ['3072', 'Krwiopijec', 3400, ['Damage']],
    ['3742', 'Pancerz Umrzyka', 2900, ['Health', 'Armor', 'NonbootsMovement']],
    ['3083', 'Plemienna Zbroja', 3100, ['Health']],
    ['3068', 'Egida Słonecznego Ognia', 2900, ['Health', 'Armor']],
    ['3065', 'Oblicze Ducha', 2700, ['Health', 'SpellBlock']],
    ['3075', 'Kolczasta Kolczuga', 2450, ['Health', 'Armor']],
    ['3142', 'Widmowe Ostrze Youmuu', 2800, ['Damage', 'NonbootsMovement']],
    ['3070', 'Łza Bogini', 400, ['Mana']],
    ['1042', 'Sztylet', 250, ['AttackSpeed']],
    ['1052', 'Wzmacniająca Księga', 400, ['SpellDamage']],
  ];

  const itemData = {};
  for (const [id, name, total, tags] of fallbackItems) {
    itemData[id] = {
      name,
      plaintext: name,
      description: `${name} — dane offline.`,
      gold: { total, purchasable: true },
      tags,
      maps: { '11': true },
      image: { full: `${id}.png` },
    };
  }

  const runesJson = [
    {
      id: 8000,
      key: 'Precision',
      name: 'Precyzja',
      icon: 'perk-images/Styles/7201_Precision.png',
      slots: [
        {
          runes: [
            { id: 8005, key: 'PressTheAttack', name: 'Do Ataku', icon: 'perk-images/Styles/Precision/PressTheAttack/PressTheAttack.png' },
            { id: 8008, key: 'LethalTempo', name: 'Zabójcze Tempo', icon: 'perk-images/Styles/Precision/LethalTempo/LethalTempoTemp.png' },
            { id: 8021, key: 'FleetFootwork', name: 'Zwinne Nogi', icon: 'perk-images/Styles/Precision/FleetFootwork/FleetFootwork.png' },
            { id: 8010, key: 'Conqueror', name: 'Zdobywca', icon: 'perk-images/Styles/Precision/Conqueror/Conqueror.png' },
          ],
        },
      ],
    },
    {
      id: 8100,
      key: 'Domination',
      name: 'Dominacja',
      icon: 'perk-images/Styles/7200_Domination.png',
      slots: [
        {
          runes: [
            { id: 8112, key: 'Electrocute', name: 'Elektryzacja', icon: 'perk-images/Styles/Domination/Electrocute/Electrocute.png' },
            { id: 8128, key: 'DarkHarvest', name: 'Mroczne Żniwa', icon: 'perk-images/Styles/Domination/DarkHarvest/DarkHarvest.png' },
            { id: 9923, key: 'HailOfBlades', name: 'Nawałnica Mieczy', icon: 'perk-images/Styles/Domination/HailOfBlades/HailOfBlades.png' },
          ],
        },
      ],
    },
    {
      id: 8200,
      key: 'Sorcery',
      name: 'Czarnoksięstwo',
      icon: 'perk-images/Styles/7202_Sorcery.png',
      slots: [
        {
          runes: [
            { id: 8214, key: 'SummonAery', name: 'Przywołanie Aery', icon: 'perk-images/Styles/Sorcery/SummonAery/SummonAery.png' },
            { id: 8229, key: 'ArcaneComet', name: 'Ezoteryczna Kometa', icon: 'perk-images/Styles/Sorcery/ArcaneComet/ArcaneComet.png' },
            { id: 8230, key: 'PhaseRush', name: 'Pęd Fazowy', icon: 'perk-images/Styles/Sorcery/PhaseRush/PhaseRush.png' },
          ],
        },
      ],
    },
    {
      id: 8400,
      key: 'Resolve',
      name: 'Determinacja',
      icon: 'perk-images/Styles/7204_Resolve.png',
      slots: [
        {
          runes: [
            { id: 8437, key: 'GraspOfTheUndying', name: 'Uścisk Nieumarłego', icon: 'perk-images/Styles/Resolve/GraspOfTheUndying/GraspOfTheUndying.png' },
            { id: 8439, key: 'Aftershock', name: 'Reperkusje', icon: 'perk-images/Styles/Resolve/VeteranAftershock/VeteranAftershock.png' },
            { id: 8465, key: 'Guardian', name: 'Opiekun', icon: 'perk-images/Styles/Resolve/Guardian/Guardian.png' },
          ],
        },
      ],
    },
    {
      id: 8300,
      key: 'Inspiration',
      name: 'Inspiracja',
      icon: 'perk-images/Styles/7203_Whimsy.png',
      slots: [
        {
          runes: [
            { id: 8351, key: 'GlacialAugment', name: 'Lodowcowe Ulepszenie', icon: 'perk-images/Styles/Inspiration/GlacialAugment/GlacialAugment.png' },
            { id: 8360, key: 'UnsealedSpellbook', name: 'Rozpieczętowana Księga Czarów', icon: 'perk-images/Styles/Inspiration/UnsealedSpellbook/UnsealedSpellbook.png' },
            { id: 8369, key: 'FirstStrike', name: 'Pierwsze Uderzenie', icon: 'perk-images/Styles/Inspiration/FirstStrike/FirstStrike.png' },
          ],
        },
      ],
    },
  ];

  const spellData = {
    SummonerFlash: { id: 'SummonerFlash', name: 'Błysk', image: { full: 'SummonerFlash.png' }, modes: ['CLASSIC'] },
    SummonerDot: { id: 'SummonerDot', name: 'Podpalenie', image: { full: 'SummonerDot.png' }, modes: ['CLASSIC'] },
    SummonerTeleport: { id: 'SummonerTeleport', name: 'Teleportacja', image: { full: 'SummonerTeleport.png' }, modes: ['CLASSIC'] },
    SummonerHaste: { id: 'SummonerHaste', name: 'Duch', image: { full: 'SummonerHaste.png' }, modes: ['CLASSIC'] },
    SummonerExhaust: { id: 'SummonerExhaust', name: 'Wyczerpanie', image: { full: 'SummonerExhaust.png' }, modes: ['CLASSIC'] },
    SummonerBarrier: { id: 'SummonerBarrier', name: 'Bariera', image: { full: 'SummonerBarrier.png' }, modes: ['CLASSIC'] },
    SummonerHeal: { id: 'SummonerHeal', name: 'Uzdrowienie', image: { full: 'SummonerHeal.png' }, modes: ['CLASSIC'] },
    SummonerBoost: { id: 'SummonerBoost', name: 'Oczyszczenie', image: { full: 'SummonerBoost.png' }, modes: ['CLASSIC'] },
    SummonerSmite: { id: 'SummonerSmite', name: 'Porażenie', image: { full: 'SummonerSmite.png' }, modes: ['CLASSIC'] },
  };

  return normalizeData(v, { data: champData }, { data: itemData }, runesJson, { data: spellData }, true);
}

function readCache(version) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + version);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.champions?.length || !parsed.items?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(version, normalized) {
  try {
    // Clear old versions to keep localStorage tidy
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX) && k !== CACHE_PREFIX + version) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) localStorage.removeItem(k);
    localStorage.setItem(CACHE_PREFIX + version, JSON.stringify(normalized));
  } catch {
    // Storage quota exceeded — ignore safely
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function loadGameData(forceRefresh = false) {
  if (cachedGameData && !forceRefresh) return cachedGameData;

  try {
    const versions = await fetchJsonWithTimeout('https://ddragon.leagueoflegends.com/api/versions.json');
    const latestVersion = Array.isArray(versions) && versions[0] ? versions[0] : DEFAULT_VERSION_FALLBACK;

    if (!forceRefresh) {
      const cached = readCache(latestVersion);
      if (cached) {
        cachedGameData = cached;
        return cached;
      }
    }

    const base = `https://ddragon.leagueoflegends.com/cdn/${latestVersion}/data/pl_PL`;
    const [champJson, itemJson, runesJson, spellJson] = await Promise.all([
      fetchJsonWithTimeout(`${base}/champion.json`),
      fetchJsonWithTimeout(`${base}/item.json`),
      fetchJsonWithTimeout(`${base}/runesReforged.json`),
      fetchJsonWithTimeout(`${base}/summoner.json`),
    ]);

    const normalized = normalizeData(latestVersion, champJson, itemJson, runesJson, spellJson, false);
    writeCache(latestVersion, normalized);
    cachedGameData = normalized;
    return normalized;
  } catch (err) {
    console.warn('Data Dragon fetch failed, using offline fallback:', err);
    const fallback = buildOfflineFallback();
    cachedGameData = fallback;
    return fallback;
  }
}

export function getChampion(id) {
  if (!cachedGameData || !id) return null;
  return cachedGameData.championsById[id] || null;
}

export function getItem(id) {
  if (!cachedGameData || !id) return null;
  return cachedGameData.allItemsById[String(id)] || null;
}

export function getRuneTree(id) {
  if (!cachedGameData || !id) return null;
  return cachedGameData.runeTreesById[Number(id)] || null;
}

export function getKeystone(id) {
  if (!cachedGameData || !id) return null;
  return cachedGameData.keystonesById[Number(id)] || null;
}

export function getRune(id) {
  if (!cachedGameData || !id) return null;
  return cachedGameData.runesById?.[Number(id)] || cachedGameData.keystonesById?.[Number(id)] || null;
}

export const STAT_SHARD_ROWS = [
  [
    { key: 'adaptive', label: '+9 Siła adapt.', icon: '⚔' },
    { key: 'as', label: '+10% AS', icon: '⚡' },
    { key: 'ah', label: '+8 AH', icon: '⏱' },
  ],
  [
    { key: 'adaptive', label: '+9 Siła adapt.', icon: '⚔' },
    { key: 'ms', label: '+2% MS', icon: '💨' },
    { key: 'hp_scale', label: '+10–180 HP', icon: '📈' },
  ],
  [
    { key: 'hp_flat', label: '+65 HP', icon: '❤' },
    { key: 'tenacity', label: '+10% Nieust.', icon: '🛡' },
    { key: 'hp_scale', label: '+10–180 HP', icon: '📈' },
  ],
];

const SHARD_LOOKUP = {
  adaptive: { key: 'adaptive', label: '+9 Siła adaptacyjna', icon: '⚔' },
  as: { key: 'as', label: '+10% Prędkości ataku', icon: '⚡' },
  ah: { key: 'ah', label: '+8 Przyspieszenia um.', icon: '⏱' },
  ms: { key: 'ms', label: '+2% Prędkości ruchu', icon: '💨' },
  hp_flat: { key: 'hp_flat', label: '+65 Zdrowia', icon: '❤' },
  hp_scale: { key: 'hp_scale', label: '+10–180 Zdrowia (skal.)', icon: '📈' },
  tenacity: { key: 'tenacity', label: '+10% Nieustępliwości', icon: '🛡' },
};

export function getShardInfo(key) {
  return SHARD_LOOKUP[key] || null;
}

export function generateSkillLevels(skillOrder = 'Q > W > E') {
  const parts = String(skillOrder || 'Q > W > E')
    .split('>')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => ['Q', 'W', 'E'].includes(s));
  const [first, second, third] = parts.length === 3 ? parts : ['Q', 'W', 'E'];

  const counts = { Q: 0, W: 0, E: 0, R: 0 };
  const levels = [];
  for (let lvl = 1; lvl <= 18; lvl++) {
    if (lvl === 6 || lvl === 11 || lvl === 16) {
      levels.push('R');
      counts.R += 1;
      continue;
    }
    if (lvl === 1) {
      levels.push(first);
      counts[first] += 1;
      continue;
    }
    if (lvl === 2) {
      levels.push(second);
      counts[second] += 1;
      continue;
    }
    if (lvl === 3) {
      levels.push(third);
      counts[third] += 1;
      continue;
    }
    const maxAllowed = Math.min(5, Math.ceil(lvl / 2));
    if (counts[first] < maxAllowed) {
      levels.push(first);
      counts[first] += 1;
    } else if (counts[second] < maxAllowed) {
      levels.push(second);
      counts[second] += 1;
    } else if (counts[third] < 5) {
      levels.push(third);
      counts[third] += 1;
    } else {
      const rem = [first, second, third].find((k) => counts[k] < 5) || first;
      levels.push(rem);
      counts[rem] += 1;
    }
  }
  return levels;
}

export function getSpell(id) {
  if (!cachedGameData || !id) return null;
  return cachedGameData.spellsById[id] || null;
}

export function formatRolePl(tag) {
  return ROLE_LABELS_PL[tag] || tag;
}

export function getTrollMeta(level) {
  const n = Math.min(5, Math.max(1, Number(level) || 3));
  return TROLL_META[n];
}

export function shortPatch(version) {
  const parts = String(version || '').trim().split('.');
  if (parts.length >= 2 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
    return `${parts[0]}.${parts[1]}`;
  }
  return String(version || '').trim();
}

export function isOutdatedPatch(buildPatch, currentVersion) {
  const bp = shortPatch(buildPatch);
  const cv = shortPatch(currentVersion);
  if (!bp || !cv) return false;
  return bp !== cv;
}

const STAT_DEFS = [
  { key: 'ap', label: 'AP', suffix: '', color: '#c084fc' },
  { key: 'ad', label: 'AD', suffix: '', color: '#fb923c' },
  { key: 'crit', label: 'Krytyk', suffix: '%', color: '#facc15' },
  { key: 'as', label: 'AS', suffix: '%', color: '#fbbf24' },
  { key: 'ah', label: 'AH', suffix: '', color: '#38bdf8' },
  { key: 'lethality', label: 'Destrukcja', suffix: '', color: '#f43f5e' },
  { key: 'magicPen', label: 'Przeb. Mag.', suffix: '', color: '#a855f7' },
  { key: 'magicPenPct', label: 'Przeb. Mag.', suffix: '%', color: '#a855f7' },
  { key: 'armorPenPct', label: 'Przeb. Panc.', suffix: '%', color: '#f97316' },
  { key: 'hp', label: 'HP', suffix: '', color: '#4ade80' },
  { key: 'armor', label: 'Pancerz', suffix: '', color: '#cbd5e1' },
  { key: 'mr', label: 'MR', suffix: '', color: '#67e8f9' },
  { key: 'ms', label: 'MS', suffix: '', color: '#2dd4bf' },
  { key: 'msPct', label: 'MS', suffix: '%', color: '#2dd4bf' },
  { key: 'lifesteal', label: 'LS', suffix: '%', color: '#fb7185' },
  { key: 'omnivamp', label: 'Wszechwamp.', suffix: '%', color: '#f472b6' },
  { key: 'mana', label: 'Mana', suffix: '', color: '#60a5fa' },
];

export function computeBuildStats(itemIds = []) {
  const totals = {};
  for (const def of STAT_DEFS) totals[def.key] = 0;
  let totalGold = 0;

  for (const rawId of itemIds) {
    if (!rawId) continue;
    const item = getItem(rawId);
    if (!item) continue;
    totalGold += Number(item.gold || 0);
    const s = item.stats || {};
    for (const def of STAT_DEFS) {
      totals[def.key] += Number(s[def.key] || 0);
    }
  }

  // Cap display values naturally only where helpful? Keep raw totals accurate so 6x Zeal shows meme numbers!
  const entries = STAT_DEFS.filter((def) => totals[def.key] > 0).map((def) => ({
    key: def.key,
    label: def.label,
    value: totals[def.key],
    suffix: def.suffix,
    text: `+${totals[def.key]}${def.suffix} ${def.label}`,
    color: def.color,
  }));

  return { totalGold, totals, entries };
}

export function renderStatsChipsHtml(itemIds = []) {
  const { entries } = computeBuildStats(itemIds);
  if (!entries.length) {
    return `<div class="stats-empty-hint">Dodaj przedmioty, aby zobaczyć sumę statystyk.</div>`;
  }
  return `
    <div class="stats-chips-row">
      ${entries
        .map(
          (e) =>
            `<span class="stat-chip" style="border-color:${e.color}55;color:${e.color};background:${e.color}18;">${e.text}</span>`
        )
        .join('')}
    </div>
  `;
}
