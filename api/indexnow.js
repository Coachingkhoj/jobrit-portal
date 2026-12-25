// api/indexnow.js

const SITE_HOST = 'www.jobritpro.com';
const SITE_ORIGIN = `https://${SITE_HOST}`;
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const DEFAULT_INDEXNOW_KEY = '0c05c09c554f41f4b629cd084fae2cbb';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_URLS_PER_BATCH = 10000;

function getIndexNowKey() {
  return String(process.env.INDEXNOW_KEY || DEFAULT_INDEXNOW_KEY).trim();
}

function getWebhookSecret() {
  return String(process.env.INDEXNOW_WEBHOOK_SECRET || '').trim();
}

function isAuthorized(req) {
  const expectedSecret = getWebhookSecret();
  if (!expectedSecret) {
    // Fail closed if secret is not configured in environment
    return false;
  }
  const providedSecret = String(req.headers['x-indexnow-secret'] || '').trim();
  return providedSecret.length > 0 && providedSecret === expectedSecret;
}

function createJobSlug(title, id) {
  const cleanTitle = String(title || 'job')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const safeId = String(id || '').trim();
  return safeId ? `${cleanTitle || 'job'}-${safeId}` : (cleanTitle || 'job');
}

function buildJobUrl(record) {
  if (!record || typeof record !== 'object') return null;
  if (!record.id && !record.slug) return null;
  const slug = record.slug
    ? String(record.slug).trim().replace(/^\/+|\/+$/g, '')
    : createJobSlug(record.title, record.id);
  return `${SITE_ORIGIN}/job/${encodeURI(slug)}`;
}

function isOpenStatus(status) {
  return String(status || '').trim().toLowerCase() === 'open';
}

function isWithin30DayWindow(record) {
  if (!record || typeof record !== 'object') return false;
  const nowMs = Date.now();

  // If explicit expires_at exists, respect it first
  if (record.expires_at) {
    const expMs = new Date(record.expires_at).getTime();
    if (!Number.isNaN(expMs) && expMs <= nowMs) {
      return false;
    }
  }

  // Fallback to 30-day window from created_at (matches 30-day validThrough rule)
  if (record.created_at) {
    const createdMs = new Date(record.created_at).getTime();
    if (!Number.isNaN(createdMs) && (nowMs - createdMs) > THIRTY_DAYS_MS) {
      return false;
    }
  }

  return true;
}

function normalizeToSiteUrl(input) {
  if (!input) return null;
  const raw = String(input).trim();
  if (!raw) return null;

  try {
    const parsed = raw.startsWith('http://') || raw.startsWith('https://')
      ? new URL(raw)
      : new URL(raw.startsWith('/') ? raw : `/${raw}`, SITE_ORIGIN);

    if (parsed.hostname !== SITE_HOST && parsed.hostname !== 'jobritpro.com') {
      return null;
    }
    parsed.protocol = 'https:';
    parsed.hostname = SITE_HOST;
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildUrlsFromWebhook(payload) {
  const eventType = String(payload?.type || '').toUpperCase();
  const record = payload?.record && typeof payload.record === 'object' ? payload.record : null;
  const oldRecord = payload?.old_record && typeof payload.old_record === 'object' ? payload.old_record : null;

  // Strict Open-only rule: skip Closed, Paused, Draft, Delete, or missing record
  if (!record || (eventType !== 'INSERT' && eventType !== 'UPDATE')) {
    return { urls: [], reason: `skipped_event_or_missing_record:${eventType || 'unknown'}` };
  }

  if (!isOpenStatus(record.status)) {
    return { urls: [], reason: `skipped_non_open_status:${record.status || 'none'}` };
  }

  if (!isWithin30DayWindow(record)) {
    return { urls: [], reason: 'skipped_expired_30_days' };
  }

  const newJobUrl = buildJobUrl(record);
  if (!newJobUrl) {
    return { urls: [], reason: 'missing_job_id_or_slug' };
  }

  const urls = [];

  if (eventType === 'INSERT') {
    urls.push(newJobUrl, `${SITE_ORIGIN}/`);
    return { urls, reason: 'insert_open_job_and_home' };
  }

  // UPDATE on Open + valid 30-day window
  urls.push(newJobUrl);

  if (oldRecord) {
    const oldWasOpen = isOpenStatus(oldRecord.status);
    const oldUrl = buildJobUrl(oldRecord);

    // If title/slug changed, include old URL too
    if (oldUrl && oldUrl !== newJobUrl) {
      urls.push(oldUrl);
    }

    // If transitioning into Open (e.g. Paused -> Open), refresh homepage too
    if (!oldWasOpen) {
      urls.push(`${SITE_ORIGIN}/`);
    }
  }

  return { urls, reason: 'update_open_job' };
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!isAuthorized(req)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized webhook secret' });
  }

  const payload = parseBody(req);
  const key = getIndexNowKey();
  const keyLocation = `${SITE_ORIGIN}/${key}.txt`;

  let rawUrls = [];
  let decisionReason = 'webhook';

  if (Array.isArray(payload.urlList) || Array.isArray(payload.urls)) {
    rawUrls = Array.isArray(payload.urlList) ? payload.urlList : payload.urls;
    decisionReason = 'manual_url_list';
  } else {
    const built = buildUrlsFromWebhook(payload);
    rawUrls = built.urls;
    decisionReason = built.reason;
  }

  const urlList = [...new Set(rawUrls.map(normalizeToSiteUrl).filter(Boolean))]
    .slice(0, MAX_URLS_PER_BATCH);

  if (urlList.length === 0) {
    return res.status(200).json({
      ok: true,
      submitted: false,
      reason: decisionReason,
      urlList: []
    });
  }

  const indexNowPayload = {
    host: SITE_HOST,
    key,
    keyLocation,
    urlList
  };

  try {
    const response = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8'
      },
      body: JSON.stringify(indexNowPayload)
    });

    const responseText = await response.text();
    const accepted = response.status === 200 || response.status === 202;

    return res.status(accepted ? 200 : 502).json({
      ok: accepted,
      submitted: accepted,
      reason: decisionReason,
      upstreamStatus: response.status,
      upstreamBody: responseText.slice(0, 500),
      urlList
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      submitted: false,
      reason: decisionReason,
      error: err?.message || 'IndexNow dispatch failed',
      urlList
    });
  }
}
