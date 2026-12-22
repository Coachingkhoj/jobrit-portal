export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { urls } = req.body || {};
    const host = "jobrit-portal.vercel.app";
    const key = "0c05c09c554f41f4b629cd084fae2cbb";
    const keyLocation = `https://${host}/${key}.txt`;

    const urlList = Array.isArray(urls)
      ? [...new Set(
          urls
            .map((u) => String(u || "").trim())
            .filter((u) => {
              try {
                const parsed = new URL(u);
                return parsed.protocol === "https:" && parsed.hostname === host;
              } catch {
                return false;
              }
            })
        )].slice(0, 500)
      : [];

    if (!urlList.length) {
      return res.status(400).json({ error: "No valid URLs provided" });
    }

    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key,
        keyLocation,
        urlList,
      }),
    });

    const text = await response.text();
    const status = response.status >= 200 && response.status < 300 ? response.status : 502;

    return res.status(status).json({
      submitted: urlList.length,
      indexnowStatus: response.status,
      keyLocation,
      response: text,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "IndexNow failed" });
  }
}
