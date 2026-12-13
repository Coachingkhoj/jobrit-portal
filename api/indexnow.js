export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const key = "0c05c09c554f41f4b629cd084fae2cbb";
  const host = "jobrit-portal.vercel.app";
  const keyLocation = `https://${host}/${key}.txt`;

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const urlList = Array.isArray(body?.urls)
      ? body.urls.map((u) => String(u).trim()).filter(Boolean)
      : [];

    if (!urlList.length) {
      return res.status(400).json({ error: "urls array is required" });
    }

    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        host,
        key,
        keyLocation,
        urlList,
      }),
    });

    const text = await response.text();
    return res.status(response.status).json({
      ok: response.ok,
      status: response.status,
      submittedCount: urlList.length,
      message: text || "Submitted to IndexNow",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "IndexNow request failed" });
  }
}
