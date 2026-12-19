import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AppError,
  registerUser,
  loginUser,
  getUserBySessionToken,
  deleteSession,
  purgeExpiredSessions,
  hasDemoAccount,
  listPublishedBuilds,
  listUserBuilds,
  getChampionBuildStats,
  getBuildById,
  createBuild,
  updateBuild,
  updateBuildStatus,
  deleteBuild,
  toggleVote,
  toggleBookmark,
  reportMatchResult,
  addComment,
  deleteComment,
  checkDbHealth,
  closeDb,
  getAdminOverview,
  adminListUsers,
  adminCreateUser,
  adminSetUserRole,
  adminSetUserBan,
  adminResetUserPassword,
  adminDeleteUser,
  adminListBuilds,
  adminListComments,
  getPublicUserProfile,
  getLeaderboard,
  toggleReaction,
  adminSetBuildFeatured,
  createReport,
  adminListReports,
  adminUpdateReportStatus,
  adminDeleteReport,
  updateOwnProfile,
  changeOwnPassword,
  recordAuditLog,
  adminListAuditLogs,
  createBackupSnapshot,
  listSitemapBuilds,
} from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';
const TRUST_PROXY = process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1';
const FORCE_SECURE_COOKIE = process.env.FORCE_SECURE_COOKIE === 'true';
const SESSION_COOKIE = 'tf_session';
const MAX_BODY_BYTES = 100 * 1024;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://ddragon.leagueoflegends.com; connect-src 'self' https://ddragon.leagueoflegends.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
};

const CHAMPION_DISPLAY_NAMES = {
  MonkeyKing: 'Wukong',
  LeeSin: 'Lee Sin',
  MasterYi: 'Master Yi',
  MissFortune: 'Miss Fortune',
  TwistedFate: 'Twisted Fate',
  XinZhao: 'Xin Zhao',
  AurelionSol: 'Aurelion Sol',
  ChoGath: "Cho'Gath",
  Chogath: "Cho'Gath",
  DrMundo: 'Dr. Mundo',
  JarvanIV: 'Jarvan IV',
  Kaisa: "Kai'Sa",
  Khazix: "Kha'Zix",
  KogMaw: "Kog'Maw",
  KSante: "K'Sante",
  RekSai: "Rek'Sai",
  Renata: 'Renata Glasc',
  TahmKench: 'Tahm Kench',
  Velkoz: "Vel'Koz",
  Belveth: "Bel'Veth",
  Nunu: 'Nunu i Willump',
  Leblanc: 'LeBlanc',
  FiddleSticks: 'Fiddlesticks',
};

function formatChampDisplayName(champId) {
  const id = String(champId || '');
  return CHAMPION_DISPLAY_NAMES[id] || id;
}

const rateBuckets = new Map();

function getClientIp(req) {
  if (TRUST_PROXY) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(bucket, ip, limit, windowMs) {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  let entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > limit) {
    throw new AppError(429, 'Zbyt wiele żądań. Odczekaj chwilę i spróbuj ponownie.');
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateBuckets) {
    if (entry.resetAt <= now) rateBuckets.delete(key);
  }
}, 5 * 60 * 1000).unref();

setInterval(() => {
  purgeExpiredSessions();
}, 60 * 60 * 1000).unref();

function isHttpsRequest(req) {
  if (FORCE_SECURE_COOKIE) return true;
  if (TRUST_PROXY) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
  }
  return Boolean(req.socket?.encrypted);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function parseCookies(header) {
  const result = {};
  if (!header || typeof header !== 'string') return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(payload);
}

