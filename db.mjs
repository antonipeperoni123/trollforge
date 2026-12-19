import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, 'data', 'trollbuilds.db');
const DB_PATH = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    username_lower TEXT NOT NULL UNIQUE,
    riot_tag TEXT NOT NULL DEFAULT '#EUNE',
    role TEXT NOT NULL DEFAULT 'user',
    is_banned INTEGER NOT NULL DEFAULT 0,
    ban_reason TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS builds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    champion_id TEXT NOT NULL,
    title TEXT NOT NULL,
    lane TEXT NOT NULL,
    troll_level INTEGER NOT NULL DEFAULT 3,
    items_json TEXT NOT NULL,
    primary_rune_tree INTEGER,
    keystone_id INTEGER,
    secondary_rune_tree INTEGER,
    spell1_id TEXT,
    spell2_id TEXT,
    skill_order TEXT NOT NULL DEFAULT 'Q > W > E',
    tags_json TEXT NOT NULL DEFAULT '[]',
    guide TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS votes (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    build_id INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, build_id)
  );

  CREATE TABLE IF NOT EXISTS bookmarks (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    build_id INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, build_id)
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    build_id INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS match_reports (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    build_id INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
    result TEXT NOT NULL CHECK(result IN ('win', 'loss')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, build_id)
  );

  CREATE TABLE IF NOT EXISTS reactions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    build_id INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('ping', 'iq', 'report')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, build_id, kind)
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK(target_type IN ('build', 'comment')),
    target_id INTEGER NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved', 'dismissed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id INTEGER,
    summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_builds_champ_status ON builds(champion_id, status);
  CREATE INDEX IF NOT EXISTS idx_builds_author ON builds(author_id);
  CREATE INDEX IF NOT EXISTS idx_comments_build ON comments(build_id);
  CREATE INDEX IF NOT EXISTS idx_match_reports_build ON match_reports(build_id);
  CREATE INDEX IF NOT EXISTS idx_reactions_build ON reactions(build_id);
  CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
