const MAX_SITEMAP_URLS = 10000;
const PAGE_SIZE = 1000;

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createJobSlug(title, id) {
  const cleanTitle = String(title || 'job')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'job';
  return `${cleanTitle}-${id}`;
}

async function fetchOpenJobs(supabaseUrl, supabaseKey) {
  const allJobs = [];

  for (let offset = 0; offset < MAX_SITEMAP_URLS; offset += PAGE_SIZE) {
    const end = Math.min(offset + PAGE_SIZE - 1, MAX_SITEMAP_URLS - 1);
    const endpoint =
      `${supabaseUrl}/rest/v1/jobs?select=id,title,created_at,updated_at,status` +
      `&status=eq.Open&order=created_at.desc&limit=${end - offset + 1}&offset=${offset}`;

    const response = await fetch(endpoint, {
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

    allJobs.push(...rows);
    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return allJobs.slice(0, MAX_SITEMAP_URLS);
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

  let jobs = [];
  let fetchSucceeded = false;

  try {
    jobs = await fetchOpenJobs(supabaseUrl, supabaseKey);
    fetchSucceeded = true;
  } catch (err) {
    console.error('Sitemap fetch error:', err);
  }

  const today = new Date().toISOString().split('T')[0];

  const staticEntries = staticUrls.map((item) => {
    const loc = item.path === '/' ? `${baseUrl}/` : `${baseUrl}${item.path}`;
    return [
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      `    <lastmod>${today}</lastmod>`,
      `    <changefreq>${item.changefreq}</changefreq>`,
      `    <priority>${item.priority}</priority>`,
      '  </url>'
    ].join('\n');
  });

  const jobEntries = jobs.map((job) => {
    const slug = createJobSlug(job.title, job.id);
    const loc = `${baseUrl}/job/${encodeURIComponent(slug)}`;
    const rawDate = job.updated_at || job.created_at;
    const parsedDate = rawDate && !Number.isNaN(new Date(rawDate).getTime())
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

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticEntries,
    ...jobEntries,
    '</urlset>'
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  if (fetchSucceeded && jobs.length > 0) {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  }

  return res.status(200).send(xml);
}