function makeSessionCookie(token, isSecure = false) {
  const secureFlag = isSecure ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${secureFlag}`;
}

function makeClearSessionCookie(isSecure = false) {
  const secureFlag = isSecure ? '; Secure' : '';
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.destroy();
        reject(new AppError(413, 'Żądanie jest zbyt duże.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw));
      } catch {
        reject(new AppError(400, 'Nieprawidłowy format JSON.'));
      }
    });
    req.on('error', () => {
      reject(new AppError(400, 'Błąd odczytu żądania.'));
    });
  });
}

function requireAuth(user) {
  if (!user) {
    throw new AppError(401, 'Musisz się zalogować, aby wykonać tę akcję.');
  }
  return user;
}

function requireAdmin(user) {
  const authUser = requireAuth(user);
  if (!authUser.isAdmin) {
    throw new AppError(403, 'Wymagane uprawnienia administratora.');
  }
  return authUser;
}

function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? '/index.html' : pathname;
  try {
    relPath = decodeURIComponent(relPath);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const candidate = path.resolve(PUBLIC_DIR, `.${relPath}`);
  if (candidate !== PUBLIC_DIR && !candidate.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let filePath = candidate;
  let stat = null;
  try {
    stat = fs.statSync(filePath);
  } catch {
    stat = null;
  }
  if (!stat || stat.isDirectory()) {
    const ext = path.extname(relPath);
    if (!ext) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
      stat = fs.statSync(filePath);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end(req.method === 'HEAD' ? undefined : 'Not Found');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const noCacheExts = new Set(['.html', '.js', '.mjs', '.css']);
  const cacheControl = noCacheExts.has(ext) ? 'no-cache' : 'public, max-age=3600';

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl, ...SECURITY_HEADERS });
    res.end();
    return;
  }

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    ETag: etag,
    'Cache-Control': cacheControl,
    ...SECURITY_HEADERS,
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

async function handleApi(req, res, url) {
  const { pathname, searchParams } = url;
  const method = req.method || 'GET';
  const ip = getClientIp(req);
  const isSecure = isHttpsRequest(req);
  const cookies = parseCookies(req.headers.cookie);
  const sessionToken = cookies[SESSION_COOKIE] || null;
  const user = sessionToken ? getUserBySessionToken(sessionToken) : null;

  // CSRF Origin check for mutating requests
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const originHeader = req.headers.origin;
    if (originHeader && req.headers.host) {
      let originHost = '';
      try {
        originHost = new URL(String(originHeader)).host.toLowerCase();
      } catch {
        throw new AppError(403, 'Nieprawidłowe źródło żądania.');
      }
      if (originHost !== String(req.headers.host).toLowerCase()) {
        throw new AppError(403, 'Nieprawidłowe źródło żądania.');
      }
    }
  }

  // Lightweight rate limiting
  if (
    (method === 'POST' && (pathname === '/api/auth/login' || pathname === '/api/auth/register')) ||
    (method === 'PATCH' && pathname === '/api/auth/password')
  ) {
    checkRateLimit('auth', ip, 25, 15 * 60 * 1000);
  } else if (
    method !== 'GET' &&
    method !== 'HEAD' &&
    (pathname.startsWith('/api/builds') || pathname.startsWith('/api/comments'))
  ) {
    checkRateLimit('write', ip, 90, 5 * 60 * 1000);
  }

  // Health
  if (method === 'GET' && pathname === '/api/health') {
    checkDbHealth();
    return sendJson(res, 200, { ok: true, uptime: Math.round(process.uptime()) });
  }

  // Auth
  if (method === 'GET' && pathname === '/api/auth/me') {
    return sendJson(res, 200, { user, demoAvailable: hasDemoAccount() });
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(req);
    const { user: createdUser, token } = registerUser(body);
    return sendJson(res, 201, { user: createdUser }, { 'Set-Cookie': makeSessionCookie(token, isSecure) });
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const { user: loggedUser, token } = loginUser(body);
    return sendJson(res, 200, { user: loggedUser }, { 'Set-Cookie': makeSessionCookie(token, isSecure) });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    if (sessionToken) deleteSession(sessionToken);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': makeClearSessionCookie(isSecure) });
  }

  if (method === 'PATCH' && pathname === '/api/auth/profile') {
    const authUser = requireAuth(user);
    const body = await readJsonBody(req);
    const updated = updateOwnProfile(authUser.id, body);
    return sendJson(res, 200, { user: updated });
  }

  if (method === 'PATCH' && pathname === '/api/auth/password') {
    const authUser = requireAuth(user);
    const body = await readJsonBody(req);
    const result = changeOwnPassword(authUser.id, body);
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': makeSessionCookie(result.token, isSecure) }
    );
  }

  // Build stats & personal builds
  if (method === 'GET' && pathname === '/api/builds/stats') {
    const stats = getChampionBuildStats(user?.id ?? null);
    return sendJson(res, 200, { stats });
  }

  if (method === 'GET' && pathname === '/api/builds/mine') {
    const authUser = requireAuth(user);
    const result = listUserBuilds(authUser.id);
    return sendJson(res, 200, result);
  }

  // Published builds list / create
  if (method === 'GET' && pathname === '/api/builds') {
    const builds = listPublishedBuilds({
      championId: searchParams.get('championId') || '',
      lane: searchParams.get('lane') || '',
      trollLevel: searchParams.get('trollLevel') || '',
      tag: searchParams.get('tag') || '',
      search: searchParams.get('search') || '',
      sort: searchParams.get('sort') || 'popular',
      viewerUserId: user?.id ?? null,
    });
    return sendJson(res, 200, { builds });
  }

  if (method === 'POST' && pathname === '/api/builds') {
    const authUser = requireAuth(user);
    const body = await readJsonBody(req);
    const build = createBuild(authUser.id, body);
    return sendJson(res, 201, { build });
  }

  // Build single / update / delete / actions
  const buildStatusMatch = pathname.match(/^\/api\/builds\/(\d+)\/status$/);
  if (buildStatusMatch && method === 'PATCH') {
    const authUser = requireAuth(user);
    const body = await readJsonBody(req);
    const build = updateBuildStatus(authUser.id, buildStatusMatch[1], body.status, Boolean(authUser.isAdmin));
    if (authUser.isAdmin && Number(build.authorId) !== Number(authUser.id)) {
      recordAuditLog({
        actorId: authUser.id,
        actorName: authUser.username,
        action: 'build_status',
        targetType: 'build',
        targetId: build.id,
        summary: `Zmienił status builda „${build.title}” na ${build.status}`,
      });
    }
    return sendJson(res, 200, { build });
  }

  const buildVoteMatch = pathname.match(/^\/api\/builds\/(\d+)\/vote$/);
  if (buildVoteMatch && method === 'POST') {
    const authUser = requireAuth(user);
    const result = toggleVote(authUser.id, buildVoteMatch[1]);
    return sendJson(res, 200, result);
  }

  const buildBookmarkMatch = pathname.match(/^\/api\/builds\/(\d+)\/bookmark$/);
  if (buildBookmarkMatch && method === 'POST') {
    const authUser = requireAuth(user);
    const result = toggleBookmark(authUser.id, buildBookmarkMatch[1]);
    return sendJson(res, 200, result);
  }

  const buildMatchRoute = pathname.match(/^\/api\/builds\/(\d+)\/match$/);
  if (buildMatchRoute && method === 'POST') {
    const authUser = requireAuth(user);
    const body = await readJsonBody(req);
    const result = reportMatchResult(authUser.id, buildMatchRoute[1], body);
    return sendJson(res, 200, result);
  }

  const buildReactRoute = pathname.match(/^\/api\/builds\/(\d+)\/react$/);
  if (buildReactRoute && method === 'POST') {
    const authUser = requireAuth(user);
    const body = await readJsonBody(req);
    const result = toggleReaction(authUser.id, buildReactRoute[1], body.kind);
    return sendJson(res, 200, result);
  }

  if (method === 'POST' && pathname === '/api/reports') {
    const authUser = requireAuth(user);
    checkRateLimit('write', ip, 90, 5 * 60 * 1000);
    const body = await readJsonBody(req);
    const report = createReport(authUser.id, body);
    return sendJson(res, 201, { report });
  }

  const buildCommentMatch = pathname.match(/^\/api\/builds\/(\d+)\/comments$/);
  if (buildCommentMatch && method === 'POST') {
    const authUser = requireAuth(user);
    const body = await readJsonBody(req);
    const comment = addComment(authUser.id, buildCommentMatch[1], body.body);
    return sendJson(res, 201, { comment });
  }

  const buildIdMatch = pathname.match(/^\/api\/builds\/(\d+)$/);
  if (buildIdMatch) {
    const buildId = buildIdMatch[1];
    if (method === 'GET') {
      const build = getBuildById(buildId, user?.id ?? null, Boolean(user?.isAdmin));
      return sendJson(res, 200, { build });
    }
    if (method === 'PUT') {
      const authUser = requireAuth(user);
      const body = await readJsonBody(req);
      const build = updateBuild(authUser.id, buildId, body, Boolean(authUser.isAdmin));
      if (authUser.isAdmin && Number(build.authorId) !== Number(authUser.id)) {
        recordAuditLog({
          actorId: authUser.id,
          actorName: authUser.username,
          action: 'build_edit',
          targetType: 'build',
          targetId: build.id,
          summary: `Edytował build „${build.title}” (autor: ${build.authorName})`,
        });
      }
      return sendJson(res, 200, { build });
    }
    if (method === 'DELETE') {
      const authUser = requireAuth(user);
      let existingTitle = `#${buildId}`;
      let existingAuthorId = null;
      if (authUser.isAdmin) {
        try {
          const ex = getBuildById(buildId, authUser.id, true);
          existingTitle = ex.title;
          existingAuthorId = ex.authorId;
        } catch {
          // ignore
        }
      }
      const result = deleteBuild(authUser.id, buildId, Boolean(authUser.isAdmin));
      if (authUser.isAdmin && existingAuthorId !== authUser.id) {
        recordAuditLog({
          actorId: authUser.id,
          actorName: authUser.username,
          action: 'build_delete',
          targetType: 'build',
          targetId: Number(buildId),
          summary: `Usunął build „${existingTitle}”`,
        });
      }
      return sendJson(res, 200, result);
    }
  }

  const commentDeleteMatch = pathname.match(/^\/api\/comments\/(\d+)$/);
  if (commentDeleteMatch && method === 'DELETE') {
    const authUser = requireAuth(user);
    const result = deleteComment(authUser.id, commentDeleteMatch[1], Boolean(authUser.isAdmin));
    if (authUser.isAdmin) {
      recordAuditLog({
        actorId: authUser.id,
        actorName: authUser.username,
        action: 'comment_delete',
        targetType: 'comment',
        targetId: Number(commentDeleteMatch[1]),
        summary: `Usunął komentarz #${commentDeleteMatch[1]}`,
      });
    }
    return sendJson(res, 200, result);
  }

  // Public user profile & leaderboard
  if (method === 'GET' && pathname === '/api/leaderboard') {
    return sendJson(res, 200, getLeaderboard(user?.id ?? null));
  }

  const userProfileMatch = pathname.match(/^\/api\/users\/(.+)$/);
  if (userProfileMatch && method === 'GET') {
    let name = '';
    try {
      name = decodeURIComponent(userProfileMatch[1]);
    } catch {
      throw new AppError(400, 'Nieprawidłowy nick.');
    }
    return sendJson(res, 200, getPublicUserProfile(name, user?.id ?? null));
  }

  // Admin panel API
  if (pathname.startsWith('/api/admin/')) {
    const adminUser = requireAdmin(user);

    if (method === 'GET' && pathname === '/api/admin/overview') {
      return sendJson(res, 200, { overview: getAdminOverview() });
    }

    if (method === 'GET' && pathname === '/api/admin/users') {
      return sendJson(res, 200, { users: adminListUsers(searchParams.get('search') || '') });
    }

    if (method === 'POST' && pathname === '/api/admin/users') {
      const body = await readJsonBody(req);
      const created = adminCreateUser(body);
      recordAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.username,
        action: 'user_create',
        targetType: 'user',
        targetId: created.id,
        summary: `Utworzył konto ${created.username}${created.riotTag} (${created.role})`,
      });
      return sendJson(res, 201, { user: created });
    }

    const userRoleMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/role$/);
    if (userRoleMatch && method === 'PATCH') {
      const body = await readJsonBody(req);
      const updated = adminSetUserRole(adminUser.id, userRoleMatch[1], body.role);
      recordAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.username,
        action: 'user_role',
        targetType: 'user',
        targetId: updated.id,
        summary: `Ustawił rolę ${updated.role} dla ${updated.username}${updated.riotTag}`,
      });
      return sendJson(res, 200, { user: updated });
    }

    const userBanMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/ban$/);
    if (userBanMatch && method === 'PATCH') {
      const body = await readJsonBody(req);
      const updated = adminSetUserBan(adminUser.id, userBanMatch[1], body.isBanned, body.reason || '');
      recordAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.username,
        action: updated.isBanned ? 'user_ban' : 'user_unban',
        targetType: 'user',
        targetId: updated.id,
        summary: updated.isBanned
          ? `Zbanował ${updated.username}${updated.riotTag}${updated.banReason ? ` (${updated.banReason})` : ''}`
          : `Odbanował ${updated.username}${updated.riotTag}`,
      });
      return sendJson(res, 200, { user: updated });
    }

    const userPassMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/password$/);
    if (userPassMatch && method === 'PATCH') {
      const body = await readJsonBody(req);
      const result = adminResetUserPassword(userPassMatch[1], body.password);
      recordAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.username,
        action: 'user_password_reset',
        targetType: 'user',
        targetId: Number(userPassMatch[1]),
        summary: `Zresetował hasło dla ${result.username || `#${userPassMatch[1]}`}`,
      });
      return sendJson(res, 200, { ok: true });
    }

    const userDelMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (userDelMatch && method === 'DELETE') {
      const result = adminDeleteUser(adminUser.id, userDelMatch[1]);
      recordAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.username,
        action: 'user_delete',
        targetType: 'user',
        targetId: Number(userDelMatch[1]),
        summary: `Usunął konto #${userDelMatch[1]}`,
      });
      return sendJson(res, 200, result);
    }

    if (method === 'GET' && pathname === '/api/admin/builds') {
      const builds = adminListBuilds({
        search: searchParams.get('search') || '',
        status: searchParams.get('status') || '',
      });
      return sendJson(res, 200, { builds });
    }

    if (method === 'GET' && pathname === '/api/admin/comments') {
      const comments = adminListComments(searchParams.get('search') || '');
      return sendJson(res, 200, { comments });
    }

    const buildFeaturedMatch = pathname.match(/^\/api\/admin\/builds\/(\d+)\/featured$/);
    if (buildFeaturedMatch && method === 'PATCH') {
      const body = await readJsonBody(req);
      const build = adminSetBuildFeatured(buildFeaturedMatch[1], Boolean(body.isFeatured));
      recordAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.username,
        action: 'build_feature',
        targetType: 'build',
        targetId: build.id,
        summary: `${build.isFeatured ? 'Przypiął jako Polecane' : 'Odpiął z Polecanych'}: „${build.title}”`,
      });
      return sendJson(res, 200, { build });
    }

    if (method === 'GET' && pathname === '/api/admin/reports') {
      const reports = adminListReports(searchParams.get('status') || 'open');
      return sendJson(res, 200, { reports });
    }

    const reportIdMatch = pathname.match(/^\/api\/admin\/reports\/(\d+)$/);
    if (reportIdMatch) {
      if (method === 'PATCH') {
        const body = await readJsonBody(req);
        const report = adminUpdateReportStatus(reportIdMatch[1], body.status);
        recordAuditLog({
          actorId: adminUser.id,
          actorName: adminUser.username,
          action: 'report_update',
          targetType: 'report',
          targetId: report.id,
          summary: `Zmienił status zgłoszenia #${report.id} na ${report.status}`,
        });
        return sendJson(res, 200, { report });
      }
      if (method === 'DELETE') {
        const result = adminDeleteReport(reportIdMatch[1]);
        recordAuditLog({
          actorId: adminUser.id,
          actorName: adminUser.username,
          action: 'report_delete',
          targetType: 'report',
          targetId: Number(reportIdMatch[1]),
          summary: `Usunął wpis zgłoszenia #${reportIdMatch[1]}`,
        });
        return sendJson(res, 200, result);
      }
    }

    if (method === 'GET' && pathname === '/api/admin/audit') {
      return sendJson(res, 200, { logs: adminListAuditLogs(120) });
    }

    if (method === 'GET' && pathname === '/api/admin/backup') {
      const snapPath = createBackupSnapshot();
      const stat = fs.statSync(snapPath);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      recordAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.username,
        action: 'db_backup',
        targetType: 'system',
        summary: `Pobrał kopię bazy danych (${Math.round(stat.size / 1024)} KB)`,
      });
      res.writeHead(200, {
        'Content-Type': 'application/x-sqlite3',
        'Content-Disposition': `attachment; filename="trollforge-backup-${stamp}.db"`,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
        ...SECURITY_HEADERS,
      });
      const stream = fs.createReadStream(snapPath);
      const cleanup = () => {
        fs.unlink(snapPath, () => {});
      };
      stream.on('close', cleanup);
      stream.on('error', () => {
        cleanup();
        res.destroy();
      });
      stream.pipe(res);
      return;
    }
  }

  throw new AppError(404, 'Nie znaleziono zasobu API.');
}

function escapeHtmlAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPublicOrigin(req) {
  if (process.env.SITE_URL && String(process.env.SITE_URL).trim()) {
    return String(process.env.SITE_URL).trim().replace(/\/+$/, '');
  }
  const host = String(req.headers.host || 'trollforge.app').trim();
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  return `${proto}://${host}`;
}

function serveRobotsTxt(req, res) {
  const origin = getPublicOrigin(req);
  const body = `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'public, max-age=3600',
    ...SECURITY_HEADERS,
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function serveSitemapXml(req, res) {
  const origin = getPublicOrigin(req);
  const builds = listSitemapBuilds();
  const today = new Date().toISOString().slice(0, 10);
  const homeLastmod =
    builds.length && /^\d{4}-\d{2}-\d{2}$/.test(builds[0].lastmod)
      ? builds[0].lastmod
      : today;

  const urls = [
    `  <url>\n    <loc>${escapeHtmlAttr(origin)}/</loc>\n    <lastmod>${homeLastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    ...builds.map((b) => {
      const modTag = /^\d{4}-\d{2}-\d{2}$/.test(b.lastmod)
        ? `\n    <lastmod>${b.lastmod}</lastmod>`
        : '';
      return `  <url>\n    <loc>${escapeHtmlAttr(origin)}/b/${b.id}</loc>${modTag}\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`;
    }),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  res.writeHead(200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Content-Length': Buffer.byteLength(xml),
    'Cache-Control': 'public, max-age=300',
    ...SECURITY_HEADERS,
  });
  res.end(req.method === 'HEAD' ? undefined : xml);
}