`);

// Non-destructive migrations for existing databases
{
  const cols = new Set(
    db
      .prepare(`PRAGMA table_info(users)`)
      .all()
      .map((c) => c.name)
  );
  if (!cols.has('role')) {
    db.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`);
  }
  if (!cols.has('is_banned')) {
    db.exec(`ALTER TABLE users ADD COLUMN is_banned INTEGER NOT NULL DEFAULT 0`);
  }
  if (!cols.has('ban_reason')) {
    db.exec(`ALTER TABLE users ADD COLUMN ban_reason TEXT NOT NULL DEFAULT ''`);
  }
  if (!cols.has('avatar_champion')) {
    db.exec(`ALTER TABLE users ADD COLUMN avatar_champion TEXT NOT NULL DEFAULT ''`);
  }
  if (!cols.has('main_lane')) {
    db.exec(`ALTER TABLE users ADD COLUMN main_lane TEXT NOT NULL DEFAULT ''`);
  }
  if (!cols.has('bio')) {
    db.exec(`ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''`);
  }

  const buildCols = new Set(
    db
      .prepare(`PRAGMA table_info(builds)`)
      .all()
      .map((c) => c.name)
  );
  if (!buildCols.has('starter_items_json')) {
    db.exec(`ALTER TABLE builds ADD COLUMN starter_items_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!buildCols.has('situational_items_json')) {
    db.exec(`ALTER TABLE builds ADD COLUMN situational_items_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!buildCols.has('runes_json')) {
    db.exec(`ALTER TABLE builds ADD COLUMN runes_json TEXT NOT NULL DEFAULT '{}'`);
  }
  if (!buildCols.has('skill_levels_json')) {
    db.exec(`ALTER TABLE builds ADD COLUMN skill_levels_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!buildCols.has('is_featured')) {
    db.exec(`ALTER TABLE builds ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0`);
  }
  if (!buildCols.has('patch_version')) {
    db.exec(`ALTER TABLE builds ADD COLUMN patch_version TEXT NOT NULL DEFAULT ''`);
  }

  const matchCols = new Set(
    db
      .prepare(`PRAGMA table_info(match_reports)`)
      .all()
      .map((c) => c.name)
  );
  if (!matchCols.has('kills')) {
    db.exec(`ALTER TABLE match_reports ADD COLUMN kills INTEGER`);
  }
  if (!matchCols.has('deaths')) {
    db.exec(`ALTER TABLE match_reports ADD COLUMN deaths INTEGER`);
  }
  if (!matchCols.has('assists')) {
    db.exec(`ALTER TABLE match_reports ADD COLUMN assists INTEGER`);
  }
  if (!matchCols.has('game_mode')) {
    db.exec(`ALTER TABLE match_reports ADD COLUMN game_mode TEXT NOT NULL DEFAULT ''`);
  }
  if (!matchCols.has('note')) {
    db.exec(`ALTER TABLE match_reports ADD COLUMN note TEXT NOT NULL DEFAULT ''`);
  }
}

export function normalizeText(str) {
  return String(str ?? '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, keyBuf.length);
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function sanitizeUser(row) {
  if (!row) return null;
  const role = row.role === 'admin' ? 'admin' : 'user';
  return {
    id: Number(row.id),
    username: row.username,
    riotTag: row.riot_tag,
    role,
    isAdmin: role === 'admin',
    isBanned: Boolean(row.is_banned),
    banReason: row.ban_reason || '',
    avatarChampion: row.avatar_champion || '',
    mainLane: row.main_lane || '',
    bio: row.bio || '',
    createdAt: row.created_at,
  };
}

function normalizeRiotTag(tag) {
  const raw = String(tag || '#EUNE').trim().replace(/\s+/g, '');
  if (!raw) return '#EUNE';
  const withHash = raw.startsWith('#') ? raw : `#${raw}`;
  const cleaned = withHash.slice(0, 9);
  return /^#[a-zA-Z0-9]{1,8}$/.test(cleaned) ? cleaned : '#EUNE';
}

function splitLoginAndTag(rawName, rawTag) {
  const trimmed = String(rawName || '').trim();
  const hashIdx = trimmed.indexOf('#');
  if (hashIdx > 0) {
    const namePart = trimmed.slice(0, hashIdx).trim();
    const tagPart = trimmed.slice(hashIdx).trim();
    return {
      username: namePart,
      riotTag: normalizeRiotTag(tagPart),
    };
  }
  return {
    username: trimmed,
    riotTag: normalizeRiotTag(rawTag),
  };
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)`).run(
    token,
    Number(userId),
    expiresAt
  );
  return token;
}

export function purgeExpiredSessions() {
  try {
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).run(new Date().toISOString());
  } catch {
    // ignore cleanup failure
  }
}

export function hasDemoAccount() {
  const row = db
    .prepare(`SELECT 1 AS ok FROM users WHERE username_lower = 'szalonyteemo' AND is_banned = 0 LIMIT 1`)
    .get();
  return Boolean(row);
}

export function getUserBySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.riot_tag, u.role, u.is_banned, u.ban_reason,
              u.avatar_champion, u.main_lane, u.bio, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);
  if (!row) return null;
  if (row.is_banned || new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
    return null;
  }
  return sanitizeUser(row);
}

export function deleteSession(token) {
  if (!token) return;
  db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

export function registerUser({ username, riotTag, password }) {
  const split = splitLoginAndTag(username, riotTag);
  const name = split.username;
  const pass = String(password || '');
  if (name.length < 3 || name.length > 24) {
    throw new AppError(400, 'Nick przywoływacza musi mieć od 3 do 24 znaków.');
  }
  if (!/^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _.-]+$/.test(name)) {
    throw new AppError(400, 'Nick zawiera niedozwolone znaki.');
  }
  if (pass.length < 6 || pass.length > 100) {
    throw new AppError(400, 'Hasło musi mieć co najmniej 6 znaków.');
  }

  const lower = name.toLowerCase();
  const existing = db.prepare(`SELECT id FROM users WHERE username_lower = ?`).get(lower);
  if (existing) {
    throw new AppError(409, 'Ten nick przywoływacza jest już zajęty.');
  }

  const tag = split.riotTag;
  const passwordHash = hashPassword(pass);
  const info = db
    .prepare(`INSERT INTO users (username, username_lower, riot_tag, role, password_hash) VALUES (?, ?, ?, 'user', ?)`)
    .run(name, lower, tag, passwordHash);

  const userId = Number(info.lastInsertRowid);
  const user = sanitizeUser(
    db
      .prepare(
        `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, created_at FROM users WHERE id = ?`
      )
      .get(userId)
  );
  const token = createSession(userId);
  return { user, token };
}

export function loginUser({ username, password }) {
  const raw = String(username || '').trim();
  const pass = String(password || '');
  if (!raw || !pass) {
    throw new AppError(400, 'Podaj login/nick oraz hasło.');
  }

  let row = null;
  if (raw.includes('#')) {
    const compact = raw.replace(/\s*#\s*/g, '#').toLowerCase();
    row = db
      .prepare(
        `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, password_hash, created_at
         FROM users
         WHERE LOWER(username || riot_tag) = ?`
      )
      .get(compact);
    if (!row) {
      const onlyName = raw.split('#')[0].trim().toLowerCase();
      row = db
        .prepare(
          `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, password_hash, created_at
           FROM users
           WHERE username_lower = ?`
        )
        .get(onlyName);
    }
  } else {
    row = db
      .prepare(
        `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, password_hash, created_at
         FROM users
         WHERE username_lower = ?`
      )
      .get(raw.toLowerCase());
  }

  if (!row || !verifyPassword(pass, row.password_hash)) {
    throw new AppError(401, 'Nieprawidłowy login lub hasło.');
  }
  if (row.is_banned) {
    const reasonText = row.ban_reason ? ` Powód: ${row.ban_reason}` : '';
    throw new AppError(403, `To konto zostało zbanowane.${reasonText}`);
  }

  const user = sanitizeUser(row);
  const token = createSession(user.id);
  return { user, token };
}

const VALID_LANES = new Set(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'ARAM']);
const VALID_STATUSES = new Set(['draft', 'published']);
const VALID_SKILL_ORDERS = new Set([
  'Q > W > E',
  'Q > E > W',
  'W > Q > E',
  'W > E > Q',
  'E > Q > W',
  'E > W > Q',
]);

function safeParseJsonArray(str) {
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeParseJsonObject(str) {
  try {
    const parsed = JSON.parse(str);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const VALID_SHARDS = new Set(['adaptive', 'as', 'ah', 'ms', 'hp_scale', 'hp_flat', 'tenacity']);
const VALID_SKILLS = new Set(['Q', 'W', 'E', 'R']);
const VALID_GAME_MODES = new Set(['', 'Ranked', 'Normal', 'ARAM', 'Flex', 'Custom']);
const KNOWN_BOOT_IDS = new Set([
  '1001', '2422', '3006', '3009', '3010', '3013', '3020', '3047',
  '3111', '3117', '3158', '3170', '3171', '3172', '3173', '3174',
  '3175', '3176',
]);

function formatBuildRow(row) {
  if (!row) return null;
  const rawItems = safeParseJsonArray(row.items_json);
  const items = Array.from({ length: 6 }, (_, i) => {
    const val = rawItems[i];
    return val === null || val === undefined || val === '' ? null : String(val);
  });

  const starterItems = safeParseJsonArray(row.starter_items_json)
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(String)
    .slice(0, 2);

  const situationalItems = safeParseJsonArray(row.situational_items_json)
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(String)
    .slice(0, 4);

  const rawRunes = safeParseJsonObject(row.runes_json);
  const runes = {
    primaryPerks: Array.isArray(rawRunes.primaryPerks)
      ? rawRunes.primaryPerks.map(Number).filter(Number.isFinite).slice(0, 3)
      : [],
    secondaryPerks: Array.isArray(rawRunes.secondaryPerks)
      ? rawRunes.secondaryPerks.map(Number).filter(Number.isFinite).slice(0, 2)
      : [],
    shards: Array.isArray(rawRunes.shards)
      ? rawRunes.shards.map(String).filter((s) => VALID_SHARDS.has(s)).slice(0, 3)
      : [],
  };

  const rawLevels = safeParseJsonArray(row.skill_levels_json);
  const skillLevels =
    rawLevels.length === 18 && rawLevels.every((s) => VALID_SKILLS.has(String(s).toUpperCase()))
      ? rawLevels.map((s) => String(s).toUpperCase())
      : [];

  return {
    id: Number(row.id),
    authorId: Number(row.author_id),
    authorName: row.author_name,
    authorTag: row.author_tag,
    authorAvatar: row.author_avatar || '',
    championId: row.champion_id,
    title: row.title,
    lane: row.lane,
    trollLevel: Number(row.troll_level),
    patchVersion: row.patch_version || '',
    items,
    starterItems,
    situationalItems,
    primaryRuneTree: row.primary_rune_tree !== null ? Number(row.primary_rune_tree) : null,
    keystoneId: row.keystone_id !== null ? Number(row.keystone_id) : null,
    secondaryRuneTree: row.secondary_rune_tree !== null ? Number(row.secondary_rune_tree) : null,
    runes,
    spell1Id: row.spell1_id || null,
    spell2Id: row.spell2_id || null,
    skillOrder: row.skill_order || 'Q > W > E',
    skillLevels,
    tags: safeParseJsonArray(row.tags_json).map(String).slice(0, 5),
    guide: row.guide || '',
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    voteCount: Number(row.vote_count ?? 0),
    commentCount: Number(row.comment_count ?? 0),
    hasVoted: Boolean(row.has_voted),
    hasBookmarked: Boolean(row.has_bookmarked),
    winCount: Number(row.win_count ?? 0),
    lossCount: Number(row.loss_count ?? 0),
    myMatchResult: row.my_match_result || null,
    isFeatured: Boolean(row.is_featured),
    reactions: {
      ping: Number(row.react_ping ?? 0),
      iq: Number(row.react_iq ?? 0),
      report: Number(row.react_report ?? 0),
    },
    myReactions: [
      ...(row.my_react_ping ? ['ping'] : []),
      ...(row.my_react_iq ? ['iq'] : []),
      ...(row.my_react_report ? ['report'] : []),
    ],
  };
}

function normalizeBuildPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new AppError(400, 'Nieprawidłowe dane builda.');
  }
  const championId = String(payload.championId || '').trim();
  if (!championId || !/^[A-Za-z0-9_]{1,40}$/.test(championId)) {
    throw new AppError(400, 'Wybierz poprawnego bohatera.');
  }

  const title = String(payload.title || '').trim();
  if (title.length < 3 || title.length > 80) {
    throw new AppError(400, 'Nazwa builda musi mieć od 3 do 80 znaków.');
  }

  const lane = String(payload.lane || 'MID').trim().toUpperCase();
  if (!VALID_LANES.has(lane)) {
    throw new AppError(400, 'Wybierz poprawną linię / rolę.');
  }

  const trollLevel = Number(payload.trollLevel ?? 3);
  if (!Number.isInteger(trollLevel) || trollLevel < 1 || trollLevel > 5) {
    throw new AppError(400, 'Poziom trolla musi być liczbą od 1 do 5.');
  }

  const inputItems = Array.isArray(payload.items) ? payload.items : [];
  const items = Array.from({ length: 6 }, (_, i) => {
    const val = inputItems[i];
    if (val === null || val === undefined || val === '') return null;
    const str = String(val).trim();
    return /^\d{1,6}$/.test(str) ? str : null;
  });

  const seenItems = new Set();
  let bootCount = 0;
  for (const itemId of items) {
    if (!itemId) continue;
    if (seenItems.has(itemId)) {
      throw new AppError(400, 'Nie możesz dodać tego samego przedmiotu wielokrotnie w głównym buildzie.');
    }
    if (KNOWN_BOOT_IDS.has(itemId)) {
      bootCount += 1;
      if (bootCount > 1) {
        throw new AppError(400, 'Możesz mieć maksymalnie 1 parę butów w głównym buildzie.');
      }
    }
    seenItems.add(itemId);
  }

  const normalizeUniqueList = (arr, max) => {
    const out = [];
    const seen = new Set();
    if (Array.isArray(arr)) {
      for (const val of arr) {
        if (val === null || val === undefined || val === '') continue;
        const str = String(val).trim();
        if (!/^\d{1,6}$/.test(str) || seen.has(str)) continue;
        seen.add(str);
        out.push(str);
        if (out.length >= max) break;
      }
    }
    return out;
  };

  const starterItems = normalizeUniqueList(payload.starterItems, 2);
  const situationalItems = normalizeUniqueList(payload.situationalItems, 4);

  const rawRunes = payload.runes && typeof payload.runes === 'object' ? payload.runes : {};
  const runes = {
    primaryPerks: Array.isArray(rawRunes.primaryPerks)
      ? [...new Set(rawRunes.primaryPerks.map(Number).filter(Number.isFinite))].slice(0, 3)
      : [],
    secondaryPerks: Array.isArray(rawRunes.secondaryPerks)
      ? [...new Set(rawRunes.secondaryPerks.map(Number).filter(Number.isFinite))].slice(0, 2)
      : [],
    shards: Array.isArray(rawRunes.shards)
      ? rawRunes.shards.map(String).filter((s) => VALID_SHARDS.has(s)).slice(0, 3)
      : [],
  };

  const rawLevels = Array.isArray(payload.skillLevels) ? payload.skillLevels : [];
  const skillLevels =
    rawLevels.length === 18 && rawLevels.every((s) => VALID_SKILLS.has(String(s).toUpperCase()))
      ? rawLevels.map((s) => String(s).toUpperCase())
      : [];

  const primaryRuneTree =
    payload.primaryRuneTree !== null && payload.primaryRuneTree !== undefined && payload.primaryRuneTree !== ''
      ? Number(payload.primaryRuneTree)
      : null;
  const keystoneId =
    payload.keystoneId !== null && payload.keystoneId !== undefined && payload.keystoneId !== ''
      ? Number(payload.keystoneId)
      : null;
  const secondaryRuneTree =
    payload.secondaryRuneTree !== null &&
    payload.secondaryRuneTree !== undefined &&
    payload.secondaryRuneTree !== ''
      ? Number(payload.secondaryRuneTree)
      : null;

  const spell1Id = payload.spell1Id ? String(payload.spell1Id).trim().slice(0, 40) : null;
  const spell2Id = payload.spell2Id ? String(payload.spell2Id).trim().slice(0, 40) : null;
  if (spell1Id && spell2Id && spell1Id === spell2Id) {
    throw new AppError(400, 'Wybierz dwa różne czary przywoływacza.');
  }

  const rawPatch = String(payload.patchVersion || '').trim();
  const patchVersion = /^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(rawPatch) ? rawPatch : '';

  const skillOrderRaw = String(payload.skillOrder || 'Q > W > E').trim();
  const skillOrder = VALID_SKILL_ORDERS.has(skillOrderRaw) ? skillOrderRaw : 'Q > W > E';

  const rawTags = Array.isArray(payload.tags) ? payload.tags : [];
  const tags = [...new Set(rawTags.map((t) => String(t).trim().slice(0, 28)).filter(Boolean))].slice(0, 5);

  const guide = String(payload.guide || '').trim().slice(0, 3000);

  const status = String(payload.status || 'draft').trim().toLowerCase();
  if (!VALID_STATUSES.has(status)) {
    throw new AppError(400, 'Nieprawidłowy status builda.');
  }
  if (status === 'published' && items.filter(Boolean).length === 0) {
    throw new AppError(400, 'Opublikowany build musi zawierać co najmniej 1 przedmiot.');
  }

  return {
    championId,
    title,
    lane,
    trollLevel,
    patchVersion,
    items,
    starterItems,
    situationalItems,
    primaryRuneTree: Number.isFinite(primaryRuneTree) ? primaryRuneTree : null,
    keystoneId: Number.isFinite(keystoneId) ? keystoneId : null,
    secondaryRuneTree: Number.isFinite(secondaryRuneTree) ? secondaryRuneTree : null,
    runes,
    spell1Id,
    spell2Id,
    skillOrder,
    skillLevels,
    tags,
    guide,
    status,
  };
}

const BASE_BUILD_SELECT = `
  SELECT
    b.*,
    u.username AS author_name,
    u.riot_tag AS author_tag,
    u.avatar_champion AS author_avatar,
    u.is_banned AS author_is_banned,
    (SELECT COUNT(*) FROM votes v WHERE v.build_id = b.id) AS vote_count,
    (SELECT COUNT(*) FROM comments c WHERE c.build_id = b.id) AS comment_count,
    (SELECT COUNT(*) FROM match_reports mr WHERE mr.build_id = b.id AND mr.result = 'win') AS win_count,
    (SELECT COUNT(*) FROM match_reports mr WHERE mr.build_id = b.id AND mr.result = 'loss') AS loss_count,
    CASE WHEN :viewerId IS NOT NULL THEN (
      SELECT mr2.result FROM match_reports mr2 WHERE mr2.build_id = b.id AND mr2.user_id = :viewerId
    ) ELSE NULL END AS my_match_result,
    (SELECT COUNT(*) FROM reactions r WHERE r.build_id = b.id AND r.kind = 'ping') AS react_ping,
    (SELECT COUNT(*) FROM reactions r WHERE r.build_id = b.id AND r.kind = 'iq') AS react_iq,
    (SELECT COUNT(*) FROM reactions r WHERE r.build_id = b.id AND r.kind = 'report') AS react_report,
    CASE WHEN :viewerId IS NOT NULL AND EXISTS (
      SELECT 1 FROM reactions r2 WHERE r2.build_id = b.id AND r2.user_id = :viewerId AND r2.kind = 'ping'
    ) THEN 1 ELSE 0 END AS my_react_ping,
    CASE WHEN :viewerId IS NOT NULL AND EXISTS (
      SELECT 1 FROM reactions r2 WHERE r2.build_id = b.id AND r2.user_id = :viewerId AND r2.kind = 'iq'
    ) THEN 1 ELSE 0 END AS my_react_iq,
    CASE WHEN :viewerId IS NOT NULL AND EXISTS (
      SELECT 1 FROM reactions r2 WHERE r2.build_id = b.id AND r2.user_id = :viewerId AND r2.kind = 'report'
    ) THEN 1 ELSE 0 END AS my_react_report,
    CASE WHEN :viewerId IS NOT NULL AND EXISTS (
      SELECT 1 FROM votes v2 WHERE v2.build_id = b.id AND v2.user_id = :viewerId
    ) THEN 1 ELSE 0 END AS has_voted,
    CASE WHEN :viewerId IS NOT NULL AND EXISTS (
      SELECT 1 FROM bookmarks bm WHERE bm.build_id = b.id AND bm.user_id = :viewerId
    ) THEN 1 ELSE 0 END AS has_bookmarked
  FROM builds b
  JOIN users u ON u.id = b.author_id
`;

export function listPublishedBuilds({
  championId = '',
  lane = '',
  trollLevel = '',
  tag = '',
  search = '',
  sort = 'popular',
  viewerUserId = null,
} = {}) {
  const where = [`b.status = 'published'`, `u.is_banned = 0`];
  const params = { viewerId: viewerUserId ? Number(viewerUserId) : null };

  if (championId) {
    where.push(`b.champion_id = :championId`);
    params.championId = String(championId).trim();
  }
  if (lane && VALID_LANES.has(String(lane).toUpperCase())) {
    where.push(`b.lane = :lane`);
    params.lane = String(lane).toUpperCase();
  }
  if (trollLevel !== '' && trollLevel !== null && trollLevel !== undefined) {
    const lvl = Number(trollLevel);
    if (Number.isInteger(lvl) && lvl >= 1 && lvl <= 5) {
      where.push(`b.troll_level = :trollLevel`);
      params.trollLevel = lvl;
    }
  }

  let orderBy = `vote_count DESC, b.updated_at DESC, b.id DESC`;
  if (sort === 'newest') {
    orderBy = `b.created_at DESC, b.id DESC`;
  } else if (sort === 'troll') {
    orderBy = `b.troll_level DESC, vote_count DESC, b.id DESC`;
  }

  const sql = `${BASE_BUILD_SELECT} WHERE ${where.join(' AND ')} ORDER BY b.is_featured DESC, ${orderBy}`;
  let list = db.prepare(sql).all(params).map(formatBuildRow);

  if (tag) {
    const normTag = normalizeText(tag).trim();
    if (normTag) {
      list = list.filter((b) => (b.tags || []).some((t) => normalizeText(t) === normTag));
    }
  }
  if (search) {
    const q = normalizeText(search).trim();
    if (q) {
      list = list.filter((b) => {
        const hay = normalizeText(
          `${b.title} ${b.championId} ${b.authorName} ${b.authorTag} ${b.guide} ${(b.tags || []).join(' ')} ${b.patchVersion}`
        );
        return hay.includes(q);
      });
    }
  }
  return list;
}

export function listUserBuilds(userId) {
  const uid = Number(userId);
  const authoredRows = db
    .prepare(
      `${BASE_BUILD_SELECT}
       WHERE b.author_id = :uid
       ORDER BY b.updated_at DESC, b.id DESC`
    )
    .all({ viewerId: uid, uid });

  const bookmarkedRows = db
    .prepare(
      `${BASE_BUILD_SELECT}
       JOIN bookmarks fbm ON fbm.build_id = b.id AND fbm.user_id = :uid
       WHERE (b.status = 'published' AND u.is_banned = 0) OR b.author_id = :uid
       ORDER BY fbm.created_at DESC, b.id DESC`
    )
    .all({ viewerId: uid, uid });

  return {
    authored: authoredRows.map(formatBuildRow),
    bookmarked: bookmarkedRows.map(formatBuildRow),
  };
}

export function getChampionBuildStats(viewerUserId = null) {
  const stats = {};
  const pubRows = db
    .prepare(
      `SELECT b.champion_id, COUNT(*) AS cnt
       FROM builds b
       JOIN users u ON u.id = b.author_id
       WHERE b.status = 'published' AND u.is_banned = 0
       GROUP BY b.champion_id`
    )
    .all();

  for (const r of pubRows) {
    stats[r.champion_id] = { published: Number(r.cnt), mine: 0 };
  }

  if (viewerUserId) {
    const mineRows = db
      .prepare(
        `SELECT champion_id, COUNT(*) AS cnt
         FROM builds
         WHERE author_id = ?
         GROUP BY champion_id`
      )
      .all(Number(viewerUserId));
    for (const r of mineRows) {
      if (!stats[r.champion_id]) stats[r.champion_id] = { published: 0, mine: 0 };
      stats[r.champion_id].mine = Number(r.cnt);
    }
  }

  return stats;
}

export function getBuildById(buildId, viewerUserId = null, isAdmin = false) {
  const id = Number(buildId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Nieprawidłowe ID builda.');
  }
  const viewerId = viewerUserId ? Number(viewerUserId) : null;
  const row = db
    .prepare(`${BASE_BUILD_SELECT} WHERE b.id = :id`)
    .get({ viewerId, id });

  if (!row) {
    throw new AppError(404, 'Nie znaleziono builda.');
  }

  if (row.status === 'draft' && Number(row.author_id) !== viewerId && !isAdmin) {
    throw new AppError(403, 'Ten build jest prywatnym szkicem autora.');
  }
  if (row.author_is_banned && Number(row.author_id) !== viewerId && !isAdmin) {
    throw new AppError(404, 'Nie znaleziono builda.');
  }

  const build = formatBuildRow(row);
  const commentRows = db
    .prepare(
      `SELECT c.id, c.build_id, c.author_id, c.body, c.created_at,
              u.username AS author_name, u.riot_tag AS author_tag, u.avatar_champion AS author_avatar
       FROM comments c
       JOIN users u ON u.id = c.author_id
       WHERE c.build_id = ? AND u.is_banned = 0
       ORDER BY c.created_at DESC, c.id DESC`
    )
    .all(id);

  build.comments = commentRows.map((c) => ({
    id: Number(c.id),
    buildId: Number(c.build_id),
    authorId: Number(c.author_id),
    authorName: c.author_name,
    authorTag: c.author_tag,
    authorAvatar: c.author_avatar || '',
    body: c.body,
    createdAt: c.created_at,
  }));

  const matchSummary = getBuildMatchSummary(id);
  build.avgKda = matchSummary.avgKda;
  build.recentMatches = matchSummary.recentMatches;
  if (viewerId) {
    const myRow = db
      .prepare(
        `SELECT result, kills, deaths, assists, game_mode, note, updated_at
         FROM match_reports WHERE user_id = ? AND build_id = ?`
      )
      .get(viewerId, id);
    build.myMatch = myRow
      ? {
          result: myRow.result,
          kills: myRow.kills !== null && myRow.kills !== undefined ? Number(myRow.kills) : null,
          deaths: myRow.deaths !== null && myRow.deaths !== undefined ? Number(myRow.deaths) : null,
          assists: myRow.assists !== null && myRow.assists !== undefined ? Number(myRow.assists) : null,
          gameMode: myRow.game_mode || '',
          note: myRow.note || '',
          updatedAt: myRow.updated_at,
        }
      : null;
  } else {
    build.myMatch = null;
  }

  return build;
}

export function createBuild(userId, payload) {
  const data = normalizeBuildPayload(payload);
  const info = db
    .prepare(
      `INSERT INTO builds (
        author_id, champion_id, title, lane, troll_level, patch_version, items_json,
        starter_items_json, situational_items_json,
        primary_rune_tree, keystone_id, secondary_rune_tree, runes_json,
        spell1_id, spell2_id, skill_order, skill_levels_json, tags_json, guide, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(userId),
      data.championId,
      data.title,
      data.lane,
      data.trollLevel,
      data.patchVersion,
      JSON.stringify(data.items),
      JSON.stringify(data.starterItems),
      JSON.stringify(data.situationalItems),
      data.primaryRuneTree,
      data.keystoneId,
      data.secondaryRuneTree,
      JSON.stringify(data.runes),
      data.spell1Id,
      data.spell2Id,
      data.skillOrder,
      JSON.stringify(data.skillLevels),
      JSON.stringify(data.tags),
      data.guide,
      data.status
    );

  return getBuildById(Number(info.lastInsertRowid), userId);
}

export function updateBuild(userId, buildId, payload, isAdmin = false) {
  const id = Number(buildId);
  const existing = db.prepare(`SELECT id, author_id, patch_version FROM builds WHERE id = ?`).get(id);
  if (!existing) throw new AppError(404, 'Nie znaleziono builda.');
  if (Number(existing.author_id) !== Number(userId) && !isAdmin) {
    throw new AppError(403, 'Możesz edytować tylko własne buildy.');
  }

  const data = normalizeBuildPayload(payload);
  const nextPatch =
    payload && Object.prototype.hasOwnProperty.call(payload, 'patchVersion')
      ? data.patchVersion
      : existing.patch_version || '';

  db.prepare(
    `UPDATE builds SET
      champion_id = ?, title = ?, lane = ?, troll_level = ?, patch_version = ?, items_json = ?,
      starter_items_json = ?, situational_items_json = ?,
      primary_rune_tree = ?, keystone_id = ?, secondary_rune_tree = ?, runes_json = ?,
      spell1_id = ?, spell2_id = ?, skill_order = ?, skill_levels_json = ?, tags_json = ?, guide = ?,
      status = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    data.championId,
    data.title,
    data.lane,
    data.trollLevel,
    nextPatch,
    JSON.stringify(data.items),
    JSON.stringify(data.starterItems),
    JSON.stringify(data.situationalItems),
    data.primaryRuneTree,
    data.keystoneId,
    data.secondaryRuneTree,
    JSON.stringify(data.runes),
    data.spell1Id,
    data.spell2Id,
    data.skillOrder,
    JSON.stringify(data.skillLevels),
    JSON.stringify(data.tags),
    data.guide,
    data.status,
    id
  );

  return getBuildById(id, userId, isAdmin);
}

export function updateBuildStatus(userId, buildId, status, isAdmin = false) {
  const id = Number(buildId);
  const nextStatus = String(status || '').trim().toLowerCase();
  if (!VALID_STATUSES.has(nextStatus)) {
    throw new AppError(400, 'Status musi być "draft" lub "published".');
  }
  const existing = db.prepare(`SELECT id, author_id FROM builds WHERE id = ?`).get(id);
  if (!existing) throw new AppError(404, 'Nie znaleziono builda.');
  if (Number(existing.author_id) !== Number(userId) && !isAdmin) {
    throw new AppError(403, 'Możesz zmieniać status tylko własnych buildów.');
  }

  db.prepare(`UPDATE builds SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    nextStatus,
    id
  );
  return getBuildById(id, userId, isAdmin);
}

export function deleteBuild(userId, buildId, isAdmin = false) {
  const id = Number(buildId);
  const existing = db.prepare(`SELECT id, author_id FROM builds WHERE id = ?`).get(id);
  if (!existing) throw new AppError(404, 'Nie znaleziono builda.');
  if (Number(existing.author_id) !== Number(userId) && !isAdmin) {
    throw new AppError(403, 'Możesz usuwać tylko własne buildy.');
  }
  db.prepare(`DELETE FROM builds WHERE id = ?`).run(id);
  return { ok: true };
}

export function toggleVote(userId, buildId) {
  const uid = Number(userId);
  const id = Number(buildId);
  const build = db.prepare(`SELECT id, status FROM builds WHERE id = ?`).get(id);
  if (!build) throw new AppError(404, 'Nie znaleziono builda.');
  if (build.status !== 'published') {
    throw new AppError(403, 'Nie można głosować na prywatny szkic.');
  }

  const existing = db
    .prepare(`SELECT 1 FROM votes WHERE user_id = ? AND build_id = ?`)
    .get(uid, id);

  let hasVoted = false;
  if (existing) {
    db.prepare(`DELETE FROM votes WHERE user_id = ? AND build_id = ?`).run(uid, id);
  } else {
    db.prepare(`INSERT INTO votes (user_id, build_id) VALUES (?, ?)`).run(uid, id);
    hasVoted = true;
  }

  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM votes WHERE build_id = ?`).get(id);
  return { hasVoted, voteCount: Number(countRow.cnt) };
}

export function toggleBookmark(userId, buildId) {
  const uid = Number(userId);
  const id = Number(buildId);
  const build = db.prepare(`SELECT id, status FROM builds WHERE id = ?`).get(id);
  if (!build) throw new AppError(404, 'Nie znaleziono builda.');
  if (build.status !== 'published') {
    throw new AppError(403, 'Nie można dodać prywatnego szkicu do ulubionych.');
  }

  const existing = db
    .prepare(`SELECT 1 FROM bookmarks WHERE user_id = ? AND build_id = ?`)
    .get(uid, id);

  let hasBookmarked = false;
  if (existing) {
    db.prepare(`DELETE FROM bookmarks WHERE user_id = ? AND build_id = ?`).run(uid, id);
  } else {
    db.prepare(`INSERT INTO bookmarks (user_id, build_id) VALUES (?, ?)`).run(uid, id);
    hasBookmarked = true;
  }
  return { hasBookmarked };
}

export function addComment(userId, buildId, body) {
  const uid = Number(userId);
  const id = Number(buildId);
  const text = String(body || '').trim();
  if (text.length < 1 || text.length > 600) {
    throw new AppError(400, 'Komentarz musi mieć od 1 do 600 znaków.');
  }
  const build = db.prepare(`SELECT id, status FROM builds WHERE id = ?`).get(id);
  if (!build) throw new AppError(404, 'Nie znaleziono builda.');
  if (build.status !== 'published') {
    throw new AppError(403, 'Nie można komentować prywatnego szkicu.');
  }

  const info = db
    .prepare(`INSERT INTO comments (build_id, author_id, body) VALUES (?, ?, ?)`)
    .run(id, uid, text);
  const cid = Number(info.lastInsertRowid);
  const row = db
    .prepare(
      `SELECT c.id, c.build_id, c.author_id, c.body, c.created_at, u.username AS author_name, u.riot_tag AS author_tag
       FROM comments c
       JOIN users u ON u.id = c.author_id
       WHERE c.id = ?`
    )
    .get(cid);

  return {
    id: Number(row.id),
    buildId: Number(row.build_id),
    authorId: Number(row.author_id),
    authorName: row.author_name,
    authorTag: row.author_tag,
    body: row.body,
    createdAt: row.created_at,
  };
}

export function deleteComment(userId, commentId, isAdmin = false) {
  const id = Number(commentId);
  const existing = db.prepare(`SELECT id, author_id FROM comments WHERE id = ?`).get(id);
  if (!existing) throw new AppError(404, 'Nie znaleziono komentarza.');
  if (Number(existing.author_id) !== Number(userId) && !isAdmin) {
    throw new AppError(403, 'Możesz usuwać tylko własne komentarze.');
  }
  db.prepare(`DELETE FROM comments WHERE id = ?`).run(id);
  return { ok: true };
}

/* ---------- Admin & Moderation ---------- */

export function ensureAdminAccount({ login, password }) {
  const split = splitLoginAndTag(login, '#EUNE');
  const name = split.username;
  const tag = split.riotTag;
  const pass = String(password || '');
  if (!name || name.length < 3 || pass.length < 6) {
    throw new AppError(400, 'Login admina (min. 3 znaki) oraz hasło (min. 6 znaków) są wymagane.');
  }
  const lower = name.toLowerCase();
  const hash = hashPassword(pass);
  const existing = db.prepare(`SELECT id FROM users WHERE username_lower = ?`).get(lower);

  if (existing) {
    const id = Number(existing.id);
    db.prepare(
      `UPDATE users SET username = ?, riot_tag = ?, role = 'admin', is_banned = 0, ban_reason = '', password_hash = ? WHERE id = ?`
    ).run(name, tag, hash, id);
    return sanitizeUser(
      db
        .prepare(
          `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, created_at FROM users WHERE id = ?`
        )
        .get(id)
    );
  }

  const info = db
    .prepare(
      `INSERT INTO users (username, username_lower, riot_tag, role, is_banned, ban_reason, password_hash)
       VALUES (?, ?, ?, 'admin', 0, '', ?)`
    )
    .run(name, lower, tag, hash);
  const id = Number(info.lastInsertRowid);
  return sanitizeUser(
    db
      .prepare(
        `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, created_at FROM users WHERE id = ?`
      )
      .get(id)
  );
}

export function getAdminOverview() {
  const uRow = db
    .prepare(
      `SELECT
        COUNT(*) AS total_users,
        SUM(CASE WHEN is_banned = 1 THEN 1 ELSE 0 END) AS banned_users,
        SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admin_count
       FROM users`
    )
    .get();
  const bRow = db
    .prepare(
      `SELECT
        COUNT(*) AS total_builds,
        SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published_builds,
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft_builds,
        SUM(CASE WHEN is_featured = 1 THEN 1 ELSE 0 END) AS featured_builds
       FROM builds`
    )
    .get();
  const cRow = db.prepare(`SELECT COUNT(*) AS cnt FROM comments`).get();
  const vRow = db.prepare(`SELECT COUNT(*) AS cnt FROM votes`).get();
  const mRow = db.prepare(`SELECT COUNT(*) AS cnt FROM match_reports`).get();
  const rRow = db.prepare(`SELECT COUNT(*) AS cnt FROM reports WHERE status = 'open'`).get();

  return {
    totalUsers: Number(uRow.total_users || 0),
    bannedUsers: Number(uRow.banned_users || 0),
    adminCount: Number(uRow.admin_count || 0),
    totalBuilds: Number(bRow.total_builds || 0),
    publishedBuilds: Number(bRow.published_builds || 0),
    draftBuilds: Number(bRow.draft_builds || 0),
    featuredBuilds: Number(bRow.featured_builds || 0),
    totalComments: Number(cRow.cnt || 0),
    totalVotes: Number(vRow.cnt || 0),
    totalMatches: Number(mRow.cnt || 0),
    openReports: Number(rRow.cnt || 0),
  };
}

export function adminListUsers(search = '') {
  const q = normalizeText(search).trim();
  const rows = db
    .prepare(
      `SELECT
        u.id, u.username, u.riot_tag, u.role, u.is_banned, u.ban_reason,
        u.avatar_champion, u.main_lane, u.bio, u.created_at,
        (SELECT COUNT(*) FROM builds b WHERE b.author_id = u.id) AS build_count,
        (SELECT COUNT(*) FROM comments c WHERE c.author_id = u.id) AS comment_count
       FROM users u
       ORDER BY (CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END), u.id DESC`
    )
    .all();

  const mapped = rows.map((r) => ({
    ...sanitizeUser(r),
    buildCount: Number(r.build_count || 0),
    commentCount: Number(r.comment_count || 0),
  }));

  if (!q) return mapped;
  return mapped.filter((u) =>
    normalizeText(`${u.username}${u.riotTag} ${u.role} ${u.mainLane}`).includes(q)
  );
}

export function adminCreateUser({ username, riotTag, password, role = 'user' }) {
  const split = splitLoginAndTag(username, riotTag);
  const name = split.username;
  const pass = String(password || '');
  const safeRole = role === 'admin' ? 'admin' : 'user';
  if (name.length < 3 || name.length > 24) {
    throw new AppError(400, 'Nick musi mieć od 3 do 24 znaków.');
  }
  if (!/^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _.-]+$/.test(name)) {
    throw new AppError(400, 'Nick zawiera niedozwolone znaki.');
  }
  if (pass.length < 6 || pass.length > 100) {
    throw new AppError(400, 'Hasło musi mieć co najmniej 6 znaków.');
  }
  const lower = name.toLowerCase();
  if (db.prepare(`SELECT id FROM users WHERE username_lower = ?`).get(lower)) {
    throw new AppError(409, 'Konto o takim nicku już istnieje.');
  }

  const info = db
    .prepare(
      `INSERT INTO users (username, username_lower, riot_tag, role, password_hash)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(name, lower, split.riotTag, safeRole, hashPassword(pass));
  const id = Number(info.lastInsertRowid);
  const row = db
    .prepare(
      `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, created_at FROM users WHERE id = ?`
    )
    .get(id);
  return { ...sanitizeUser(row), buildCount: 0, commentCount: 0 };
}

export function adminSetUserRole(actorId, targetId, role) {
  const tid = Number(targetId);
  const nextRole = role === 'admin' ? 'admin' : 'user';
  if (Number(actorId) === tid && nextRole !== 'admin') {
    throw new AppError(400, 'Nie możesz odebrać sobie uprawnień administratora.');
  }
  const existing = db.prepare(`SELECT id FROM users WHERE id = ?`).get(tid);
  if (!existing) throw new AppError(404, 'Nie znaleziono użytkownika.');
  db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(nextRole, tid);
  const row = db
    .prepare(
      `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, created_at FROM users WHERE id = ?`
    )
    .get(tid);
  return sanitizeUser(row);
}

export function adminSetUserBan(actorId, targetId, isBanned, reason = '') {
  const tid = Number(targetId);
  const banned = Boolean(isBanned);
  if (Number(actorId) === tid && banned) {
    throw new AppError(400, 'Nie możesz zbanować własnego konta.');
  }
  const existing = db.prepare(`SELECT id, role FROM users WHERE id = ?`).get(tid);
  if (!existing) throw new AppError(404, 'Nie znaleziono użytkownika.');
  if (banned && existing.role === 'admin') {
    throw new AppError(400, 'Najpierw odbierz uprawnienia admina, zanim zbanujesz to konto.');
  }

  const cleanReason = banned ? String(reason || '').trim().slice(0, 200) : '';
  db.prepare(`UPDATE users SET is_banned = ?, ban_reason = ? WHERE id = ?`).run(
    banned ? 1 : 0,
    cleanReason,
    tid
  );
  if (banned) {
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(tid);
  }
  const row = db
    .prepare(
      `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, created_at FROM users WHERE id = ?`
    )
    .get(tid);
  return sanitizeUser(row);
}

export function adminResetUserPassword(targetId, newPassword) {
  const tid = Number(targetId);
  const pass = String(newPassword || '');
  if (pass.length < 6 || pass.length > 100) {
    throw new AppError(400, 'Nowe hasło musi mieć co najmniej 6 znaków.');
  }
  const existing = db.prepare(`SELECT id, username FROM users WHERE id = ?`).get(tid);
  if (!existing) throw new AppError(404, 'Nie znaleziono użytkownika.');
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(pass), tid);
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(tid);
  return { ok: true, username: existing.username };
}

