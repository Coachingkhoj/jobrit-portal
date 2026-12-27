const DEFAULT_SUPABASE_URL = 'https://fnktheeuobmbnrwuvbbk.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_-1QJIB7cq4tsg80a13Cgbw_q1MAOqy8';

function buildSlug(title, id) {
  const cleanTitle = String(title || 'job')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${cleanTitle || 'job'}-${id}`;
}

function parseSalaryMeta(job = {}) {
  let currency = job.currency || 'USD';
  let payRate = job.pay_rate || '';
  let salaryMin = job.salary_min || '';
  let salaryMax = job.salary_max || '';
  let employmentType = job.employment_type || 'Full-time';

  if (job.description && String(job.description).includes('<!--SALARY_META:')) {
    try {
      const match = String(job.description).match(/<!--SALARY_META:(.*?)-->/);
      if (match && match[1]) {
        const parsed = JSON.parse(match[1]);
        if (parsed.currency) currency = parsed.currency;
        if (parsed.pay_rate && !payRate) payRate = parsed.pay_rate;
        if (parsed.salary_min && !salaryMin) salaryMin = parsed.salary_min;
        if (parsed.salary_max && !salaryMax) salaryMax = parsed.salary_max;
        if (parsed.employment_type) employmentType = parsed.employment_type;
      }
    } catch (e) {}
  }

  return { currency, payRate, salaryMin, salaryMax, employmentType };
}

function cleanDescription(description = '') {
  return String(description || '').replace(/<!--SALARY_META:(.*?)-->/g, '').trim();
}

export default async function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  const siteOrigin = (process.env.SITE_ORIGIN || 'https://www.jobritpro.com').replace(/\/+$/, '');

  try {
    const response = await fetch(
      `${supabaseUrl}/rest/v1/jobs?select=id,title,company,location,employment_type,description,created_at,country,state,city,zip,category,work_mode,status,salary_min,salary_max,currency,show_salary,pay_rate,pay_type&status=in.(Open,open,active,Active)&order=created_at.desc`,
      {
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error(`Supabase fetch failed: ${response.status} ${response.statusText}`);
    }

    const jobs = await response.json();

    const formatSalary = (job, meta) => {
      if (job.show_salary === false) return '';
      const curr = meta.currency || 'USD';
      if (meta.salaryMin && meta.salaryMax) {
        return `${curr} ${meta.salaryMin} - ${curr} ${meta.salaryMax}`;
      }
      if (meta.salaryMin) {
        return `${curr} ${meta.salaryMin}`;
      }
      if (meta.payRate) {
        return `${curr} ${meta.payRate}${job.pay_type ? ` / ${job.pay_type}` : ''}`;
      }
      return '';
    };

    const formatLocation = (job) => {
      if (job.location && String(job.location).trim() !== '') return String(job.location).trim();
      const parts = [job.city, job.state, job.country].map((v) => String(v || '').trim()).filter(Boolean);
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

    const xmlItems = (Array.isArray(jobs) ? jobs : [])
      .map((job) => {
        const meta = parseSalaryMeta(job);
        const slug = buildSlug(job.title, job.id);
        const jobUrl = `${siteOrigin}/job/${encodeURI(slug)}`;
        const region = formatLocation(job);
        const salary = formatSalary(job, meta);
        const pubDate = formatDate(job.created_at);
        const desc = cleanDescription(job.description);

        return `
  <job id="${escapeAttr(job.id)}">
    <link><![CDATA[${jobUrl}]]></link>
    <name><![CDATA[${job.title || ''}]]></name>
    <region><![CDATA[${region}]]></region>
    <country><![CDATA[${job.country || ''}]]></country>
    <city><![CDATA[${job.city || ''}]]></city>
    <zip><![CDATA[${job.zip || ''}]]></zip>
    <salary><![CDATA[${salary}]]></salary>
    <description><![CDATA[${desc}]]></description>
    <company><![CDATA[${job.company || 'Confidential'}]]></company>
    <pubdate>${pubDate}</pubdate>
    <updated>${pubDate}</updated>
    <jobtype><![CDATA[${meta.employmentType || 'Full-time'}]]></jobtype>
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
