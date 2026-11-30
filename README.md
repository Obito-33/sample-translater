# JESUS TRANSLATOR

English video → **Modern Tamil only**.

## Current status

The repository contains a responsive frontend for selecting a video or entering a direct video-file URL, choosing the fixed English-to-Modern-Tamil workflow, and displaying job progress and download links.

**The AI translation backend is not connected yet.** The current frontend does not transcribe, translate, generate speech, or render a dubbed MP4. It deliberately reports that the backend is not connected instead of pretending that a video was translated.

## Target workflow

1. Accept an uploaded video or an authorized direct video URL.
2. Extract English speech and create a timestamped transcript.
3. Translate the transcript into natural, conversational Modern Tamil.
4. Generate Tamil speech from the translated segments.
5. Replace the original spoken voice with Tamil voice and retain background audio where technically possible.
6. Create Tamil subtitles and render an MP4 for download.
7. Process long videos in smaller segments and combine the completed segments.

The website targets videos up to 1 hour, but actual file size, duration, processing time, and cost depend on the storage, speech, translation, voice, and rendering services connected to the backend. Unlimited free one-hour processing cannot be promised.

## Backend API contract expected by the frontend

Set `API_BASE_URL` near the top of `script.js` to the deployed backend URL (without a trailing slash).

### Create a job

`POST /api/jobs` as `multipart/form-data`:

- `video`: uploaded video file, OR
- `videoUrl`: direct video-file URL
- `sourceLanguage=en`
- `targetLanguage=ta-IN`
- `style=modern-tamil`
- `voiceOnly=true`

Expected JSON response:

```json
{ "jobId": "job_123", "status": "queued", "message": "Your video is queued." }
```

### Check job status

`GET /api/jobs/{jobId}`

Expected JSON response:

```json
{
  "status": "processing",
  "progress": 42,
  "message": "Generating Tamil voice…",
  "downloadUrl": null,
  "subtitleUrl": null
}
```

When complete, return `status: "completed"`, `progress: 100`, and a downloadable `downloadUrl`. A `subtitleUrl` is recommended. On failure, return `status: "failed"` and an `error` message.

## Backend requirements before public launch

- Use object storage and resumable/multipart uploads for large videos; do not rely on a small serverless request-body limit for one-hour uploads.
- Use a background job queue and segment the audio/video to respect provider limits.
- Keep provider API keys on the server as secrets. Never put API keys in `index.html` or `script.js`.
- Validate file type, duration, ownership/permission to process linked videos, and job access.
- Add job cleanup, rate limits, cost controls, and clear user-facing errors.
- Preserve original background audio only where the source mix permits separation of speech and music.

## Deploy frontend

This is a static site and can be hosted on GitHub Pages. The AI translation backend must be deployed separately and its URL set in `script.js`.