export function adminDeleteUser(actorId, targetId) {
  const tid = Number(targetId);
  if (Number(actorId) === tid) {
    throw new AppError(400, 'Nie możesz usunąć własnego konta administratora.');
  }
  const existing = db.prepare(`SELECT id FROM users WHERE id = ?`).get(tid);
  if (!existing) throw new AppError(404, 'Nie znaleziono użytkownika.');
  db.prepare(`DELETE FROM users WHERE id = ?`).run(tid);
  return { ok: true };
}

export function adminListBuilds({ search = '', status = '' } = {}) {
  const where = [];
  const params = { viewerId: null };
  if (status === 'draft' || status === 'published') {
    where.push(`b.status = :status`);
    params.status = status;
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  let list = db
    .prepare(`${BASE_BUILD_SELECT} ${whereSql} ORDER BY b.updated_at DESC, b.id DESC`)
    .all(params)
    .map(formatBuildRow);

  const q = normalizeText(search).trim();
  if (q) {
    list = list.filter((b) =>
      normalizeText(`${b.title} ${b.championId} ${b.authorName} ${b.lane} ${b.patchVersion}`).includes(q)
    );
  }
  return list;
}

export function adminListComments(search = '') {
  const rows = db
    .prepare(
      `SELECT
        c.id, c.build_id, c.author_id, c.body, c.created_at,
        u.username AS author_name, u.riot_tag AS author_tag,
        b.title AS build_title, b.champion_id AS champion_id
       FROM comments c
       JOIN users u ON u.id = c.author_id
       JOIN builds b ON b.id = c.build_id
       ORDER BY c.created_at DESC, c.id DESC`
    )
    .all();

  const mapped = rows.map((r) => ({
    id: Number(r.id),
    buildId: Number(r.build_id),
    buildTitle: r.build_title,
    championId: r.champion_id,
    authorId: Number(r.author_id),
    authorName: r.author_name,
    authorTag: r.author_tag,
    body: r.body,
    createdAt: r.created_at,
  }));

  const q = normalizeText(search).trim();
  if (!q) return mapped;
  return mapped.filter((c) =>
    normalizeText(`${c.body} ${c.authorName} ${c.buildTitle}`).includes(q)
  );
}

function seedIfEmpty() {
  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get();
  if (Number(countRow.cnt) > 0) return;

  const insertUser = db.prepare(
    `INSERT INTO users (username, username_lower, riot_tag, password_hash) VALUES (?, ?, ?, ?)`
  );
  const insertBuild = db.prepare(
    `INSERT INTO builds (
      author_id, champion_id, title, lane, troll_level, items_json,
      primary_rune_tree, keystone_id, secondary_rune_tree,
      spell1_id, spell2_id, skill_order, tags_json, guide, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')`
  );
  const insertVote = db.prepare(`INSERT OR IGNORE INTO votes (user_id, build_id) VALUES (?, ?)`);
  const insertComment = db.prepare(
    `INSERT INTO comments (build_id, author_id, body) VALUES (?, ?, ?)`
  );

  const demoPass = hashPassword('troll123');
  const teemoId = Number(insertUser.run('SzalonyTeemo', 'szalonyteemo', '#EUNE', demoPass).lastInsertRowid);
  const yasuoId = Number(insertUser.run('Yasuo010', 'yasuo010', '#EUW', demoPass).lastInsertRowid);
  const braumId = Number(insertUser.run('WąsatyBraum', 'wąsatybraum', '#EUNE', demoPass).lastInsertRowid);

  const seedBuilds = [
    {
      authorId: teemoId,
      championId: 'Malphite',
      title: 'AP Malphite „Nuklearny Kamień”',
      lane: 'MID',
      trollLevel: 3,
      items: ['3020', '3157', '3089', '3135', '3165', '3100'],
      primaryRuneTree: 8100,
      keystoneId: 8112,
      secondaryRuneTree: 8200,
      spell1Id: 'SummonerFlash',
      spell2Id: 'SummonerDot',
      skillOrder: 'Q > E > W',
      tags: ['Full AP', 'One-Shot'],
      guide:
        'Nie bawisz się w tanka. Maksymalizujesz Q i obijasz wroga na linii aż do 6 poziomu. Potem wciskasz R + E + Q + Podpalenie na wrogiego ADC i patrzysz jak znika z ekranu przed końcem podrzucenia. Jeśli zginiesz zaraz po ulti — zadanie wykonane.',
    },
    {
      authorId: yasuoId,
      championId: 'Thresh',
      title: 'Full Crit Thresh „Bicz Boży”',
      lane: 'ADC',
      trollLevel: 4,
      items: ['3006', '3031', '3094', '3046', '3153', '3036'],
      primaryRuneTree: 8100,
      keystoneId: 9923,
      secondaryRuneTree: 8000,
      spell1Id: 'SummonerFlash',
      spell2Id: 'SummonerDot',
      skillOrder: 'E > Q > W',
      tags: ['Full Crit', 'One-Shot', 'Działa w Ironie'],
      guide:
        'Pasywka z E ładuje się do absurdalnych obrażeń z jednego auto-ataku! Złóż Ognistą Armatę dla gigantycznego zasięgu pierwszego strzału, a potem Ostrze Nieskończoności. Jeden krytyk z pełnym naładowaniem E i wrogi support idzie do fontanny.',
    },
    {
      authorId: teemoId,
      championId: 'Rammus',
      title: 'Speed Demon Rammus „OK 1500 MS”',
      lane: 'JUNGLE',
      trollLevel: 4,
      items: ['3009', '3742', '3087', '3046', '3100', '3091'],
      primaryRuneTree: 8200,
      keystoneId: 8230,
      secondaryRuneTree: 8400,
      spell1Id: 'SummonerHaste',
      spell2Id: 'SummonerSmite',
      skillOrder: 'Q > E > W',
      tags: ['Speed Demon', 'Tank'],
      guide:
        'Odpalasz Q, Ducha (Ghost) i lecisz przez całą mapę w 4 sekundy. Nie chodzi o to, żeby wygrać grę — chodzi o to, żeby na minimapie wyglądać jak pocisk balistyczny i na czacie pisać wyłącznie „OK”.',
    },
    {
      authorId: braumId,
      championId: 'Braum',
      title: 'AD Crit Braum „Wąsata Pięść”',
      lane: 'TOP',
      trollLevel: 5,
      items: ['3006', '3153', '3124', '3031', '3046', '3091'],
      primaryRuneTree: 8000,
      keystoneId: 8008,
      secondaryRuneTree: 8400,
      spell1Id: 'SummonerFlash',
      spell2Id: 'SummonerDot',
      skillOrder: 'Q > E > W',
      tags: ['On-Hit', 'Full Crit', '0% Winrate'],
      guide:
        'Nikt nie spodziewa się Brauma na topie z Zabójczym Tempie. Nakładasz pasywkę ogłuszenia w sekundę i wyprowadzasz serię soczystych ciosów z gołych pięści. Najwyższy styl, absolutnie minimalna gwarancja sukcesu na rankedach.',
    },
    {
      authorId: yasuoId,
      championId: 'Jax',
      title: 'AP Jax „Latarnia Zniszczenia”',
      lane: 'MID',
      trollLevel: 3,
      items: ['3020', '3115', '3100', '3089', '3157', '3135'],
      primaryRuneTree: 8100,
      keystoneId: 8112,
      secondaryRuneTree: 8200,
      spell1Id: 'SummonerFlash',
      spell2Id: 'SummonerDot',
      skillOrder: 'W > Q > E',
      tags: ['Full AP', 'One-Shot'],
      guide:
        'Skalowanie AP na Q, W, E i pasywce R sprawia, że po kupieniu Zęba Nashora i Zmory Licza Twoje Q + W dosłownie usuwa pasek HP wież i papierowych magów.',
    },
    {
      authorId: braumId,
      championId: 'Yuumi',
      title: 'On-Hit Yuumi Top „Koci Karabin”',
      lane: 'TOP',
      trollLevel: 5,
      items: ['3006', '3153', '3124', '3091', '3087', '3031'],
      primaryRuneTree: 8000,
      keystoneId: 8008,
      secondaryRuneTree: 8300,
      spell1Id: 'SummonerFlash',
      spell2Id: 'SummonerExhaust',
      skillOrder: 'E > Q > W',
      tags: ['On-Hit', '0% Winrate', 'Support Diff'],
      guide:
        'Zabroniona technika z najciemniejszych zakamarków EUNE. Bierzesz Wyczerpanie + Błysk, unikasz każdej umiejętności i w 25 minucie zaczynasz bić 1v1 przeciwnego toplanera (jeśli nie skończy się gra w 15). Tylko dla najodważniejszych!',
    },
  ];

  const createdIds = [];
  for (const b of seedBuilds) {
    const res = insertBuild.run(
      b.authorId,
      b.championId,
      b.title,
      b.lane,
      b.trollLevel,
      JSON.stringify(b.items),
      b.primaryRuneTree,
      b.keystoneId,
      b.secondaryRuneTree,
      b.spell1Id,
      b.spell2Id,
      b.skillOrder,
      JSON.stringify(b.tags),
      b.guide
    );
    createdIds.push(Number(res.lastInsertRowid));
  }

  // Realistic starter votes
  const allUsers = [teemoId, yasuoId, braumId];
  for (let i = 0; i < createdIds.length; i++) {
    const bid = createdIds[i];
    insertVote.run(allUsers[i % 3], bid);
    if (i < 4) insertVote.run(allUsers[(i + 1) % 3], bid);
    if (i < 2) insertVote.run(allUsers[(i + 2) % 3], bid);
  }

  insertComment.run(createdIds[0], yasuoId, 'Przetestowałem na rankedzie, wroga Caitlyn wyszła z gry po 2 ulcie 😂');
  insertComment.run(createdIds[1], braumId, 'Ten pierwszy strzał z E + Ognistej Armaty to czysta poezja.');
  insertComment.run(createdIds[3], teemoId, 'Przeciwny Darius się śmiał przez pierwsze 3 minuty, potem już nie było mu do śmiechu.');
}

function getBuildMatchSummary(buildId) {
  const id = Number(buildId);
  const kdaRow = db
    .prepare(
      `SELECT
         COUNT(*) AS cnt,
         AVG(mr.kills) AS avg_k,
         AVG(mr.deaths) AS avg_d,
         AVG(mr.assists) AS avg_a
       FROM match_reports mr
       JOIN users u ON u.id = mr.user_id
       WHERE mr.build_id = ?
         AND u.is_banned = 0
         AND mr.kills IS NOT NULL
         AND mr.deaths IS NOT NULL
         AND mr.assists IS NOT NULL`
    )
    .get(id);

  let avgKda = null;
  if (kdaRow && Number(kdaRow.cnt) > 0) {
    const k = Number(kdaRow.avg_k || 0);
    const d = Number(kdaRow.avg_d || 0);
    const a = Number(kdaRow.avg_a || 0);
    avgKda = {
      kills: Number(k.toFixed(1)),
      deaths: Number(d.toFixed(1)),
      assists: Number(a.toFixed(1)),
      ratio: d > 0 ? Number(((k + a) / d).toFixed(2)) : Number((k + a).toFixed(2)),
      count: Number(kdaRow.cnt),
    };
  }

  const recentRows = db
    .prepare(
      `SELECT mr.user_id, mr.result, mr.kills, mr.deaths, mr.assists, mr.game_mode, mr.note, mr.updated_at,
              u.username, u.riot_tag, u.avatar_champion
       FROM match_reports mr
       JOIN users u ON u.id = mr.user_id
       WHERE mr.build_id = ? AND u.is_banned = 0
       ORDER BY mr.updated_at DESC
       LIMIT 15`
    )
    .all(id);

  const recentMatches = recentRows.map((r) => ({
    userId: Number(r.user_id),
    username: r.username,
    riotTag: r.riot_tag,
    avatarChampion: r.avatar_champion || '',
    result: r.result,
    kills: r.kills !== null && r.kills !== undefined ? Number(r.kills) : null,
    deaths: r.deaths !== null && r.deaths !== undefined ? Number(r.deaths) : null,
    assists: r.assists !== null && r.assists !== undefined ? Number(r.assists) : null,
    gameMode: r.game_mode || '',
    note: r.note || '',
    updatedAt: r.updated_at,
  }));

  return { avgKda, recentMatches };
}

function clampOptionalStat(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Math.trunc(Number(val));
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(99, n));
}

