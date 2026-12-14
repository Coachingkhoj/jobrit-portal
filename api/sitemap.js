const PAGE_SIZE = 1000;
const URLS_PER_SITEMAP = 5000;
const FETCH_TIMEOUT_MS = 8000;

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createJobSlug(title, id) {
  const cleanTitle =
    String(title || 'job')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'job';
  return `${cleanTitle}-${id}`;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOpenJobCount(supabaseUrl, supabaseKey) {
  const endpoint =
    `${supabaseUrl}/rest/v1/jobs?select=id&status=eq.Open&limit=1`;

  const response = await fetchWithTimeout(endpoint, {
    method: 'HEAD',
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      Prefer: 'count=exact'
    }
  });

  if (!response.ok) {
    throw new Error(`Supabase count failed with status ${response.status}`);
  }

  const contentRange = response.headers.get('content-range') || '';
  const match = contentRange.match(/\/(\d+)$/);
  return match ? Number(match[1]) : null;
}

async function fetchOpenJobsRange(supabaseUrl, supabaseKey, startOffset, maxRows) {
  const collected = [];
  const targetEnd = startOffset + maxRows;

  for (let offset = startOffset; offset < targetEnd; offset += PAGE_SIZE) {
    const chunkLimit = Math.min(PAGE_SIZE, targetEnd - offset);
    const endpoint =
      `${supabaseUrl}/rest/v1/jobs?select=id,title,created_at,updated_at,status` +
      `&status=eq.Open&order=created_at.desc&limit=${chunkLimit}&offset=${offset}`;

    const response = await fetchWithTimeout(endpoint, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`Supabase sitemap fetch failed with status ${response.status}`);
    }

    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      break;
    }

    collected.push(...rows);
    if (rows.length < chunkLimit) {
      break;
    }
  }

  return collected;
}

function buildUrlSetXml(baseUrl, staticUrls, jobs, includeStatic, today) {
  const staticEntries = includeStatic
    ? staticUrls.map((item) => {
        const loc = item.path === '/' ? `${baseUrl}/` : `${baseUrl}${item.path}`;
        return [
          '  <url>',
          `    <loc>${escapeXml(loc)}</loc>`,
          `    <lastmod>${today}</lastmod>`,
          `    <changefreq>${item.changefreq}</changefreq>`,
          `    <priority>${item.priority}</priority>`,
          '  </url>'
        ].join('\n');
      })
    : [];

  const jobEntries = jobs.map((job) => {
    const slug = createJobSlug(job.title, job.id);
    const loc = `${baseUrl}/job/${encodeURIComponent(slug)}`;
    const rawDate = job.updated_at || job.created_at;
    const parsedDate =
      rawDate && !Number.isNaN(new Date(rawDate).getTime())
        ? new Date(rawDate).toISOString().split('T')[0]
        : today;

    return [
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      `    <lastmod>${parsedDate}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      '    <priority>0.8</priority>',
      '  </url>'
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticEntries,
    ...jobEntries,
    '</urlset>'
  ].join('\n');
}

function buildSitemapIndexXml(baseUrl, pageCount, today) {
  const entries = [];
  for (let page = 1; page <= pageCount; page++) {
    const loc = `${baseUrl}/api/sitemap.xml?page=${page}`;
    entries.push(
      [
        '  <sitemap>',
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${today}</lastmod>`,
        '  </sitemap>'
      ].join('\n')
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</sitemapindex>'
  ].join('\n');
}

export default async function handler(req, res) {
  const baseUrl = (process.env.SITE_ORIGIN || 'https://jobrit-portal.vercel.app').replace(/\/+$/, '');
  const staticUrls = [
    { path: '/', changefreq: 'daily', priority: '1.0' },
    { path: '/about', changefreq: 'monthly', priority: '0.6' },
    { path: '/contact', changefreq: 'monthly', priority: '0.6' },
    { path: '/privacy-policy', changefreq: 'monthly', priority: '0.6' },
    { path: '/terms', changefreq: 'monthly', priority: '0.6' }
  ];

  const supabaseUrl = process.env.SUPABASE_URL || 'https://fnktheeuobmbnrwuvbbk.supabase.co';
  const supabaseKey = process.env.SUPABASE_ANON_KEY || 'sb_publishable_-1QJIB7cq4tsg80a13Cgbw_q1MAOqy8';
  const today = new Date().toISOString().split('T')[0];

  const rawPage = req.query?.page;
  const requestedPage = rawPage !== undefined ? Math.max(1, parseInt(rawPage, 10) || 1) : null;

  let xml = '';
  let hasJobs = false;
  let fetchSucceeded = false;

  try {
    if (requestedPage !== null) {
      const startOffset = (requestedPage - 1) * URLS_PER_SITEMAP;
      const jobs = await fetchOpenJobsRange(supabaseUrl, supabaseKey, startOffset, URLS_PER_SITEMAP);
      fetchSucceeded = true;
      hasJobs = jobs.length > 0;
      xml = buildUrlSetXml(baseUrl, staticUrls, jobs, requestedPage === 1, today);
    } else {
      const totalOpenJobs = await fetchOpenJobCount(supabaseUrl, supabaseKey);
      if (typeof totalOpenJobs === 'number' && totalOpenJobs > URLS_PER_SITEMAP) {
        const pageCount = Math.ceil(totalOpenJobs / URLS_PER_SITEMAP);
        fetchSucceeded = true;
        hasJobs = true;
        xml = buildSitemapIndexXml(baseUrl, pageCount, today);
      } else {
        const jobs = await fetchOpenJobsRange(supabaseUrl, supabaseKey, 0, URLS_PER_SITEMAP);
        fetchSucceeded = true;
        hasJobs = jobs.length > 0;
        xml = buildUrlSetXml(baseUrl, staticUrls, jobs, true, today);
      }
    }
  } catch (err) {
    console.error('Sitemap fetch error:', err);
    xml = buildUrlSetXml(baseUrl, staticUrls, [], requestedPage === null || requestedPage === 1, today);
  }

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  if (fetchSucceeded && hasJobs) {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  }

  return res.status(200).send(xml);
}
