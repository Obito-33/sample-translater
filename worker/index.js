const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,OPTIONS", "access-control-allow-headers": "content-type,x-upload-token,x-pipeline-token" }
});

const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
      "access-control-allow-headers": "content-type,x-upload-token,x-pipeline-token"
    }});

    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true, service: "JESUS TRANSLATOR API", target: "English to Modern Tamil" });

    try {
      if (url.pathname === "/api/uploads" && request.method === "POST") {
        const body = await request.json();
        const filename = String(body.filename || "video").replace(/[^\w.\- ]/g, "_").slice(0, 120);
        const size = Number(body.size);
        const type = String(body.contentType || "");
        if (!Number.isFinite(size) || size <= 0) return json({ error: "Invalid file size." }, 400);
        if (size > 100 * 1024 * 1024) return json({ error: "This starter upload endpoint is limited to 100 MB. One-hour videos larger than this need multipart R2 uploads." }, 413);
        if (!type.startsWith("video/")) return json({ error: "Please upload a video file." }, 415);
        const uploadId = id();
        const uploadToken = id() + id();
        await env.DB.prepare("INSERT INTO uploads (id, token_hash, object_key, filename, content_type, size, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)")
          .bind(uploadId, await sha256(uploadToken), "incoming/" + uploadId + "/" + filename, filename, type, size, now()).run();
        return json({ uploadId, uploadToken, uploadPath: "/api/uploads/" + uploadId, maxBytes: 100 * 1024 * 1024 });
      }

      const uploadMatch = url.pathname.match(/^\/api\/uploads\/([0-9a-f-]+)$/i);
      if (uploadMatch && request.method === "PUT") {
        const row = await env.DB.prepare("SELECT * FROM uploads WHERE id = ?").bind(uploadMatch[1]).first();
        if (!row || row.status !== "pending") return json({ error: "Upload session not found or already used." }, 404);
        const supplied = request.headers.get("x-upload-token") || "";
        if (!constantTimeEqual(await sha256(supplied), row.token_hash)) return json({ error: "Invalid upload token." }, 401);
        const declared = Number(request.headers.get("content-length") || 0);
        if (declared && declared !== row.size) return json({ error: "Uploaded size does not match the declared size." }, 400);
        await env.VIDEOS.put(row.object_key, request.body, { httpMetadata: { contentType: row.content_type } });
        await env.DB.prepare("UPDATE uploads SET status = 'uploaded' WHERE id = ?").bind(row.id).run();
        return json({ uploaded: true, uploadId: row.id });
      }

      if (url.pathname === "/api/jobs" && request.method === "POST") {
        const body = await request.json();
        const upload = await env.DB.prepare("SELECT * FROM uploads WHERE id = ? AND status = 'uploaded'").bind(String(body.uploadId || "")).first();
        if (!upload) return json({ error: "Upload not found. Upload your video first." }, 400);
        const jobId = id();
        await env.DB.prepare("INSERT INTO jobs (id, upload_id, status, progress, message, created_at, updated_at) VALUES (?, ?, 'queued', 1, 'Video uploaded. Waiting for processing service.', ?, ?)")
          .bind(jobId, upload.id, now(), now()).run();
        await env.JOBS.send({ jobId, uploadId: upload.id, objectKey: upload.object_key, filename: upload.filename });
        return json({ jobId, status: "queued", message: "Your video is queued for English to Modern Tamil processing." }, 202);
      }

      const jobMatch = url.pathname.match(/^\/api\/jobs\/([0-9a-f-]+)$/i);
      if (jobMatch && request.method === "GET") {
        const job = await env.DB.prepare("SELECT id, status, progress, message, error, download_url, subtitle_url FROM jobs WHERE id = ?").bind(jobMatch[1]).first();
        if (!job) return json({ error: "Job not found." }, 404);
        return json({ jobId: job.id, status: job.status, progress: job.progress, message: job.message, error: job.error,
          downloadUrl: job.download_url, subtitleUrl: job.subtitle_url });
      }

      // The external media pipeline calls this endpoint after rendering the dubbed MP4.
      const doneMatch = url.pathname.match(/^\/internal\/jobs\/([0-9a-f-]+)\/complete$/i);
      if (doneMatch && request.method === "POST") {
        if (!env.PIPELINE_TOKEN || !constantTimeEqual(request.headers.get("x-pipeline-token") || "", env.PIPELINE_TOKEN))
          return json({ error: "Unauthorized pipeline callback." }, 401);
        const body = await request.json();
        if (!body.downloadUrl) return json({ error: "downloadUrl is required." }, 400);
        await env.DB.prepare("UPDATE jobs SET status='completed', progress=100, message='Tamil video is ready.', download_url=?, subtitle_url=?, updated_at=? WHERE id=?")
          .bind(String(body.downloadUrl), body.subtitleUrl ? String(body.subtitleUrl) : null, now(), doneMatch[1]).run();
        return json({ updated: true });
      }

      return json({ error: "Route not found." }, 404);
    } catch (error) {
      console.error(error);
      return json({ error: "Backend error. Check Worker logs and bindings." }, 500);
    }
  },

  async queue(batch, env) {
    for (const message of batch.messages) {
      const job = message.body;
      try {
        if (!env.PIPELINE_URL || !env.PIPELINE_TOKEN) {
          await env.DB.prepare("UPDATE jobs SET status='failed', progress=0, error='Media pipeline is not configured yet. Connect an audio/video processing service.', message='Backend setup is incomplete.', updated_at=? WHERE id=?")
            .bind(now(), job.jobId).run();
          message.ack();
          continue;
        }
        await env.DB.prepare("UPDATE jobs SET status='processing', progress=5, message='Sending video to the media processing service.', updated_at=? WHERE id=?")
          .bind(now(), job.jobId).run();
        const response = await fetch(env.PIPELINE_URL, {
          method: "POST",
          headers: { "content-type": "application/json", "authorization": "Bearer " + env.PIPELINE_TOKEN },
          body: JSON.stringify({ ...job, sourceLanguage: "en", targetLanguage: "ta-IN", translationStyle: "modern-tamil",
            callbackUrl: new URL("/internal/jobs/" + job.jobId + "/complete", "https://" + env.WORKER_HOST).toString() })
        });
        if (!response.ok) throw new Error("Media pipeline returned HTTP " + response.status);
        await env.DB.prepare("UPDATE jobs SET message='Video accepted by the media processing service.', updated_at=? WHERE id=?")
          .bind(now(), job.jobId).run();
        message.ack();
      } catch (error) {
        await env.DB.prepare("UPDATE jobs SET status='failed', error=?, message='Processing service could not start.', updated_at=? WHERE id=?")
          .bind(String(error.message || error).slice(0, 500), now(), job.jobId).run();
        message.retry();
      }
    }
  }
};

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}