export function reportMatchResult(userId, buildId, input) {
  const uid = Number(userId);
  const id = Number(buildId);
  const isObj = input && typeof input === 'object';
  const resVal = String(isObj ? input.result : input || '').trim().toLowerCase();
  if (resVal !== 'win' && resVal !== 'loss') {
    throw new AppError(400, 'Wynik musi być "win" lub "loss".');
  }
  const hasDetails = isObj ? Boolean(input.hasDetails) : false;

  const build = db.prepare(`SELECT id, status FROM builds WHERE id = ?`).get(id);
  if (!build) throw new AppError(404, 'Nie znaleziono builda.');
  if (build.status !== 'published') {
    throw new AppError(403, 'Nie można raportować gier dla prywatnego szkicu.');
  }

  let k = null;
  let d = null;
  let a = null;
  let gameMode = '';
  let note = '';

  if (hasDetails) {
    const rawK = clampOptionalStat(input.kills);
    const rawD = clampOptionalStat(input.deaths);
    const rawA = clampOptionalStat(input.assists);
    if (rawK !== null || rawD !== null || rawA !== null) {
      k = rawK ?? 0;
      d = rawD ?? 0;
      a = rawA ?? 0;
    }
    const modeCandidate = String(input.gameMode || '').trim();
    gameMode = VALID_GAME_MODES.has(modeCandidate) ? modeCandidate : '';
    note = String(input.note || '').trim().slice(0, 180);
  }

  const existing = db
    .prepare(`SELECT result, kills, deaths, assists, game_mode, note FROM match_reports WHERE user_id = ? AND build_id = ?`)
    .get(uid, id);

  let myMatchResult = null;
  if (existing && existing.result === resVal && !hasDetails) {
    db.prepare(`DELETE FROM match_reports WHERE user_id = ? AND build_id = ?`).run(uid, id);
  } else if (hasDetails) {
    db.prepare(
      `INSERT INTO match_reports (user_id, build_id, result, kills, deaths, assists, game_mode, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, build_id)
       DO UPDATE SET
         result = excluded.result,
         kills = excluded.kills,
         deaths = excluded.deaths,
         assists = excluded.assists,
         game_mode = excluded.game_mode,
         note = excluded.note,
         updated_at = datetime('now')`
    ).run(uid, id, resVal, k, d, a, gameMode, note);
    myMatchResult = resVal;
  } else {
    db.prepare(
      `INSERT INTO match_reports (user_id, build_id, result, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, build_id)
       DO UPDATE SET result = excluded.result, updated_at = datetime('now')`
    ).run(uid, id, resVal);
    myMatchResult = resVal;
  }

  const counts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN result = 'win' THEN 1 ELSE 0 END) AS win_count,
        SUM(CASE WHEN result = 'loss' THEN 1 ELSE 0 END) AS loss_count
       FROM match_reports WHERE build_id = ?`
    )
    .get(id);

  const summary = getBuildMatchSummary(id);
  const myRow = db
    .prepare(
      `SELECT result, kills, deaths, assists, game_mode, note, updated_at
       FROM match_reports WHERE user_id = ? AND build_id = ?`
    )
    .get(uid, id);

  return {
    myMatchResult,
    winCount: Number(counts.win_count || 0),
    lossCount: Number(counts.loss_count || 0),
    avgKda: summary.avgKda,
    recentMatches: summary.recentMatches,
    myMatch: myRow
      ? {
          result: myRow.result,
          kills: myRow.kills !== null && myRow.kills !== undefined ? Number(myRow.kills) : null,
          deaths: myRow.deaths !== null && myRow.deaths !== undefined ? Number(myRow.deaths) : null,
          assists: myRow.assists !== null && myRow.assists !== undefined ? Number(myRow.assists) : null,
          gameMode: myRow.game_mode || '',
          note: myRow.note || '',
          updatedAt: myRow.updated_at,
        }
      : null,
  };
}

function seedDemoMatchReportsIfEmpty() {
  const cntRow = db.prepare(`SELECT COUNT(*) AS cnt FROM match_reports`).get();
  if (Number(cntRow.cnt) > 0) return;

  const demoUsers = db
    .prepare(
      `SELECT id, username_lower FROM users WHERE username_lower IN ('szalonyteemo', 'yasuo010', 'wąsatybraum')`
    )
    .all();
  if (demoUsers.length === 0) return;

  const demoUserIds = demoUsers.map((u) => Number(u.id));
  const placeholders = demoUserIds.map(() => '?').join(',');
  const demoBuilds = db
    .prepare(
      `SELECT id, champion_id FROM builds
       WHERE status = 'published' AND author_id IN (${placeholders})
       ORDER BY id ASC LIMIT 6`
    )
    .all(...demoUserIds);
  if (demoBuilds.length === 0) return;

  const insert = db.prepare(
    `INSERT OR IGNORE INTO match_reports (user_id, build_id, result) VALUES (?, ?, ?)`
  );

  // Realistic troll build win/loss starter stats (only on demo seeded builds)
  const patterns = [
    ['win', 'win', 'loss'],   // Malphite AP 67%
    ['win', 'loss', 'loss'],  // Thresh Crit 33%
    ['win', 'win', 'win'],    // Rammus Speed 100%
    ['loss', 'loss', 'win'],  // Braum Crit 33%
    ['win', 'loss'],          // Jax AP 50%
    ['loss', 'loss', 'loss'], // Yuumi Top 0%
  ];

  for (let i = 0; i < demoBuilds.length; i++) {
    const b = demoBuilds[i];
    const pat = patterns[i % patterns.length];
    for (let j = 0; j < Math.min(pat.length, demoUserIds.length); j++) {
      insert.run(demoUserIds[j], Number(b.id), pat[j]);
    }
  }
}

export function computeTrollRank(publishedCount, totalVotes, isAdmin = false) {
  if (isAdmin) return { title: 'Strażnik Chaosu', color: '#d946ef' };
  const score = Number(publishedCount || 0) * 2 + Number(totalVotes || 0);
  if (score >= 15) return { title: 'Arcymistrz Trollingu', color: '#facc15' };
  if (score >= 8) return { title: 'Certyfikowany Troll', color: '#f97316' };
  if (score >= 4) return { title: 'Inżynier 0/10', color: '#c084fc' };
  if (score >= 1) return { title: 'Uczeń Chaosu', color: '#0ac8b9' };
  return { title: 'Nowicjusz Mety', color: '#94a3b8' };
}

function computeUserBadges(builds, totalVotes, isAdmin) {
  const badges = [];
  const publishedCount = builds.length;
  const uniqueChamps = new Set(builds.map((b) => b.championId)).size;

  if (isAdmin) {
    badges.push({ id: 'guardian', icon: '🛡', label: 'Strażnik Chaosu', desc: 'Administrator TrollForge', color: '#d946ef' });
  }
  if (publishedCount >= 1) {
    badges.push({ id: 'first_blood', icon: '⚔', label: 'Pierwsza Krew', desc: 'Opublikował przynajmniej 1 build', color: '#0ac8b9' });
  }
  if (uniqueChamps >= 5) {
    badges.push({ id: 'collector', icon: '🎭', label: 'Kolekcjoner', desc: `Buildy na ${uniqueChamps} różnych postaciach`, color: '#c084fc' });
  }
  if (builds.some((b) => b.isFeatured)) {
    badges.push({ id: 'featured_chef', icon: '👑', label: 'Kucharz Tygodnia', desc: 'Posiada build wyróżniony przez admina', color: '#facc15' });
  }
  if (builds.some((b) => b.lossCount >= 3 && b.winCount === 0)) {
    badges.push({ id: 'zero_wr', icon: '💀', label: '0/10 Powerspike', desc: 'Build z 0% WR (min. 3 przegrane)', color: '#f87171' });
  }
  if (builds.some((b) => b.winCount + b.lossCount >= 3 && b.winCount / (b.winCount + b.lossCount) >= 0.6)) {
    badges.push({ id: 'winning_troll', icon: '🏆', label: 'Działa w SoloQ', desc: 'Build z 60%+ WR (min. 3 gry)', color: '#4ade80' });
  }
  if (totalVotes >= 10) {
    badges.push({ id: 'popular', icon: '🔥', label: 'Wyrocznia Mety', desc: 'Zebrał 10+ głosów +1 Troll', color: '#f97316' });
  }
  if (builds.some((b) => b.trollLevel === 5)) {
    badges.push({ id: 'max_troll', icon: '☢', label: 'Permaban Enthusiast', desc: 'Opublikował build na poziomie 5/5', color: '#e879f9' });
  }
  return badges;
}

export function getPublicUserProfile(identifier, viewerUserId = null) {
  const raw = String(identifier || '').trim();
  if (!raw) throw new AppError(400, 'Nieprawidłowy nick.');

  let row = null;
  if (raw.includes('#')) {
    row = db
      .prepare(
        `SELECT id, username, riot_tag, role, is_banned, avatar_champion, main_lane, bio, created_at
         FROM users WHERE LOWER(username || riot_tag) = ?`
      )
      .get(raw.replace(/\s*#\s*/g, '#').toLowerCase());
  }
  if (!row) {
    row = db
      .prepare(
        `SELECT id, username, riot_tag, role, is_banned, avatar_champion, main_lane, bio, created_at
         FROM users WHERE username_lower = ?`
      )
      .get(raw.toLowerCase());
  }
  if (!row || row.is_banned) {
    throw new AppError(404, 'Nie znaleziono profilu użytkownika.');
  }

  const uid = Number(row.id);
  const viewerId = viewerUserId ? Number(viewerUserId) : null;
  const buildRows = db
    .prepare(
      `${BASE_BUILD_SELECT}
       WHERE b.author_id = :uid AND b.status = 'published'
       ORDER BY vote_count DESC, b.created_at DESC, b.id DESC`
    )
    .all({ viewerId, uid });
  const builds = buildRows.map(formatBuildRow);

  const publishedCount = builds.length;
  const totalVotes = builds.reduce((sum, b) => sum + b.voteCount, 0);
  const totalWins = builds.reduce((sum, b) => sum + b.winCount, 0);
  const totalLosses = builds.reduce((sum, b) => sum + b.lossCount, 0);
  const totalGames = totalWins + totalLosses;
  const avgTrollLevel = publishedCount
    ? Number((builds.reduce((sum, b) => sum + b.trollLevel, 0) / publishedCount).toFixed(1))
    : 0;
  const isAdmin = row.role === 'admin';
  const badges = computeUserBadges(builds, totalVotes, isAdmin);

  return {
    user: {
      id: uid,
      username: row.username,
      riotTag: row.riot_tag,
      isAdmin,
      avatarChampion: row.avatar_champion || '',
      mainLane: row.main_lane || '',
      bio: row.bio || '',
      createdAt: row.created_at,
      rank: computeTrollRank(publishedCount, totalVotes, isAdmin),
    },
    badges,
    stats: {
      publishedCount,
      totalVotes,
      totalWins,
      totalLosses,
      totalGames,
      winrate: totalGames > 0 ? Math.round((totalWins / totalGames) * 100) : null,
      avgTrollLevel,
    },
    builds,
  };
}

export function getLeaderboard(viewerUserId = null) {
  const viewerId = viewerUserId ? Number(viewerUserId) : null;

  const topBuildRows = db
    .prepare(
      `${BASE_BUILD_SELECT}
       WHERE b.status = 'published' AND u.is_banned = 0
       ORDER BY vote_count DESC, b.updated_at DESC, b.id DESC
       LIMIT 10`
    )
    .all({ viewerId });
  const topBuilds = topBuildRows.map(formatBuildRow);

  const shameRows = db
    .prepare(
      `${BASE_BUILD_SELECT}
       WHERE b.status = 'published'
         AND u.is_banned = 0
         AND (
           (SELECT COUNT(*) FROM match_reports mr WHERE mr.build_id = b.id AND mr.result IN ('win','loss')) >= 2
         )
       ORDER BY
         CAST((SELECT COUNT(*) FROM match_reports mr WHERE mr.build_id = b.id AND mr.result = 'win') AS REAL) /
         (SELECT COUNT(*) FROM match_reports mr WHERE mr.build_id = b.id AND mr.result IN ('win','loss')) ASC,
         loss_count DESC,
         b.id DESC
       LIMIT 6`
    )
    .all({ viewerId });
  const hallOfShame = shameRows.map(formatBuildRow);

  const creatorRows = db
    .prepare(
      `SELECT
        u.id, u.username, u.riot_tag, u.role, u.avatar_champion, u.created_at,
        COUNT(DISTINCT b.id) AS build_count,
        (SELECT COUNT(*) FROM votes v JOIN builds b2 ON b2.id = v.build_id WHERE b2.author_id = u.id AND b2.status = 'published') AS total_votes,
        (SELECT COUNT(*) FROM match_reports mr JOIN builds b3 ON b3.id = mr.build_id WHERE b3.author_id = u.id AND b3.status = 'published' AND mr.result = 'win') AS win_count,
        (SELECT COUNT(*) FROM match_reports mr JOIN builds b4 ON b4.id = mr.build_id WHERE b4.author_id = u.id AND b4.status = 'published' AND mr.result = 'loss') AS loss_count
       FROM users u
       JOIN builds b ON b.author_id = u.id AND b.status = 'published'
       WHERE u.is_banned = 0
       GROUP BY u.id
       ORDER BY total_votes DESC, build_count DESC, u.id ASC
       LIMIT 10`
    )
    .all();

  const topCreators = creatorRows.map((r) => {
    const buildCount = Number(r.build_count || 0);
    const totalVotes = Number(r.total_votes || 0);
    const winCount = Number(r.win_count || 0);
    const lossCount = Number(r.loss_count || 0);
    const totalGames = winCount + lossCount;
    const isAdmin = r.role === 'admin';
    return {
      id: Number(r.id),
      username: r.username,
      riotTag: r.riot_tag,
      avatarChampion: r.avatar_champion || '',
      isAdmin,
      buildCount,
      totalVotes,
      winCount,
      lossCount,
      winrate: totalGames > 0 ? Math.round((winCount / totalGames) * 100) : null,
      rank: computeTrollRank(buildCount, totalVotes, isAdmin),
    };
  });

  const champRows = db
    .prepare(
      `SELECT
        b.champion_id,
        COUNT(*) AS build_count,
        (SELECT COUNT(*) FROM votes v JOIN builds b2 ON b2.id = v.build_id JOIN users u2 ON u2.id = b2.author_id WHERE b2.champion_id = b.champion_id AND b2.status = 'published' AND u2.is_banned = 0) AS total_votes
       FROM builds b
       JOIN users u ON u.id = b.author_id
       WHERE b.status = 'published' AND u.is_banned = 0
       GROUP BY b.champion_id
       ORDER BY build_count DESC, total_votes DESC
       LIMIT 8`
    )
    .all();

  const topChampions = champRows.map((r) => ({
    championId: r.champion_id,
    buildCount: Number(r.build_count || 0),
    totalVotes: Number(r.total_votes || 0),
  }));

  return { topBuilds, hallOfShame, topCreators, topChampions };
}

/* ---------- Reactions, Reports, Featured & Account Settings ---------- */

const VALID_REACTIONS = new Set(['ping', 'iq', 'report']);

export function toggleReaction(userId, buildId, kind) {
  const uid = Number(userId);
  const id = Number(buildId);
  const k = String(kind || '').trim().toLowerCase();
  if (!VALID_REACTIONS.has(k)) {
    throw new AppError(400, 'Nieprawidłowy rodzaj reakcji.');
  }
  const build = db.prepare(`SELECT id, status FROM builds WHERE id = ?`).get(id);
  if (!build) throw new AppError(404, 'Nie znaleziono builda.');
  if (build.status !== 'published') {
    throw new AppError(403, 'Nie można reagować na prywatny szkic.');
  }

  const existing = db
    .prepare(`SELECT 1 FROM reactions WHERE user_id = ? AND build_id = ? AND kind = ?`)
    .get(uid, id, k);

  if (existing) {
    db.prepare(`DELETE FROM reactions WHERE user_id = ? AND build_id = ? AND kind = ?`).run(uid, id, k);
  } else {
    db.prepare(`INSERT INTO reactions (user_id, build_id, kind) VALUES (?, ?, ?)`).run(uid, id, k);
  }

  const counts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN kind = 'ping' THEN 1 ELSE 0 END) AS ping,
        SUM(CASE WHEN kind = 'iq' THEN 1 ELSE 0 END) AS iq,
        SUM(CASE WHEN kind = 'report' THEN 1 ELSE 0 END) AS report
       FROM reactions WHERE build_id = ?`
    )
    .get(id);
  const mine = db
    .prepare(`SELECT kind FROM reactions WHERE build_id = ? AND user_id = ?`)
    .all(id, uid)
    .map((r) => r.kind);

  return {
    reactions: {
      ping: Number(counts.ping || 0),
      iq: Number(counts.iq || 0),
      report: Number(counts.report || 0),
    },
    myReactions: mine,
  };
}

