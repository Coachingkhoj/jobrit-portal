function escapeXml(str = '') {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function createJobSlug(title, id) {
    const cleanTitle = (title || 'job')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return `${cleanTitle || 'job'}-${id}`;
}

function formatLastMod(dateStr) {
    const d = dateStr ? new Date(dateStr) : new Date();
    if (Number.isNaN(d.getTime())) {
        return new Date().toISOString().split('T')[0];
    }
    return d.toISOString().split('T')[0];
}

export default async function handler(req, res) {
    try {
        const SUPABASE_URL = 'https://fnktheeuobmbnrwuvbbk.supabase.co';
        const SUPABASE_ANON_KEY = 'sb_publishable_-1QJIB7cq4tsg80a13Cgbw_q1MAOqy8';

        // Sirf Open status wale jobs fetch karein
        const queryUrl = `${SUPABASE_URL}/rest/v1/jobs?select=id,title,created_at,status&status=eq.Open&order=created_at.desc`;
        const response = await fetch(queryUrl, {
            headers: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
            }
        });

        if (!response.ok) {
            throw new Error(`Failed to fetch jobs from Supabase (${response.status})`);
        }

        const jobs = await response.json();
        const baseUrl = 'https://jobrit-portal.vercel.app';
        const today = new Date().toISOString().split('T')[0];

        const staticPages = [
            { path: '/', changefreq: 'daily', priority: '1.0', lastmod: today },
            { path: '/about', changefreq: 'monthly', priority: '0.6', lastmod: today },
            { path: '/contact', changefreq: 'monthly', priority: '0.5', lastmod: today },
            { path: '/privacy-policy', changefreq: 'monthly', priority: '0.4', lastmod: today },
            { path: '/terms', changefreq: 'monthly', priority: '0.4', lastmod: today }
        ];

        let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
        xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

        // Static & trust pages
        for (const page of staticPages) {
            xml += `  <url>\n`;
            xml += `    <loc>${escapeXml(`${baseUrl}${page.path}`)}</loc>\n`;
            xml += `    <lastmod>${escapeXml(page.lastmod)}</lastmod>\n`;
            xml += `    <changefreq>${page.changefreq}</changefreq>\n`;
            xml += `    <priority>${page.priority}</priority>\n`;
            xml += `  </url>\n`;
        }

        // Sirf Open jobs ke /job/<slug> URLs add karein
        if (Array.isArray(jobs) && jobs.length > 0) {
            for (const job of jobs) {
                if (String(job.status || 'Open').toLowerCase() !== 'open') continue;

                const slug = createJobSlug(job.title, job.id);
                const loc = `${baseUrl}/job/${slug}`;
                const lastMod = formatLastMod(job.created_at);

                xml += `  <url>\n`;
                xml += `    <loc>${escapeXml(loc)}</loc>\n`;
                xml += `    <lastmod>${escapeXml(lastMod)}</lastmod>\n`;
                xml += `    <changefreq>weekly</changefreq>\n`;
                xml += `    <priority>0.8</priority>\n`;
                xml += `  </url>\n`;
            }
        }

        xml += `</urlset>`;

        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        return res.status(200).send(xml);
    } catch (err) {
        console.error('Sitemap generation error:', err);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.status(500).send('Error generating sitemap');
    }
}
