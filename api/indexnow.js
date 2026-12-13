export default async function handler(req, res) {
  const key = "0c05c09c554f41f4b629cd084fae2cbb";
  const host = "jobrit-portal.vercel.app";
  const keyLocation = `https://${host}/${key}.txt`;

  try {
    let urlList = [];

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      urlList = Array.isArray(body?.urls)
        ? body.urls.map((u) => String(u).trim()).filter(Boolean)
        : [];
    } else if (req.method === "GET") {
      const rawUrls = req.query?.urls || "";
      urlList = String(rawUrls)
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean);
    } else {
      return res.status(405).json({ error: "Method not allowed" });
    }

    if (!urlList.length) {
      return res.status(400).json({
        error: "urls required. Pass ?urls=https://... in GET or { urls: [...] } in POST"
      });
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