export function adminSetBuildFeatured(buildId, isFeatured) {
  const id = Number(buildId);
  const existing = db.prepare(`SELECT id FROM builds WHERE id = ?`).get(id);
  if (!existing) throw new AppError(404, 'Nie znaleziono builda.');
  db.prepare(`UPDATE builds SET is_featured = ? WHERE id = ?`).run(
    isFeatured ? 1 : 0,
    id
  );
  return getBuildById(id, null, true);
}

export function createReport(userId, { targetType, targetId, reason }) {
  const uid = Number(userId);
  const type = String(targetType || '').trim().toLowerCase();
  const tid = Number(targetId);
  const text = String(reason || '').trim().slice(0, 300);

  if (type !== 'build' && type !== 'comment') {
    throw new AppError(400, 'Nieprawidłowy cel zgłoszenia.');
  }
  if (!Number.isInteger(tid) || tid <= 0) {
    throw new AppError(400, 'Nieprawidłowe ID zgłoszonego elementu.');
  }
  if (text.length < 3) {
    throw new AppError(400, 'Podaj krótki powód zgłoszenia (min. 3 znaki).');
  }

  if (type === 'build') {
    const b = db.prepare(`SELECT id FROM builds WHERE id = ?`).get(tid);
    if (!b) throw new AppError(404, 'Nie znaleziono builda.');
  } else {
    const c = db.prepare(`SELECT id FROM comments WHERE id = ?`).get(tid);
    if (!c) throw new AppError(404, 'Nie znaleziono komentarza.');
  }

  const dup = db
    .prepare(
      `SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'open'`
    )
    .get(uid, type, tid);
  if (dup) {
    throw new AppError(409, 'Już zgłosiłeś ten element — czeka na rozpatrzenie przez admina.');
  }

  const info = db
    .prepare(`INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)`)
    .run(uid, type, tid, text);
  return { id: Number(info.lastInsertRowid), status: 'open' };
}

