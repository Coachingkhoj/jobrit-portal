export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { urls } = req.body || {};
    const cleanUrls = Array.isArray(urls)
      ? [...new Set(urls.map((u) => String(u || "").trim()).filter(Boolean))]
      : [];

    if (!cleanUrls.length) {
      return res.status(400).json({ error: "No URLs provided" });
    }

    const host = "jobrit-portal.vercel.app";
    const key = "0c05c09c554f41f4b629cd084fae2cbb";
    const keyLocation = `https://${host}/api/indexnow-key`;

    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key,
        keyLocation,
        urlList: cleanUrls.slice(0, 500),
      }),
    });

    const text = await response.text();
    return res.status(response.status).json({
      submitted: cleanUrls.length,
      indexnowStatus: response.status,
      response: text,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "IndexNow failed" });
  }
}