function serveOpenGraphBuild(req, res, buildId) {
  const id = Number(buildId);
  let build = null;
  try {
    build = getBuildById(id, null, false);
  } catch {
    build = null;
  }

  if (!build || build.status !== 'published') {
    res.writeHead(302, { Location: `/#/build/${encodeURIComponent(buildId)}`, ...SECURITY_HEADERS });
    res.end();
    return;
  }

  const origin = getPublicOrigin(req);
  const canonicalUrl = `${origin}/b/${build.id}`;
  const champLabel = formatChampDisplayName(build.championId);
  const totalGames = Number(build.winCount || 0) + Number(build.lossCount || 0);
  const wrPart =
    totalGames > 0
      ? ` • ${Math.round((build.winCount / totalGames) * 100)}% WR (${totalGames} gier)`
      : '';
  const patchPart = build.patchVersion ? ` • Patch ${build.patchVersion}` : '';
  const guidePart = build.guide
    ? ` — ${build.guide.replace(/\s+/g, ' ').slice(0, 140)}`
    : '';
  const ogTitle = `${build.title} — ${champLabel} (${build.lane}) | TrollForge`;
  const ogDesc = `${'🔥'.repeat(build.trollLevel)} Troll ${build.trollLevel}/5 • Autor: ${build.authorName}${build.authorTag}${patchPart}${wrPart}${guidePart}`;
  const ogImage = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${encodeURIComponent(build.championId)}_0.jpg`;
  const targetHash = `/#/build/${build.id}`;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: ogTitle,
    description: ogDesc,
    inLanguage: 'pl',
    url: canonicalUrl,
    image: ogImage,
    datePublished: build.createdAt ? `${build.createdAt.replace(' ', 'T')}Z` : undefined,
    dateModified: build.updatedAt ? `${build.updatedAt.replace(' ', 'T')}Z` : undefined,
    author: {
      '@type': 'Person',
      name: `${build.authorName}${build.authorTag}`,
    },
    publisher: {
      '@type': 'Organization',
      name: 'TrollForge',
      url: origin,
    },
  }).replace(/</g, '\\u003c');

  const tagsLine = (build.tags || []).length
    ? `<p style="color:#f0abfc;font-size:14px;">Tagi: ${build.tags.map((t) => `#${escapeHtmlAttr(t)}`).join(' ')}</p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(ogTitle)}</title>
  <meta name="description" content="${escapeHtmlAttr(ogDesc)}" />
  <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta name="theme-color" content="#D946EF" />
  <meta property="og:type" content="article" />
  <meta property="og:locale" content="pl_PL" />
  <meta property="og:site_name" content="TrollForge" />
  <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />
  <meta property="og:description" content="${escapeHtmlAttr(ogDesc)}" />
  <meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />
  <meta name="twitter:description" content="${escapeHtmlAttr(ogDesc)}" />
  <meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />
  <script type="application/ld+json">${jsonLd}</script>