export function adminListReports(status = 'open') {
  const where = status === 'all' ? '' : `WHERE r.status = 'open'`;
  const rows = db
    .prepare(
      `SELECT
        r.id, r.reporter_id, r.target_type, r.target_id, r.reason, r.status, r.created_at,
        u.username AS reporter_name, u.riot_tag AS reporter_tag
       FROM reports r
       JOIN users u ON u.id = r.reporter_id
       ${where}
       ORDER BY (CASE WHEN r.status = 'open' THEN 0 ELSE 1 END), r.created_at DESC, r.id DESC`
    )
    .all();

  return rows.map((r) => {
    let targetSummary = null;
    if (r.target_type === 'build') {
      const b = db
        .prepare(
          `SELECT b.id, b.title, b.champion_id, b.status, u.username AS author_name
           FROM builds b JOIN users u ON u.id = b.author_id WHERE b.id = ?`
        )
        .get(Number(r.target_id));
      if (b) {
        targetSummary = {
          exists: true,
          buildId: Number(b.id),
          title: b.title,
          championId: b.champion_id,
          authorName: b.author_name,
          buildStatus: b.status,
        };
      } else {
        targetSummary = { exists: false };
      }
    } else {
      const c = db
        .prepare(
          `SELECT c.id, c.build_id, c.body, u.username AS author_name, b.title AS build_title
           FROM comments c
           JOIN users u ON u.id = c.author_id
           JOIN builds b ON b.id = c.build_id
           WHERE c.id = ?`
        )
        .get(Number(r.target_id));
      if (c) {
        targetSummary = {
          exists: true,
          commentId: Number(c.id),
          buildId: Number(c.build_id),
          buildTitle: c.build_title,
          body: c.body,
          authorName: c.author_name,
        };
      } else {
        targetSummary = { exists: false };
      }
    }

    return {
      id: Number(r.id),
      reporterId: Number(r.reporter_id),
      reporterName: r.reporter_name,
      reporterTag: r.reporter_tag,
      targetType: r.target_type,
      targetId: Number(r.target_id),
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at,
      target: targetSummary,
    };
  });
}

