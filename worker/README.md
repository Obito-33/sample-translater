# JESUS TRANSLATOR Cloudflare backend

This folder adds the API/job-management layer. It does **not** itself perform speech recognition, Tamil translation, speech synthesis, or FFmpeg rendering. Those expensive media tasks must be handled by a separate pipeline service.

## Cloudflare resources

Create:
- Workers & Pages Worker
- D1 database named \`jesus-translator-db\`
- R2 bucket named \`jesus-translator-videos\`
- Queue named \`jesus-translator-jobs\`

Run the SQL in \`schema.sql\` against the D1 database. Replace the D1 database ID in \`wrangler.toml\`.

Deploy from this folder using Wrangler:
\`\`\`sh
npm install -g wrangler
wrangler login
wrangler d1 execute jesus-translator-db --remote --file=./schema.sql
wrangler secret put PIPELINE_TOKEN
wrangler deploy
\`\`\`

Set Worker variables:
- \`PIPELINE_URL\`: HTTPS endpoint of the external media-processing service.
- \`WORKER_HOST\`: deployed Worker hostname, for example \`jesus-translator-api.example.workers.dev\`.

The pipeline service receives a job JSON containing the R2 object key, English source language, \`ta-IN\` target, \`modern-tamil\` style, and callback URL. It must:
1. Read the source video from the configured R2 bucket using secure credentials.
2. Extract audio and split it into provider-supported segments.
3. Transcribe English with timestamps.
4. Translate each segment into natural spoken Modern Tamil.
5. Generate Tamil speech and align it with the original timing.
6. Separate/retain background audio where possible, mix Tamil speech, and render MP4.
7. Upload the MP4 and optional SRT/VTT subtitles to durable storage.
8. POST \`{ "downloadUrl": "...", "subtitleUrl": "..." }\` to the supplied callback URL with header \`x-pipeline-token: <PIPELINE_TOKEN>\`.

## API

- \`GET /health\`
- \`POST /api/uploads\` JSON: \`{ "filename": "...", "contentType": "video/mp4", "size": 12345 }\`
- \`PUT /api/uploads/:uploadId\` raw video body with \`x-upload-token\` header
- \`POST /api/jobs\` JSON: \`{ "uploadId": "..." }\`
- \`GET /api/jobs/:jobId\`

The starter upload endpoint has a 100 MB cap. This is not enough for every one-hour video. Large files need multipart direct-to-R2 upload, which should be enabled before public launch. Add authentication, per-user quotas, cleanup, and stricter CORS before opening the service publicly.

## Cost and privacy

Cloudflare storage/requests, speech recognition, translation, TTS, and video rendering may incur charges. A one-hour video is not guaranteed to be free. Do not put API keys in the GitHub Pages frontend. Use Worker secrets and private storage. Only process videos the uploader owns or has permission to use.
