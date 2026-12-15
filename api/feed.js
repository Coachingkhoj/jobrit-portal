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
        'Missing Supabase environment variables in Vercel. Set SUPABASE_URL and SUPABASE_ANON_KEY and redeploy.',
    });
  }

  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/jobs?select=id,title,company,location,employment_type,description,created_at,country,state,city,zip,category,work_mode,status,salary_min,salary_max,currency,show_salary,pay_rate,pay_type&status=ilike.open&order=created_at.desc`,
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

    const extractSalaryMeta = (job) => {
      let currency = job.currency || 'USD';
      let payRate = job.pay_rate || job.pay_type || 'Yearly';
      let salaryMin = job.salary_min || '';
      let salaryMax = job.salary_max || '';
      let employmentType = job.employment_type || 'Full-time';

      if (job.description && job.description.includes('<!--SALARY_META:')) {
        try {
          const match = job.description.match(/<!--SALARY_META:(.*?)-->/);
          if (match && match[1]) {
            const parsed = JSON.parse(match[1]);
            if (parsed.currency) currency = parsed.currency;
            if (parsed.pay_rate) payRate = parsed.pay_rate;
            if (parsed.salary_min) salaryMin = parsed.salary_min;
            if (parsed.salary_max) salaryMax = parsed.salary_max;
            if (parsed.employment_type) employmentType = parsed.employment_type;
          }
        } catch (e) {}
      }

      return { currency, payRate, salaryMin, salaryMax, employmentType };
    };

    const buildSlug = (title, id) => {
      const cleanTitle = (title || 'job')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      return `${cleanTitle || 'job'}-${id}`;
    };

    const formatSalary = (job, meta) => {
      if (job.show_salary === false) return '';
      const curr = meta.currency || 'USD';
      if (meta.salaryMin && meta.salaryMax) {
        return `${curr} ${meta.salaryMin} - ${meta.salaryMax} / ${meta.payRate}`;
      }
      if (meta.salaryMin) {
        return `${curr} ${meta.salaryMin} / ${meta.payRate}`;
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
        const meta = extractSalaryMeta(job);
        const cleanDesc = String(job.description || '').replace(/<!--SALARY_META:(.*?)-->/g, '');
        const slug = buildSlug(job.title, job.id);
        const jobUrl = `https://jobrit-portal.vercel.app/job/${slug}`;
        const region = formatLocation(job);
        const salary = formatSalary(job, meta);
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
    <description><![CDATA[${cleanDesc}]]></description>
    <company><![CDATA[${job.company || 'Confidential'}]]></company>
    <pubdate>${pubDate}</pubdate>
    <updated>${pubDate}</updated>
    <jobtype><![CDATA[${meta.employmentType}]]></jobtype>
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
