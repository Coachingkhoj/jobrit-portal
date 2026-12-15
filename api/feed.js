export default async function handler(req, res) {
  const SUPABASE_URL = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).replace(/\/+$/, '');

  const SUPABASE_ANON_KEY =
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    '';

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return res.status(500).json({
      error:
        'Missing Supabase environment variables in Vercel. Set SUPABASE_URL and SUPABASE_ANON_KEY (or VITE_ / NEXT_PUBLIC_ equivalents) and redeploy.',
    });
  }

  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/jobs?select=id,title,company,location,employment_type,description,created_at,country,state,city,zip,category,work_mode,status,salary_min,salary_max,currency,show_salary,pay_rate,pay_type&status=ilike.active&order=created_at.desc`,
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

    const formatSalary = (job) => {
      if (job.show_salary === false) return '';
      const curr = job.currency || 'USD';
      if (job.salary_min && job.salary_max) {
        return `${curr} ${job.salary_min} - ${job.salary_max}`;
      }
      if (job.salary_min) {
        return `${curr} ${job.salary_min}`;
      }
      if (job.pay_rate) {
        return `${curr} ${job.pay_rate}${job.pay_type ? ` / ${job.pay_type}` : ''}`;
      }
      return '';
    };

    const formatLocation = (job) => {
      if (job.location && job.location.trim() !== '') return job.location.trim();
      const parts = [job.city, job.state, job.country].filter(Boolean);
      return parts.length > 0 ? parts.join(', ') : (job.work_mode || 'Remote');
    };

    const formatDate = (dateStr) => {
      const d = dateStr ? new Date(dateStr) : new Date();
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}.${month}.${year}`;
    };

    const escapeAttr = (str) =>
      String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const xmlItems = jobs
      .map((job) => {
        const slug = buildSlug(job.title, job.id);
        const jobUrl = `https://jobrit-portal.vercel.app/job/${slug}`;
        const region = formatLocation(job);
        const salary = formatSalary(job);
        const pubDate = formatDate(job.created_at);

        return `
  <job id="${escapeAttr(job.id)}">
    <link><![CDATA[${jobUrl}]]></link>
    <name><![CDATA[${job.title || ''}]]></name>
    <region><![CDATA[${region}]]></region>
    <country><![CDATA[${job.country || ''}]]></country>
    <city><![CDATA[${job.city || ''}]]></city>
    <zip><![CDATA[${job.zip || ''}]]></zip>
    <salary><![CDATA[${salary}]]></salary>
    <description><![CDATA[${job.description || ''}]]></description>
    <company><![CDATA[${job.company || 'Confidential'}]]></company>
    <pubdate>${pubDate}</pubdate>
    <updated>${pubDate}</updated>
    <jobtype><![CDATA[${job.employment_type || 'Full-time'}]]></jobtype>
    <category><![CDATA[${job.category || ''}]]></category>
    <workmode><![CDATA[${job.work_mode || ''}]]></workmode>
  </job>`;
      })
      .join('');

    const xmlFeed = `<?xml version="1.0" encoding="UTF-8"?>
<jobs>${xmlItems}
</jobs>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate');
    return res.status(200).send(xmlFeed);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