</head>
<body style="background:#070b13;color:#f0e6d2;font-family:system-ui,sans-serif;padding:40px 20px;max-width:760px;margin:0 auto;line-height:1.6;">
  <main>
    <p style="color:#0ac8b9;font-weight:700;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">TrollForge — League of Legends Troll Build</p>
    <h1 style="margin:8px 0 10px;font-size:28px;">${escapeHtmlAttr(build.title)}</h1>
    <p style="color:#cbd5e1;margin:0 0 14px;">
      Bohater: <strong>${escapeHtmlAttr(champLabel)}</strong> • Linia: <strong>${escapeHtmlAttr(build.lane)}</strong> • Poziom trolla: <strong>${build.trollLevel}/5</strong>${build.patchVersion ? ` • Patch ${escapeHtmlAttr(build.patchVersion)}` : ''} • Autor: <strong>${escapeHtmlAttr(build.authorName)}${escapeHtmlAttr(build.authorTag)}</strong>${escapeHtmlAttr(wrPart)}
    </p>
    ${build.guide ? `<article style="background:#0d1422;border:1px solid rgba(200,170,110,0.25);border-radius:10px;padding:16px;color:#e2e8f0;white-space:pre-wrap;">${escapeHtmlAttr(build.guide)}</article>` : ''}
    ${tagsLine}
    <p style="margin-top:20px;"><a href="${targetHash}" style="color:#d946ef;font-weight:700;">Otwórz pełny build z przedmiotami, runami i eksportem do klienta LoL-a →</a></p>
  </main>
  <script>location.replace(${JSON.stringify(targetHash)});</script>
