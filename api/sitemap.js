export default async function handler(req, res) {
  const baseUrl = 'https://jobrit-portal.vercel.app';
  const staticUrls = [
    '/',
    '/about',
    '/contact',
    '/privacy-policy',
    '/terms'
  ];

  const supabaseUrl = process.env.SUPABASE_URL || 'https://fnktheeuobmbnrwuvbbk.supabase.co';
  const supabaseKey = process.env.SUPABASE_ANON_KEY || 'sb_publishable_-1QJIB7cq4tsg80a13Cgbw_q1MAOqy8';

  let jobUrls = [];
  try {
    const endpoint = `${supabaseUrl}/rest/v1/jobs?select=id,title,created_at,status&status=eq.Open&order=created_at.desc`;
    const response = await fetch(endpoint, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`
      }
    });
    if (response.ok) {
      const jobs = await response.json();
      jobUrls = (Array.isArray(jobs) ? jobs : []).map((job) => {
        const cleanTitle = String(job.title || 'job')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'job';
        return {
          loc: `${baseUrl}/job/${encodeURIComponent(`${cleanTitle}-${job.id}`)}`,
          lastmod: job.created_at ? new Date(job.created_at).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
        };
      });
    }
  } catch (err) {
    console.error('Sitemap fetch error:', err);
  }

  const today = new Date().toISOString().split('T')[0];
  const xmlEntries = [
    ...staticUrls.map((path) => {
      const fullLoc = path === '/' ? `${baseUrl}/` : `${baseUrl}${path}`;
      return `  <url>
    <loc>${fullLoc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${path === '/' ? 'daily' : 'monthly'}</changefreq>
    <priority>${path === '/' ? '1.0' : '0.6'}</priority>
  </url>`;
    }),
    ...jobUrls.map((entry) => `  <url>
    <loc>${entry.loc}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`)
  ].join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${xmlEntries}
</urlset>`;

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.status(200).send(xml);
}
