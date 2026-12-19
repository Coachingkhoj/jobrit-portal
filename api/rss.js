export default async function handler(req, res) {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

  try {
    // status=in.(active,open) se dono cases cover ho jayenge
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/jobs?select=id,title,company,location,employment_type,description,created_at,country,state,city,category,work_mode,status,salary_min,salary_max,currency,show_salary,pay_rate,pay_type&status=in.(active,Active,open,Open)&order=created_at.desc&limit=50`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error(`Supabase fetch failed: ${response.status} ${response.statusText}`);
    }

    const jobs = await response.json();

    const buildSlug = (title, id) => {
      const cleanTitle = (title || 'job')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      return `${cleanTitle}-${id}`;
    };

    const formatLocation = (job) => {
      if (job.location && job.location.trim() !== '') return job.location.trim();
      const parts = [job.city, job.state, job.country].filter(Boolean);
      return parts.length > 0 ? parts.join(', ') : (job.work_mode || 'Remote');
    };

    const formatSalary = (job) => {
      if (job.show_salary === false) return '';
      const curr = job.currency || 'USD';
      if (job.salary_min && job.salary_max) return `${curr} ${job.salary_min} - ${job.salary_max}`;
      if (job.salary_min) return `${curr} ${job.salary_min}`;
      if (job.pay_rate) return `${curr} ${job.pay_rate}${job.pay_type ? ` / ${job.pay_type}` : ''}`;
      return '';
    };

    const stripHtml = (html) =>
      String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

    const rssItems = jobs
      .map((job) => {
        const slug = buildSlug(job.title, job.id);
        const jobUrl = `https://jobrit-portal.vercel.app/job/${slug}`;
        const location = formatLocation(job);
        const salary = formatSalary(job);
        const pubDate = job.created_at ? new Date(job.created_at).toUTCString() : new Date().toUTCString();
        const shortDesc = stripHtml(job.description).slice(0, 280);
        const summary = [
          job.company ? `Company: ${job.company}` : '',
          location ? `Location: ${location}` : '',
          salary ? `Salary: ${salary}` : '',
          shortDesc ? `${shortDesc}...` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        return `
    <item>
      <title><![CDATA[${job.title || 'New Job Opening'}]]></title>
      <link>${jobUrl}</link>
      <guid isPermaLink="true">${jobUrl}</guid>
      <pubDate>${pubDate}</pubDate>
      <description><![CDATA[${summary}]]></description>
    </item>`;
      })
      .join('');

    const rssFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Jobrit Pro - Latest Jobs</title>
    <link>https://jobrit-portal.vercel.app/</link>
    <description>Latest open job opportunities on Jobrit Pro</description>
    <language>en-us</language>${rssItems}
  </channel>
</rss>`;

    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate');
    return res.status(200).send(rssFeed);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