export function adminUpdateReportStatus(reportId, status) {
  const id = Number(reportId);
  const st = String(status || '').trim().toLowerCase();
  if (!['open', 'resolved', 'dismissed'].includes(st)) {
    throw new AppError(400, 'Nieprawidłowy status zgłoszenia.');
  }
  const existing = db.prepare(`SELECT id FROM reports WHERE id = ?`).get(id);
  if (!existing) throw new AppError(404, 'Nie znaleziono zgłoszenia.');
  db.prepare(`UPDATE reports SET status = ? WHERE id = ?`).run(st, id);
  return { id, status: st };
}

export function adminDeleteReport(reportId) {
  const id = Number(reportId);
  const existing = db.prepare(`SELECT id FROM reports WHERE id = ?`).get(id);
  if (!existing) throw new AppError(404, 'Nie znaleziono zgłoszenia.');
  db.prepare(`DELETE FROM reports WHERE id = ?`).run(id);
  return { ok: true };
}

export function updateOwnProfile(userId, payload = {}) {
  const uid = Number(userId);
  const existing = db
    .prepare(`SELECT id, riot_tag, avatar_champion, main_lane, bio FROM users WHERE id = ?`)
    .get(uid);
  if (!existing) throw new AppError(404, 'Nie znaleziono użytkownika.');

  const tag = Object.prototype.hasOwnProperty.call(payload, 'riotTag')
    ? normalizeRiotTag(payload.riotTag)
    : existing.riot_tag;

  let avatarChampion = existing.avatar_champion || '';
  if (Object.prototype.hasOwnProperty.call(payload, 'avatarChampion')) {
    const rawAv = String(payload.avatarChampion || '').trim();
    if (!rawAv) {
      avatarChampion = '';
    } else if (/^[A-Za-z0-9_]{1,40}$/.test(rawAv)) {
      avatarChampion = rawAv;
    } else {
      throw new AppError(400, 'Nieprawidłowy avatar bohatera.');
    }
  }

  let mainLane = existing.main_lane || '';
  if (Object.prototype.hasOwnProperty.call(payload, 'mainLane')) {
    const rawLane = String(payload.mainLane || '').trim().toUpperCase();
    if (!rawLane) {
      mainLane = '';
    } else if (rawLane === 'FILL' || VALID_LANES.has(rawLane)) {
      mainLane = rawLane;
    } else {
      throw new AppError(400, 'Nieprawidłowa główna linia.');
    }
  }

  let bio = existing.bio || '';
  if (Object.prototype.hasOwnProperty.call(payload, 'bio')) {
    bio = String(payload.bio || '').trim().slice(0, 160);
  }

  db.prepare(
    `UPDATE users SET riot_tag = ?, avatar_champion = ?, main_lane = ?, bio = ? WHERE id = ?`
  ).run(tag, avatarChampion, mainLane, bio, uid);

  const row = db
    .prepare(
      `SELECT id, username, riot_tag, role, is_banned, ban_reason, avatar_champion, main_lane, bio, created_at FROM users WHERE id = ?`
    )
    .get(uid);
  return sanitizeUser(row);
}

