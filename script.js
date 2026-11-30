/*
 * JESUS TRANSLATOR frontend
 * Deploy worker/ first, then paste its HTTPS URL below.
 */
const API_BASE_URL = ""; // Example: https://jesus-translator-api.your-subdomain.workers.dev
const MAX_DURATION_SECONDS = 60 * 60;
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

const fileInput = document.getElementById("videoFile");
const videoLink = document.getElementById("videoLink");
const fileCard = document.getElementById("fileCard");
const fileName = document.getElementById("fileName");
const fileMeta = document.getElementById("fileMeta");
const translateBtn = document.getElementById("translateBtn");
const progressPanel = document.getElementById("progressPanel");
const errorPanel = document.getElementById("errorPanel");
const dropzone = document.getElementById("dropzone");

let selectedFile = null;
let pollTimer = null;

function formatSize(bytes) {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes, index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return value.toFixed(index ? 1 : 0) + " " + units[index];
}
function showError(message) {
  errorPanel.textContent = message;
  errorPanel.classList.remove("hidden");
  progressPanel.classList.add("hidden");
}
function clearError() {
  errorPanel.classList.add("hidden");
  errorPanel.textContent = "";
}
function setFile(file) {
  clearError();
  selectedFile = file || null;
  if (!selectedFile) {
    fileCard.classList.add("hidden");
    fileInput.value = "";
    return;
  }
  if (!selectedFile.type.startsWith("video/")) {
    selectedFile = null; fileInput.value = "";
    showError("Please choose a valid video file."); return;
  }
  if (selectedFile.size > MAX_UPLOAD_BYTES) {
    selectedFile = null; fileInput.value = "";
    showError("This starter backend accepts files up to 100 MB. Larger one-hour videos require multipart direct-to-R2 uploads."); return;
  }
  fileName.textContent = selectedFile.name;
  fileMeta.textContent = formatSize(selectedFile.size) + " · Checking duration…";
  fileCard.classList.remove("hidden");
  videoLink.value = "";
  const probe = document.createElement("video");
  probe.preload = "metadata";
  probe.onloadedmetadata = () => {
    URL.revokeObjectURL(probe.src);
    if (Number.isFinite(probe.duration) && probe.duration > MAX_DURATION_SECONDS) {
      showError("Videos longer than 1 hour are not supported.");
      setFile(null); return;
    }
    fileMeta.textContent = formatSize(selectedFile.size) + " · " +
      (Number.isFinite(probe.duration) ? Math.floor(probe.duration / 60) + " min " + Math.floor(probe.duration % 60) + " sec" : "Duration unavailable");
  };
  probe.onerror = () => { fileMeta.textContent = formatSize(selectedFile.size); };
  probe.src = URL.createObjectURL(selectedFile);
}
fileInput.addEventListener("change", () => setFile(fileInput.files[0]));
document.getElementById("removeFile").addEventListener("click", () => setFile(null));
videoLink.addEventListener("input", () => { if (videoLink.value.trim()) setFile(null); clearError(); });
["dragenter", "dragover"].forEach(type => dropzone.addEventListener(type, e => { e.preventDefault(); dropzone.classList.add("dragover"); }));
["dragleave", "drop"].forEach(type => dropzone.addEventListener(type, e => { e.preventDefault(); dropzone.classList.remove("dragover"); }));
dropzone.addEventListener("drop", e => { const file = e.dataTransfer.files && e.dataTransfer.files[0]; if (file) setFile(file); });

function updateProgress(progress, message, title) {
  const p = Math.max(0, Math.min(100, Number(progress) || 0));
  document.getElementById("progressBar").style.width = p + "%";
  document.getElementById("progressPercent").textContent = Math.round(p) + "%";
  document.getElementById("statusMessage").textContent = message || "Processing your video.";
  if (title) document.getElementById("statusTitle").textContent = title;
}
async function api(path, options = {}) {
  const response = await fetch(API_BASE_URL + path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Translation server error (" + response.status + ").");
  return data;
}
async function pollJob(jobId) {
  try {
    const data = await api("/api/jobs/" + encodeURIComponent(jobId));
    updateProgress(data.progress, data.message, data.status === "completed" ? "Your Tamil video is ready" : "Translating your video…");
    if (data.status === "completed") {
      clearInterval(pollTimer); translateBtn.disabled = false;
      if (data.downloadUrl) { const a = document.getElementById("downloadLink"); a.href = data.downloadUrl; a.classList.remove("hidden"); }
      if (data.subtitleUrl) { const a = document.getElementById("subtitleLink"); a.href = data.subtitleUrl; a.classList.remove("hidden"); }
    } else if (data.status === "failed") {
      clearInterval(pollTimer); translateBtn.disabled = false;
      showError(data.error || data.message || "Translation job failed.");
    }
  } catch (error) {
    clearInterval(pollTimer); translateBtn.disabled = false; showError(error.message);
  }
}
async function startTranslation() {
  clearError();
  if (!API_BASE_URL) { showError("Backend URL is not configured. Deploy the Cloudflare Worker and set API_BASE_URL in script.js first."); return; }
  if (!selectedFile) {
    showError(videoLink.value.trim()
      ? "This backend starter currently supports uploaded video files only. Direct-link importing will be added with the secure media pipeline."
      : "Please upload a video first.");
    return;
  }
  translateBtn.disabled = true;
  progressPanel.classList.remove("hidden");
  document.getElementById("downloadLink").classList.add("hidden");
  document.getElementById("subtitleLink").classList.add("hidden");
  updateProgress(2, "Creating a secure upload session.", "Preparing upload…");
  try {
    const session = await api("/api/uploads", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ filename: selectedFile.name, contentType: selectedFile.type, size: selectedFile.size })
    });
    updateProgress(15, "Uploading your video to private storage.", "Uploading video…");
    const uploadResponse = await fetch(API_BASE_URL + session.uploadPath, {
      method: "PUT", headers: { "x-upload-token": session.uploadToken, "content-type": selectedFile.type },
      body: selectedFile
    });
    const uploaded = await uploadResponse.json().catch(() => ({}));
    if (!uploadResponse.ok) throw new Error(uploaded.error || "Video upload failed.");
    updateProgress(35, "Video uploaded. Creating the translation job.", "Queueing translation…");
    const job = await api("/api/jobs", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ uploadId: session.uploadId })
    });
    updateProgress(40, job.message, "Translation queued…");
    pollTimer = setInterval(() => pollJob(job.jobId), 5000);
    await pollJob(job.jobId);
  } catch (error) {
    translateBtn.disabled = false;
    showError(error.message || "Unable to start translation.");
  }
}
translateBtn.addEventListener("click", startTranslation);
