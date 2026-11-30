/*
 * JESUS TRANSLATOR frontend
 * Configure API_BASE_URL after deploying the translation backend.
 * Expected backend contract is documented in README.md.
 */
const API_BASE_URL = ""; // Example: "https://your-worker.your-subdomain.workers.dev"
const MAX_DURATION_SECONDS = 60 * 60;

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
  if (!Number.isFinite(bytes)) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes, index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return value.toFixed(index === 0 ? 0 : 1) + " " + units[index];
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
    selectedFile = null;
    fileInput.value = "";
    showError("Please choose a valid video file.");
    return;
  }
  fileName.textContent = selectedFile.name;
  fileMeta.textContent = formatSize(selectedFile.size) + " · Checking video duration…";
  fileCard.classList.remove("hidden");
  videoLink.value = "";

  const probe = document.createElement("video");
  probe.preload = "metadata";
  probe.onloadedmetadata = () => {
    URL.revokeObjectURL(probe.src);
    const duration = probe.duration;
    if (Number.isFinite(duration) && duration > MAX_DURATION_SECONDS) {
      showError("This project currently targets videos up to 1 hour. Please choose a shorter video.");
      setFile(null);
      return;
    }
    const durationText = Number.isFinite(duration)
      ? Math.floor(duration / 60) + " min " + Math.floor(duration % 60) + " sec"
      : "Duration unavailable";
    fileMeta.textContent = formatSize(selectedFile.size) + " · " + durationText;
  };
  probe.onerror = () => { fileMeta.textContent = formatSize(selectedFile.size); };
  probe.src = URL.createObjectURL(selectedFile);
}

fileInput.addEventListener("change", () => setFile(fileInput.files[0]));
document.getElementById("removeFile").addEventListener("click", () => setFile(null));
videoLink.addEventListener("input", () => {
  if (videoLink.value.trim()) setFile(null);
  clearError();
});

["dragenter", "dragover"].forEach(type => dropzone.addEventListener(type, event => {
  event.preventDefault();
  dropzone.classList.add("dragover");
}));
["dragleave", "drop"].forEach(type => dropzone.addEventListener(type, event => {
  event.preventDefault();
  dropzone.classList.remove("dragover");
}));
dropzone.addEventListener("drop", event => {
  const file = event.dataTransfer.files && event.dataTransfer.files[0];
  if (file) setFile(file);
});

function updateProgress(progress, message, title) {
  const safeProgress = Math.max(0, Math.min(100, Number(progress) || 0));
  document.getElementById("progressBar").style.width = safeProgress + "%";
  document.getElementById("progressPercent").textContent = Math.round(safeProgress) + "%";
  document.getElementById("statusMessage").textContent = message || "Processing your video.";
  if (title) document.getElementById("statusTitle").textContent = title;
}

async function pollJob(jobId) {
  try {
    const response = await fetch(API_BASE_URL + "/api/jobs/" + encodeURIComponent(jobId));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not check translation status.");
    updateProgress(data.progress, data.message, data.status === "completed" ? "Your Tamil video is ready" : "Translating your video…");

    if (data.status === "completed") {
      clearInterval(pollTimer);
      translateBtn.disabled = false;
      if (data.downloadUrl) {
        const link = document.getElementById("downloadLink");
        link.href = data.downloadUrl;
        link.classList.remove("hidden");
      }
      if (data.subtitleUrl) {
        const link = document.getElementById("subtitleLink");
        link.href = data.subtitleUrl;
        link.classList.remove("hidden");
      }
    } else if (data.status === "failed") {
      clearInterval(pollTimer);
      translateBtn.disabled = false;
      showError(data.error || data.message || "The translation job failed.");
    }
  } catch (error) {
    clearInterval(pollTimer);
    translateBtn.disabled = false;
    showError(error.message || "Unable to contact the translation service.");
  }
}

async function startTranslation() {
  clearError();
  if (!selectedFile && !videoLink.value.trim()) {
    showError("Please upload a video or paste a direct video URL.");
    return;
  }
  if (selectedFile && videoLink.value.trim()) {
    showError("Please use either a video file or a video URL, not both.");
    return;
  }
  if (!API_BASE_URL) {
    showError("The website interface is ready, but the translation backend has not been connected yet. Next, we need to deploy the backend and connect speech recognition, Modern Tamil translation, Tamil text-to-speech and video rendering services. No video has been uploaded or translated.");
    return;
  }

  translateBtn.disabled = true;
  progressPanel.classList.remove("hidden");
  document.getElementById("downloadLink").classList.add("hidden");
  document.getElementById("subtitleLink").classList.add("hidden");
  updateProgress(2, "Sending your video securely to the translation service.", "Uploading video…");

  try {
    const form = new FormData();
    if (selectedFile) form.append("video", selectedFile);
    else form.append("videoUrl", videoLink.value.trim());
    form.append("sourceLanguage", "en");
    form.append("targetLanguage", "ta-IN");
    form.append("style", "modern-tamil");
    form.append("voiceOnly", "true");
    const response = await fetch(API_BASE_URL + "/api/jobs", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "The backend could not accept this video.");
    if (!data.jobId) throw new Error("The backend response did not include a job ID.");
    updateProgress(5, data.message || "Your video has been queued.", "Translation queued…");
    pollTimer = setInterval(() => pollJob(data.jobId), 5000);
    pollJob(data.jobId);
  } catch (error) {
    translateBtn.disabled = false;
    showError(error.message || "Something went wrong while starting the translation.");
  }
}

translateBtn.addEventListener("click", startTranslation);
