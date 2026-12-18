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

    const cleanNumericPay = (val) => {
      if (val === null || val === undefined) return '';
      const raw = String(val).trim();
      if (!raw) return '';
      const cleaned = raw.replace(/[^0-9.,-]/g, '').trim();
      return cleaned;
    };

    const normalizePayRate = (rate) => {
      const r = String(rate || 'Yearly').trim().toLowerCase();
      if (r.includes('hour')) return 'Hourly';
      if (r.includes('week')) return 'Weekly';
      if (r.includes('month')) return 'Monthly';
      return 'Yearly';
    };

    const extractSalaryMeta = (job) => {
      let currency = job.currency || 'USD';
      let payRate = job.pay_rate || job.pay_type || 'Yearly';
      let salaryMin = job.salary_min ?? '';
      let salaryMax = job.salary_max ?? '';
      let employmentType = job.employment_type || 'Full-time';

      if (job.description && job.description.includes('<!--SALARY_META:')) {
        try {
          const match = job.description.match(/<!--SALARY_META:(.*?)-->/);
          if (match && match[1]) {
            const parsed = JSON.parse(match[1]);
            if (parsed.currency) currency = parsed.currency;
            if (parsed.pay_rate) payRate = parsed.pay_rate;
            if (parsed.salary_min !== undefined && parsed.salary_min !== null && parsed.salary_min !== '') {
              salaryMin = parsed.salary_min;
            }
            if (parsed.salary_max !== undefined && parsed.salary_max !== null && parsed.salary_max !== '') {
              salaryMax = parsed.salary_max;
            }
            if (parsed.employment_type) employmentType = parsed.employment_type;
          }
        } catch (e) {}
      }

      return {
        currency: String(currency || 'USD').trim().toUpperCase(),
        payRate: normalizePayRate(payRate),
        salaryMin: cleanNumericPay(salaryMin),
        salaryMax: cleanNumericPay(salaryMax),
        employmentType: String(employmentType || 'Full-time').trim(),
      };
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
      const minNum = Number(String(meta.salaryMin || '').replace(/,/g, ''));
      const maxNum = Number(String(meta.salaryMax || '').replace(/,/g, ''));
      const hasMin = Number.isFinite(minNum) && minNum > 0;
      const hasMax = Number.isFinite(maxNum) && maxNum > 0;

      if (hasMin && hasMax && minNum !== maxNum) {
        const low = Math.min(minNum, maxNum);
        const high = Math.max(minNum, maxNum);
        return `${curr} ${low} - ${high} / ${meta.payRate}`;
      }
      if (hasMin || hasMax) {
        const single = hasMin ? minNum : maxNum;
        return `${curr} ${single} / ${meta.payRate}`;
      }
      return '';
    };

    const cleanDescription = (rawDesc) => {
      const withoutMeta = String(rawDesc || '').replace(/<!--SALARY_META:[\s\S]*?-->/g, '');
      return withoutMeta
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<\/(p|div|li|h[1-6]|tr|br)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n+/g, '\n\n')
        .trim();
    };

    const formatLocation = (job) => {
      if (job.location && String(job.location).trim() !== '') return String(job.location).trim();
      const parts = [job.city, job.state, job.country]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      return parts.length > 0 ? parts.join(', ') : (job.work_mode || 'Remote');
    };

    const formatDate = (dateStr) => {
      const d = dateStr ? new Date(dateStr) : new Date();
      if (Number.isNaN(d.getTime())) return '';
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

    const escapeCdata = (str) => String(str || '').replace(/]]>/g, ']]]]><![CDATA[>');

    const xmlItems = (Array.isArray(jobs) ? jobs : [])
      .map((job) => {
        const meta = extractSalaryMeta(job);
        const descText = cleanDescription(job.description);
        const slug = buildSlug(job.title, job.id);
        const jobUrl = `https://jobrit-portal.vercel.app/job/${slug}`;
        const region = formatLocation(job);
        const salary = formatSalary(job, meta);
        const pubDate = formatDate(job.created_at);

        return `
  <job id="${escapeAttr(job.id)}">
    <link><![CDATA[${escapeCdata(jobUrl)}]]></link>
    <name><![CDATA[${escapeCdata(job.title || '')}]]></name>
    <region><![CDATA[${escapeCdata(region)}]]></region>
    <country><![CDATA[${escapeCdata(job.country || '')}]]></country>
    <city><![CDATA[${escapeCdata(job.city || '')}]]></city>
    <zip><![CDATA[${escapeCdata(job.zip || '')}]]></zip>
    <salary><![CDATA[${escapeCdata(salary)}]]></salary>
    <description><![CDATA[${escapeCdata(descText)}]]></description>
    <company><![CDATA[${escapeCdata(job.company || 'Confidential')}]]></company>
    <pubdate>${pubDate}</pubdate>
    <updated>${pubDate}</updated>
    <jobtype><![CDATA[${escapeCdata(meta.employmentType)}]]></jobtype>
    <category><![CDATA[${escapeCdata(job.category || '')}]]></category>
    <workmode><![CDATA[${escapeCdata(job.work_mode || '')}]]></workmode>
  </job>`;
      })
      .join('');

    const xmlFeed = `<?xml version="1.0" encoding="UTF-8"?>
<jobs>${xmlItems}
</jobs>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    return res.status(200).send(xmlFeed);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
