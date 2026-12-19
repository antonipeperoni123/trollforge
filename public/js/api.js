async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body = options.body;
  if (body !== undefined && typeof body !== 'string') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers,
    body,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Błąd serwera (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getMe: () => request('/api/auth/me'),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  getStats: () => request('/api/builds/stats'),
  getMine: () => request('/api/builds/mine'),
  getBuilds: (params = {}) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        sp.set(k, String(v));
      }
    }
    const qs = sp.toString();
    return request(`/api/builds${qs ? `?${qs}` : ''}`);
  },
  getBuild: (id) => request(`/api/builds/${id}`),
  createBuild: (payload) => request('/api/builds', { method: 'POST', body: payload }),
  updateBuild: (id, payload) => request(`/api/builds/${id}`, { method: 'PUT', body: payload }),
  updateBuildStatus: (id, status) =>
    request(`/api/builds/${id}/status`, { method: 'PATCH', body: { status } }),
  deleteBuild: (id) => request(`/api/builds/${id}`, { method: 'DELETE' }),
  toggleVote: (id) => request(`/api/builds/${id}/vote`, { method: 'POST' }),
  toggleBookmark: (id) => request(`/api/builds/${id}/bookmark`, { method: 'POST' }),
  reportMatch: (id, payload) =>
    request(`/api/builds/${id}/match`, {
      method: 'POST',
      body: typeof payload === 'string' ? { result: payload } : payload,
    }),
  addComment: (id, body) =>
    request(`/api/builds/${id}/comments`, { method: 'POST', body: { body } }),
  deleteComment: (id) => request(`/api/comments/${id}`, { method: 'DELETE' }),

  adminOverview: () => request('/api/admin/overview'),
  adminGetUsers: (search = '') =>
    request(`/api/admin/users${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  adminCreateUser: (payload) => request('/api/admin/users', { method: 'POST', body: payload }),
  adminSetRole: (id, role) =>
    request(`/api/admin/users/${id}/role`, { method: 'PATCH', body: { role } }),
  adminSetBan: (id, isBanned, reason = '') =>
    request(`/api/admin/users/${id}/ban`, { method: 'PATCH', body: { isBanned, reason } }),
  adminResetPassword: (id, password) =>
    request(`/api/admin/users/${id}/password`, { method: 'PATCH', body: { password } }),
  adminDeleteUser: (id) => request(`/api/admin/users/${id}`, { method: 'DELETE' }),
  adminGetBuilds: ({ search = '', status = '' } = {}) => {
    const sp = new URLSearchParams();
    if (search) sp.set('search', search);
    if (status) sp.set('status', status);
    const qs = sp.toString();
    return request(`/api/admin/builds${qs ? `?${qs}` : ''}`);
  },
  adminGetComments: (search = '') =>
    request(`/api/admin/comments${search ? `?search=${encodeURIComponent(search)}` : ''}`),

  getUserProfile: (username) => request(`/api/users/${encodeURIComponent(username)}`),
  getLeaderboard: () => request('/api/leaderboard'),

  updateProfile: (payload) => request('/api/auth/profile', { method: 'PATCH', body: payload }),
  changePassword: (payload) => request('/api/auth/password', { method: 'PATCH', body: payload }),
  toggleReaction: (id, kind) =>
    request(`/api/builds/${id}/react`, { method: 'POST', body: { kind } }),
  createReport: (payload) => request('/api/reports', { method: 'POST', body: payload }),

  adminSetFeatured: (id, isFeatured) =>
    request(`/api/admin/builds/${id}/featured`, { method: 'PATCH', body: { isFeatured } }),
  adminGetReports: (status = 'open') =>
    request(`/api/admin/reports?status=${encodeURIComponent(status)}`),
  adminUpdateReport: (id, status) =>
    request(`/api/admin/reports/${id}`, { method: 'PATCH', body: { status } }),
  adminDeleteReport: (id) => request(`/api/admin/reports/${id}`, { method: 'DELETE' }),
  adminGetAuditLogs: () => request('/api/admin/audit'),
};
