const SUPABASE_URL = process.env.SUPABASE_URL || 'https://fnktheeuobmbnrwuvbbk.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_-1QJIB7cq4tsg80a13Cgbw_q1MAOqy8';
const SITE_ORIGIN = 'https://www.jobritpro.com';
const BRAND_LOGO_URL = `${SITE_ORIGIN}/favicon.svg`;

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function sanitizeDescriptionHtml(html = '') {
  return String(html || '')
    .replace(/<!--SALARY_META:(.*?)-->/g, '')
    .replace(/<(script|style|iframe|object|embed|link|meta)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|link|meta)[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*["']?\s*javascript:[^"'>\s]*/gi, '$1="#');
}

function createJobSlug(title, id) {
  const cleanTitle = String(title || 'job')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${cleanTitle || 'job'}-${id}`;
}

function extractJobIdFromSlug(slug = '') {
  if (!slug) return '';
  const uuidMatch = String(slug).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (uuidMatch) return uuidMatch[0];
  const jobIdMatch = String(slug).match(/job_[a-zA-Z0-9_-]+$/);
  if (jobIdMatch) return jobIdMatch[0];
  const parts = String(slug).split('-');
  return parts[parts.length - 1] || '';
}

function parseSalaryMeta(job = {}) {
  let currency = job.currency || 'USD';
  let pay_rate = job.pay_rate || 'Yearly';
  let salary_min = job.salary_min || '';
  let salary_max = job.salary_max || '';
  let employment_type = job.employment_type || 'Full-time';

  if (job.description && job.description.includes('<!--SALARY_META:')) {
    try {
      const match = String(job.description).match(/<!--SALARY_META:(.*?)-->/);
      if (match && match[1]) {
        const parsed = JSON.parse(match[1]);
        if (parsed.currency) currency = parsed.currency;
        if (parsed.pay_rate) pay_rate = parsed.pay_rate;
        if (parsed.salary_min) salary_min = parsed.salary_min;
        if (parsed.salary_max) salary_max = parsed.salary_max;
        if (parsed.employment_type) employment_type = parsed.employment_type;
      }
    } catch (e) {}
  }

  return { currency, pay_rate, salary_min, salary_max, employment_type };
}

function formatCurrencySymbol(currency = 'USD') {
  const cur = String(currency || 'USD').toUpperCase();
  if (cur === 'EUR') return '€';
  if (cur === 'GBP') return '£';
  if (cur === 'INR') return '₹';
  if (cur === 'CAD') return 'CA$';
  if (cur === 'AUD') return 'AU$';
  if (cur === 'SGD') return 'S$';
  if (cur === 'AED') return 'AED ';
  return '$';
}

function formatShortRateSuffix(payRate = '') {
  const r = String(payRate || '').toLowerCase();
  if (r.includes('hour')) return '/hr';
  if (r.includes('week')) return '/wk';
  if (r.includes('month')) return '/mo';
  if (r.includes('year') || r.includes('annum')) return '/yr';
  return r ? `/${payRate}` : '';
}

function formatCompactPayForTitle(meta = {}) {
  const minRaw = String(meta.salary_min || '').replace(/[^0-9.]/g, '').trim();
  const maxRaw = String(meta.salary_max || '').replace(/[^0-9.]/g, '').trim();
  const minNum = Number(minRaw);
  const maxNum = Number(maxRaw);
  const sym = formatCurrencySymbol(meta.currency);
  const suffix = formatShortRateSuffix(meta.pay_rate);

  const fmtNum = (n) => {
    if (!Number.isFinite(n) || n <= 0) return '';
    if (suffix === '/yr' && n >= 1000) {
      const k = n / 1000;
      return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
    }
    return String(Math.round(n));
  };

  const hasMin = Number.isFinite(minNum) && minNum > 0;
  const hasMax = Number.isFinite(maxNum) && maxNum > 0;

  if (hasMin && hasMax && minNum !== maxNum) {
    return `${sym}${fmtNum(minNum)}–${sym}${fmtNum(maxNum)}${suffix}`;
  }
  if (hasMin) {
    return `${sym}${fmtNum(minNum)}${suffix}`;
  }
  if (hasMax) {
    return `${sym}${fmtNum(maxNum)}${suffix}`;
  }
  return '';
}

function formatCityStateNoCountry(job = {}) {
  const city = String(job.city || '').trim();
  const state = String(job.state || '').trim();
  if (city && state) return `${city}, ${state}`;
  if (city) return city;
  if (state) return state;

  const countryRaw = String(job.country || '').trim();
  if (!countryRaw || countryRaw.toLowerCase() === 'worldwide remote') return 'Remote';
  if (countryRaw.toLowerCase() === 'united states' || countryRaw.toLowerCase() === 'usa') return 'United States';
  return countryRaw;
}

function formatCityStateZipNoCountry(job = {}) {
  const cityState = formatCityStateNoCountry(job);
  const zip = String(job.zip || '').trim();
  return zip ? `${cityState} ${zip}`.trim() : cityState;
}

function normalizeCountryCode(countryRaw = '') {
  const val = String(countryRaw || '').trim();
  if (!val || val.toLowerCase() === 'worldwide remote') return '';
  const lower = val.toLowerCase();
  if (lower === 'united states' || lower === 'usa' || lower === 'us') return 'US';
  if (lower === 'united kingdom' || lower === 'uk') return 'GB';
  if (lower === 'canada') return 'CA';
  if (lower === 'india') return 'IN';
  if (lower === 'germany') return 'DE';
  if (lower === 'australia') return 'AU';
  return val;
}

function buildLockedTitle(job, meta) {
  const title = String(job.title || 'Open Position').trim();
  const loc = formatCityStateNoCountry(job);
  const payPart = formatCompactPayForTitle(meta) || String(meta.employment_type || 'Full-time').trim();

  const full = `${title} – ${loc} | ${payPart} | Jobrit Pro`;
  if (full.length <= 68) return full;

  const withoutBrand = `${title} – ${loc} | ${payPart}`;
  if (withoutBrand.length <= 68) return withoutBrand;

  const compact = `${title} – ${loc} | Jobrit Pro`;
  return compact.length <= 72 ? compact : `${title} | Jobrit Pro`;
}

function buildLockedMetaDescription(job, meta, plainDesc) {
  const locZip = formatCityStateZipNoCountry(job);
  const empType = String(meta.employment_type || 'Full-time').trim();
  const payStr = formatCompactPayForTitle(meta);

  const summary = String(plainDesc || '')
    .replace(/\s+/g, ' ')
    .trim();
  const shortSummary = summary
    ? (summary.length > 68 ? summary.slice(0, 65).trim() + '...' : summary)
    : `${job.title} role at ${job.company}.`;

  const prefix = payStr
    ? `Pay: ${payStr} (${empType}) | Location: ${locZip}. `
    : `Location: ${locZip} (${empType}). `;

  let desc = `${prefix}${shortSummary} Apply free on Jobrit Pro.`;
  if (desc.length > 160) {
    const budget = Math.max(25, 160 - prefix.length - ' Apply free on Jobrit Pro.'.length - 3);
    const trimmed = shortSummary.slice(0, budget).trim() + '...';
    desc = `${prefix}${trimmed} Apply free on Jobrit Pro.`;
  }
  return desc;
}

function mapSchemaEmploymentType(rawType = '') {
  const val = String(rawType || '').toLowerCase();
  if (val.includes('contract')) return 'CONTRACTOR';
  if (val.includes('part')) return 'PART_TIME';
  if (val.includes('intern')) return 'INTERN';
  if (val.includes('temp')) return 'TEMPORARY';
  return 'FULL_TIME';
}

function mapSchemaUnitText(payRate = '', minNum = null, maxNum = null) {
  const rate = String(payRate || '').toLowerCase();
  if (rate.includes('hour')) return 'HOUR';
  if (rate.includes('week')) return 'WEEK';
  if (rate.includes('month')) return 'MONTH';
  if (rate.includes('year') || rate.includes('annum')) return 'YEAR';

  const refVal = Math.max(Number(minNum) || 0, Number(maxNum) || 0);
  if (refVal > 0 && refVal <= 500) return 'HOUR';
  if (refVal > 500 && refVal <= 15000) return 'MONTH';
  return 'YEAR';
}

function computeValidThrough30Days(createdAtStr) {
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const baseMs = createdAtStr && !Number.isNaN(new Date(createdAtStr).getTime())
    ? new Date(createdAtStr).getTime()
    : nowMs;
  let targetMs = baseMs + thirtyDaysMs;
  if (targetMs <= nowMs) {
    targetMs = nowMs + thirtyDaysMs;
  }
  return new Date(targetMs).toISOString();
}

function buildServerJobPostingSchema(job) {
  if (!job || typeof job !== 'object') return null;
  if (String(job.status || 'Open').toLowerCase() !== 'open') return null;

  const title = String(job.title || '').trim();
  const company = String(job.company || '').trim();
  if (!title || !company) return null;

  const cleanDescriptionText = sanitizeDescriptionHtml(job.description || '')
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

  if (!cleanDescriptionText) return null;

  const address = { '@type': 'PostalAddress' };
  const cityVal = String(job.city || '').trim();
  const stateVal = String(job.state || '').trim();
  const zipVal = String(job.zip || '').trim();
  const countryRaw = String(job.country || '').trim();
  const isWorldwideRemote = countryRaw.toLowerCase() === 'worldwide remote';
  const countryCode = !isWorldwideRemote ? normalizeCountryCode(countryRaw) : '';

  if (cityVal) address.addressLocality = cityVal;
  if (stateVal) address.addressRegion = stateVal;
  if (zipVal) address.postalCode = zipVal;
  if (countryCode) address.addressCountry = countryCode;

  const hasAddressFields = Boolean(
    address.addressLocality || address.addressRegion || address.postalCode || address.addressCountry
  );
  const workModeLower = String(job.work_mode || '').toLowerCase();
  const isRemote = workModeLower.includes('remote') || isWorldwideRemote;

  if (!hasAddressFields && !isRemote) {
    return null;
  }

  const datePostedIso = job.created_at && !Number.isNaN(new Date(job.created_at).getTime())
    ? new Date(job.created_at).toISOString()
    : new Date().toISOString();

  const meta = parseSalaryMeta(job);
  const slug = createJobSlug(title, job.id);

  const schemaObj = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    'title': title,
    'description': cleanDescriptionText,
    'datePosted': datePostedIso,
    'validThrough': computeValidThrough30Days(job.created_at),
    'employmentType': mapSchemaEmploymentType(meta.employment_type),
    'url': `${SITE_ORIGIN}/job/${slug}`,
    'hiringOrganization': {
      '@type': 'Organization',
      'name': company,
      'sameAs': SITE_ORIGIN,
      'logo': BRAND_LOGO_URL
    },
    'identifier': {
      '@type': 'PropertyValue',
      'name': company,
      'value': String(job.id)
    }
  };

  if (hasAddressFields) {
    schemaObj.jobLocation = {
      '@type': 'Place',
      'address': address
    };
  } else if (isRemote) {
    schemaObj.jobLocation = {
      '@type': 'Place',
      'address': {
        '@type': 'PostalAddress',
        'addressCountry': 'US'
      }
    };
  }

  if (isRemote) {
    schemaObj.jobLocationType = 'TELECOMMUTE';
    if (address.addressCountry) {
      schemaObj.applicantLocationRequirements = {
        '@type': 'Country',
        'name': address.addressCountry
      };
    }
  }

  const minNum = Number(String(meta.salary_min || '').replace(/[^0-9.]/g, ''));
  const maxNum = Number(String(meta.salary_max || '').replace(/[^0-9.]/g, ''));
  const hasMin = Number.isFinite(minNum) && minNum > 0;
  const hasMax = Number.isFinite(maxNum) && maxNum > 0;

  if (hasMin || hasMax) {
    const valueSpec = {
      '@type': 'QuantitativeValue',
      'unitText': mapSchemaUnitText(meta.pay_rate, hasMin ? minNum : null, hasMax ? maxNum : null)
    };
    if (hasMin) valueSpec.minValue = minNum;
    if (hasMax) valueSpec.maxValue = maxNum;
    if (!hasMax && hasMin) valueSpec.value = minNum;

    schemaObj.baseSalary = {
      '@type': 'MonetaryAmount',
      'currency': meta.currency || 'USD',
      'value': valueSpec
    };
  }

  return schemaObj;
}

async function fetchJobById(jobId) {
  if (!jobId) return null;
  const endpoint = `${SUPABASE_URL}/rest/v1/jobs?id=eq.${encodeURIComponent(jobId)}&select=*&limit=1`;
  const resp = await fetch(endpoint, {
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Accept': 'application/json'
    }
  });
  if (!resp.ok) return null;
  const rows = await resp.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export default async function handler(req, res) {
  const rawSlug = Array.isArray(req.query?.slug) ? req.query.slug.join('/') : String(req.query?.slug || '');
  const cleanSlug = decodeURIComponent(rawSlug).replace(/^\/+|\/+$/g, '');
  const jobId = extractJobIdFromSlug(cleanSlug);

  let job = null;
  try {
    job = await fetchJobById(jobId);
  } catch (e) {
    job = null;
  }

  const canonicalSlug = job ? createJobSlug(job.title, job.id) : cleanSlug;
  const canonicalUrl = `${SITE_ORIGIN}/job/${encodeURI(canonicalSlug)}`;

  let statusCode = 200;
  let robotsMeta = 'index, follow';
  let pageTitle = 'Jobrit Pro | Universal Cloud ATS & Job Board Platform';
  let metaDescription = 'Publish local, national, and global jobs across top industries, manage candidate pipelines in real time, and apply in one click on Jobrit Pro.';
  let schemaJson = '';
  let initialJobsJson = '[]';
  let ssrBodyHtml = `
    <main style="max-width:720px;margin:48px auto;padding:24px;font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#0f172a;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
      <p style="font-size:12px;font-weight:700;color:#1d4ed8;text-transform:uppercase;">Jobrit Pro</p>
      <h1 style="font-size:24px;font-weight:800;margin:8px 0;">Position Not Found</h1>
      <p style="font-size:14px;color:#475569;margin:0 0 16px;">This job posting may have expired or been removed.</p>
      <a href="${SITE_ORIGIN}/?role=seeker" style="display:inline-block;padding:10px 16px;background:#1d4ed8;color:#ffffff;border-radius:8px;text-decoration:none;font-weight:700;font-size:13px;">Browse Open Jobs</a>
    </main>
  `;

  if (job) {
    const isOpen = String(job.status || 'Open').toLowerCase() === 'open';
    const locText = formatCityStateNoCountry(job);
    const category = job.category || 'General';
    const meta = parseSalaryMeta(job);
    const safeDescHtml = sanitizeDescriptionHtml(job.description || '');
    const rawDesc = safeDescHtml
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    pageTitle = buildLockedTitle(job, meta);
    metaDescription = buildLockedMetaDescription(job, meta, rawDesc);

    if (isOpen) {
      const schemaObj = buildServerJobPostingSchema(job);
      if (schemaObj) {
        schemaJson = escapeJsonForScript(schemaObj);
      }
      initialJobsJson = escapeJsonForScript([job]);

      ssrBodyHtml = `
        <main style="max-width:860px;margin:32px auto;padding:24px;font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#0f172a;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
          <div style="font-size:12px;font-weight:700;color:#1d4ed8;margin-bottom:8px;">Jobrit Pro • ${escapeHtml(category)}</div>
          <h1 style="font-size:28px;font-weight:800;margin:0 0 8px;">${escapeHtml(job.title)}</h1>
          <p style="font-size:14px;font-weight:600;color:#475569;margin:0 0 20px;">${escapeHtml(job.company)} • ${escapeHtml(locText)} • ${escapeHtml(job.work_mode || 'Remote')}</p>
          <div style="font-size:14px;line-height:1.7;color:#334155;">${safeDescHtml}</div>
        </main>
      `;
    } else {
      robotsMeta = 'noindex, follow';
      ssrBodyHtml = `
        <main style="max-width:860px;margin:32px auto;padding:24px;font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#0f172a;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
          <div style="font-size:12px;font-weight:700;color:#b45309;margin-bottom:8px;">Jobrit Pro • ${escapeHtml(job.status || 'Closed')}</div>
          <h1 style="font-size:28px;font-weight:800;margin:0 0 8px;">${escapeHtml(job.title)}</h1>
          <p style="font-size:14px;font-weight:600;color:#475569;margin:0 0 16px;">${escapeHtml(job.company)} • ${escapeHtml(locText)}</p>
          <p style="font-size:14px;color:#475569;margin:0 0 20px;">This position is currently not accepting applications.</p>
          <a href="${SITE_ORIGIN}/?role=seeker" style="display:inline-block;padding:10px 16px;background:#1d4ed8;color:#ffffff;border-radius:8px;text-decoration:none;font-weight:700;font-size:13px;">Browse Open Jobs</a>
        </main>
      `;
    }
  } else {
    statusCode = 404;
    robotsMeta = 'noindex, nofollow';
    pageTitle = 'Position Not Found | Jobrit Pro';
    metaDescription = 'This job posting is no longer available on Jobrit Pro.';
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="${robotsMeta}">
  <title>${escapeHtml(pageTitle)}</title>
  <meta id="meta-title" name="title" content="${escapeHtml(pageTitle)}">
  <meta id="meta-description" name="description" content="${escapeHtml(metaDescription)}">
  <meta id="og-title" property="og:title" content="${escapeHtml(pageTitle)}">
  <meta id="og-description" property="og:description" content="${escapeHtml(metaDescription)}">
  <meta id="og-url" property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta id="og-type" property="og:type" content="website">
  <link id="canonical-url-link" rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <script id="job-posting-schema" type="application/ld+json">${schemaJson}</script>
  <script id="initial-jobs-data" type="application/json">${initialJobsJson}</script>
</head>
<body style="margin:0;background:#f8fafc;">
  ${ssrBodyHtml}
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  return res.status(statusCode).send(html);
}
