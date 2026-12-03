/* Shared Fetch API wrapper: one place for headers, JSON parsing and errors. */
(function () {
  'use strict';

  class ApiError extends Error {
    constructor(message, status, details) {
      super(message);
      this.name = 'ApiError';
      this.status = status;       // 0 means network error
      this.details = details;
    }
  }

  function buildUrl(path, query) {
    const base = (window.SG.config.API_BASE_URL || '').replace(/\/$/, '');
    let url = base + path;
    if (query) {
      const params = new URLSearchParams();
      Object.keys(query).forEach((k) => {
        const v = query[k];
        if (v !== undefined && v !== null && v !== '') params.append(k, v);
      });
      const qs = params.toString();
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }
    return url;
  }

  async function request(method, path, { body, query, redirectOn401 = true } = {}) {
    const headers = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
    const opts = { method, headers, credentials: 'include' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(buildUrl(path, query), opts);
    } catch (_) {
      throw new ApiError('Could not reach the server. Check your internet connection and try again.', 0);
    }

    let data = null;
    const type = res.headers.get('content-type') || '';
    if (type.includes('application/json')) {
      try { data = await res.json(); } catch (_) { data = null; }
    }

    if (!res.ok) {
      const message = (data && data.error) || defaultMessage(res.status);
      if (res.status === 401 && redirectOn401 && !location.pathname.endsWith('/login.html')) {
        const next = encodeURIComponent(location.pathname + location.search);
        location.href = '/login.html?next=' + next;
      }
      throw new ApiError(message, res.status, data && data.details);
    }
    return data;
  }

  function defaultMessage(status) {
    if (status === 401) return 'Please sign in to continue.';
    if (status === 403) return 'You do not have permission to do this.';
    if (status === 404) return 'The requested record was not found or is not accessible.';
    if (status === 429) return 'Too many requests. Please wait a moment and try again.';
    if (status >= 500) return 'The server had a problem. Please try again shortly.';
    return 'The request could not be completed.';
  }

  window.SG.ApiError = ApiError;
  window.SG.api = {
    get: (path, query, opts) => request('GET', path, { query, ...(opts || {}) }),
    post: (path, body, opts) => request('POST', path, { body: body || {}, ...(opts || {}) }),
    put: (path, body) => request('PUT', path, { body: body || {} }),
    patch: (path, body) => request('PATCH', path, { body: body || {} }),
    del: (path) => request('DELETE', path)
  };
})();