export function changeOwnPassword(userId, { currentPassword, newPassword }) {
  const uid = Number(userId);
  const curr = String(currentPassword || '');
  const next = String(newPassword || '');
  if (!curr) throw new AppError(400, 'Podaj aktualne hasło.');
  if (next.length < 6 || next.length > 100) {
    throw new AppError(400, 'Nowe hasło musi mieć co najmniej 6 znaków.');
  }
  const row = db.prepare(`SELECT id, password_hash FROM users WHERE id = ?`).get(uid);
  if (!row || !verifyPassword(curr, row.password_hash)) {
    throw new AppError(401, 'Aktualne hasło jest nieprawidłowe.');
  }
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(next), uid);
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(uid);
  const token = createSession(uid);
  return { ok: true, token };
}

export function recordAuditLog({
  actorId = null,
  actorName = 'System',
  action = 'event',
  targetType = '',
  targetId = null,
  summary = '',
}) {
  try {
    db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_name, action, target_type, target_id, summary)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      actorId !== null && actorId !== undefined ? Number(actorId) : null,
      String(actorName || 'System').slice(0, 60),
      String(action || 'event').slice(0, 40),
      String(targetType || '').slice(0, 30),
      targetId !== null && targetId !== undefined && Number.isFinite(Number(targetId))
        ? Number(targetId)
        : null,
      String(summary || '').slice(0, 300)
    );
  } catch {
    // Non-fatal audit logging
  }
}

export function adminListAuditLogs(limit = 120) {
  const safeLimit = Math.max(1, Math.min(300, Number(limit) || 120));
  const rows = db
    .prepare(
      `SELECT id, actor_id, actor_name, action, target_type, target_id, summary, created_at
       FROM audit_logs
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(safeLimit);

  return rows.map((r) => ({
    id: Number(r.id),
    actorId: r.actor_id !== null ? Number(r.actor_id) : null,
    actorName: r.actor_name,
    action: r.action,
    targetType: r.target_type || '',
    targetId: r.target_id !== null ? Number(r.target_id) : null,
    summary: r.summary || '',
    createdAt: r.created_at,
  }));
}

export function createBackupSnapshot() {
  const filename = `trollforge-backup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`;
  const tempPath = path.join(os.tmpdir(), filename);
  const safeSqlPath = tempPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${safeSqlPath}'`);
  return tempPath;
}

function seedDemoReactionsIfEmpty() {
  const cnt = db.prepare(`SELECT COUNT(*) AS cnt FROM reactions`).get();
  if (Number(cnt.cnt) > 0) return;

  const demoUsers = db
    .prepare(`SELECT id FROM users WHERE username_lower IN ('szalonyteemo', 'yasuo010', 'wąsatybraum')`)
    .all();
  if (!demoUsers.length) return;
  const uids = demoUsers.map((u) => Number(u.id));
  const ph = uids.map(() => '?').join(',');
  const demoBuilds = db
    .prepare(`SELECT id FROM builds WHERE status = 'published' AND author_id IN (${ph}) ORDER BY id ASC LIMIT 6`)
    .all(...uids);
  if (!demoBuilds.length) return;

  const ins = db.prepare(`INSERT OR IGNORE INTO reactions (user_id, build_id, kind) VALUES (?, ?, ?)`);
  // Pin first iconic demo build as featured if none featured yet
  const anyFeat = db.prepare(`SELECT 1 FROM builds WHERE is_featured = 1 LIMIT 1`).get();
  if (!anyFeat && demoBuilds[0]) {
    db.prepare(`UPDATE builds SET is_featured = 1 WHERE id = ?`).run(Number(demoBuilds[0].id));
  }
  demoBuilds.forEach((b, i) => {
    const bid = Number(b.id);
    if (uids[0]) ins.run(uids[0], bid, i % 2 === 0 ? 'iq' : 'ping');
    if (uids[1]) ins.run(uids[1], bid, i >= 3 ? 'report' : 'iq');
    if (uids[2] && i % 3 === 0) ins.run(uids[2], bid, 'ping');
  });
}

export function listSitemapBuilds() {
  return db
    .prepare(
      `SELECT b.id, b.updated_at, b.created_at
       FROM builds b
       JOIN users u ON u.id = b.author_id
       WHERE b.status = 'published' AND u.is_banned = 0
       ORDER BY b.updated_at DESC, b.id DESC
       LIMIT 5000`
    )
    .all()
    .map((r) => ({
      id: Number(r.id),
      lastmod: String(r.updated_at || r.created_at || '').slice(0, 10),
    }));
}

export function checkDbHealth() {
  const row = db.prepare(`SELECT 1 AS ok`).get();
  return Boolean(row && row.ok === 1);
}

export function closeDb() {
  try {
    db.close();
  } catch {
    // Database may already be closed
  }
}

if (process.env.SEED_DEMO !== 'false') {
  seedIfEmpty();
  seedDemoMatchReportsIfEmpty();
  seedDemoReactionsIfEmpty();
}

purgeExpiredSessions();

if (process.env.ADMIN_LOGIN && process.env.ADMIN_PASSWORD) {
  ensureAdminAccount({
    login: process.env.ADMIN_LOGIN,
    password: process.env.ADMIN_PASSWORD,
  });
}
