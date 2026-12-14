const BATCH_SIZE = 500;
const MAX_URLS_PER_REQUEST = 10000;
const BATCH_TIMEOUT_MS = 8000;

function chunkArray(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function normalizeAndFilterUrls(rawUrls, expectedHost) {
  const seen = new Set();
  const validUrls = [];

  for (const raw of rawUrls) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;

    try {
      const parsed = new URL(trimmed);
      const isValidProtocol = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      if (!isValidProtocol || parsed.hostname !== expectedHost) {
        continue;
      }
      const normalized = parsed.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        validUrls.push(normalized);
      }
    } catch {
      // Malformed URL skip karein
    }
  }

  return validUrls;
}

async function postIndexNowBatch(payload, timeoutMs = BATCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const key = process.env.INDEXNOW_KEY || '0c05c09c554f41f4b629cd084fae2cbb';
  const host = (process.env.SITE_HOST || 'jobrit-portal.vercel.app').trim();
  const keyLocation = `https://${host}/${key}.txt`;

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

    if (!Array.isArray(body?.urls) || body.urls.length === 0) {
      return res.status(400).json({ error: 'urls array is required' });
    }

    if (body.urls.length > MAX_URLS_PER_REQUEST) {
      return res.status(413).json({
        error: `Too many URLs in one call. Maximum allowed is ${MAX_URLS_PER_REQUEST}.`
      });
    }

    const urlList = normalizeAndFilterUrls(body.urls, host);
    if (!urlList.length) {
      return res.status(400).json({
        error: `No valid URLs found matching host ${host}`
      });
    }

    const batches = chunkArray(urlList, BATCH_SIZE);
    const batchResults = [];

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];

      try {
        const response = await postIndexNowBatch({
          host,
          key,
          keyLocation,
          urlList: batch
        });

        const text = await response.text();
        batchResults.push({
          batchIndex: i,
          ok: response.ok,
          status: response.status,
          count: batch.length,
          message: text || (response.ok ? 'Submitted to IndexNow' : 'IndexNow batch error')
        });
      } catch (batchErr) {
        const isTimeout = batchErr?.name === 'AbortError';
        batchResults.push({
          batchIndex: i,
          ok: false,
          status: isTimeout ? 504 : 502,
          count: batch.length,
          message: isTimeout
            ? 'IndexNow batch request timed out'
            : batchErr?.message || 'Network error during IndexNow batch'
        });
      }
    }

    const failedBatches = batchResults.filter((b) => !b.ok);
    const submittedCount = batchResults
      .filter((b) => b.ok)
      .reduce((sum, b) => sum + b.count, 0);

    const overallStatus =
      failedBatches.length === 0
        ? 200
        : submittedCount > 0
          ? 207
          : 502;

    return res.status(overallStatus).json({
      ok: failedBatches.length === 0,
      totalUniqueUrls: urlList.length,
      submittedCount,
      batchCount: batches.length,
      failedBatchCount: failedBatches.length,
      batches: batchResults
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'IndexNow request failed' });
  }
}
