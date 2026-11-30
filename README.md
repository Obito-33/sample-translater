# JESUS TRANSLATOR

English video → **Modern Tamil only**.

## Project status

- The GitHub Pages frontend is built.
- A Cloudflare Worker API starter has been added under `worker/`.
- The frontend now uses the Worker's upload-session and job-status API.
- **Actual AI dubbing is not active yet.** A separate media pipeline must be connected for transcription, Modern Tamil translation, Tamil voice generation, background-audio handling, subtitle creation, and MP4 rendering.

Do not enter provider API keys in frontend files or commit them to GitHub.

## Cloudflare setup

Read the full guide in [worker/README.md](worker/README.md). In summary:

1. Create a Cloudflare D1 database named `jesus-translator-db`.
2. Create an R2 bucket named `jesus-translator-videos`.
3. Create a Cloudflare Queue named `jesus-translator-jobs`.
4. Run `worker/schema.sql` against D1.
5. Put the actual D1 database ID in `worker/wrangler.toml`.
6. Deploy the Worker from the `worker` directory with Wrangler.
7. Set the deployed Worker URL in `API_BASE_URL` near the top of `script.js`, then commit that change.

The starter upload endpoint currently caps each file at 100 MB. It is not yet suitable for every one-hour video; multipart direct-to-R2 upload and resumable uploads are required for larger files.

## AI media pipeline still required

Configure `PIPELINE_URL` and the `PIPELINE_TOKEN` Worker secret only after deploying a trusted media-processing service. That service must:
- read the uploaded source video from private R2 storage;
- split long audio/video into supported chunks;
- transcribe English speech with timestamps;
- translate it into natural, conversational Modern Tamil;
- synthesize Tamil speech and align it to the segments;
- separate or preserve background audio where possible;
- render a dubbed MP4 and Tamil SRT/VTT subtitles;
- upload output files to storage and call the Worker completion callback.

A Cloudflare Worker alone does not perform these media tasks. Free tiers and provider limits may not support unlimited one-hour processing. Add authentication, per-user quotas, cost controls, file cleanup, and strict CORS before public launch.

## Local development

Install Wrangler, log in to Cloudflare, then follow the commands and bindings in [worker/README.md](worker/README.md).