</body>
</html>`;

  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'public, max-age=120',
    ...SECURITY_HEADERS,
  });
  res.end(req.method === 'HEAD' ? undefined : html);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const ogMatch = url.pathname.match(/^\/b\/(\d+)\/?$/);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else if (url.pathname === '/robots.txt' && (req.method === 'GET' || req.method === 'HEAD')) {
      serveRobotsTxt(req, res);
    } else if (url.pathname === '/sitemap.xml' && (req.method === 'GET' || req.method === 'HEAD')) {
      serveSitemapXml(req, res);
    } else if (ogMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      serveOpenGraphBuild(req, res, ogMatch[1]);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, url.pathname);
    } else {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Method Not Allowed');
    }
  } catch (err) {
    if (err instanceof AppError) {
      sendJson(res, err.status, { error: err.message });
    } else {
      console.error('Server error:', err);
      sendJson(res, 500, { error: 'Wewnętrzny błąd serwera.' });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`TrollForge server running at http://${HOST}:${PORT}`);
});

let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down gracefully...`);
  const forceTimer = setTimeout(() => {
    console.error('Forced exit after shutdown timeout.');
    process.exit(1);
  }, 5000);
  forceTimer.unref();

  server.close(() => {
    closeDb();
    clearTimeout(forceTimer);
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
