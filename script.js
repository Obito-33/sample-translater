/* JESUS TRANSLATOR — browser-only English to Modern Tamil mode.
   No Cloudflare Worker, database, storage bucket, or API key is required.
   The English transcript must be pasted manually; browser APIs cannot reliably
   transcribe the audio track of an uploaded video. */
const fileInput = document.getElementById("videoFile");
const fileCard = document.getElementById("fileCard");
const fileName = document.getElementById("fileName");
const fileMeta = document.getElementById("fileMeta");
const dropzone = document.getElementById("dropzone");
const englishText = document.getElementById("englishText");
const tamilText = document.getElementById("tamilText");
const translateBtn = document.getElementById("translateBtn");
const errorPanel = document.getElementById("errorPanel");
const resultPanel = document.getElementById("resultPanel");
let selectedFile = null;
let translatedText = "";

function showError(message) {
  errorPanel.textContent = message;
  errorPanel.classList.remove("hidden");
}
function clearError() {
  errorPanel.textContent = "";
  errorPanel.classList.add("hidden");
}
function formatSize(bytes) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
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
    showError("Please select a video file.");
    return;
  }
  fileName.textContent = selectedFile.name;
  fileMeta.textContent = formatSize(selectedFile.size) + " · Video selected (not uploaded)";
  fileCard.classList.remove("hidden");
}
fileInput.addEventListener("change", () => setFile(fileInput.files[0]));
document.getElementById("removeFile").addEventListener("click", () => setFile(null));
["dragenter", "dragover"].forEach(type => dropzone.addEventListener(type, e => {
  e.preventDefault(); dropzone.classList.add("dragover");
}));
["dragleave", "drop"].forEach(type => dropzone.addEventListener(type, e => {
  e.preventDefault(); dropzone.classList.remove("dragover");
}));
dropzone.addEventListener("drop", e => {
  const file = e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) setFile(file);
});

async function translateChunk(text) {
  const url = "https://api.mymemory.translated.net/get?q=" +
    encodeURIComponent(text) + "&langpair=en|ta";
  const response = await fetch(url);
  if (!response.ok) throw new Error("Translation service is temporarily unavailable. Try again later.");
  const data = await response.json();
  if (!data.responseData || !data.responseData.translatedText) {
    throw new Error("The translation service did not return a translation.");
  }
  return data.responseData.translatedText;
}
async function translateEnglishToTamil(input) {
  // Split into sentence-sized chunks below the public service's per-request limit.
  const sentences = input.match(/[^.!?]+[.!?]*\s*/g) || [input];
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + sentence).length > 450 && current) {
      chunks.push(current.trim()); current = "";
    }
    current += sentence;
  }
  if (current.trim()) chunks.push(current.trim());
  const output = [];
  for (let i = 0; i < chunks.length; i++) {
    translateBtn.innerHTML = "Translating " + (i + 1) + " / " + chunks.length + "…";
    output.push(await translateChunk(chunks[i]));
  }
  return output.join(" ");
}
translateBtn.addEventListener("click", async () => {
  clearError();
  const input = englishText.value.trim();
  if (!input) {
    showError("முதலில் English transcript-ஐ இங்கே paste செய்யவும்.");
    englishText.focus();
    return;
  }
  translateBtn.disabled = true;
  translateBtn.textContent = "Translating…";
  try {
    translatedText = await translateEnglishToTamil(input);
    tamilText.value = translatedText;
    resultPanel.classList.remove("hidden");
    document.getElementById("voiceNote").textContent =
      "Translation is machine-generated. Please review names, technical terms, and sentence meaning.";
  } catch (error) {
    showError(error.message || "Translation failed. Please try again.");
  } finally {
    translateBtn.disabled = false;
    translateBtn.innerHTML = "<span>✦</span> Translate into Modern Tamil";
  }
});

document.getElementById("speakBtn").addEventListener("click", () => {
  clearError();
  if (!translatedText) return showError("Translate the English text first.");
  if (!("speechSynthesis" in window)) return showError("Tamil voice playback is not supported in this browser.");
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(translatedText);
  utterance.lang = "ta-IN";
  utterance.rate = 0.92;
  const voices = window.speechSynthesis.getVoices();
  const tamilVoice = voices.find(v => v.lang.toLowerCase().startsWith("ta"));
  if (tamilVoice) utterance.voice = tamilVoice;
  window.speechSynthesis.speak(utterance);
});
document.getElementById("stopBtn").addEventListener("click", () => {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
});
document.getElementById("srtBtn").addEventListener("click", () => {
  if (!translatedText) return showError("Translate the English text first.");
  const sentences = translatedText.split(/(?<=[.!?])\s+/).filter(Boolean);
  const blocks = sentences.map((sentence, index) => {
    const start = index * 5;
    const end = start + 5;
    const stamp = seconds => {
      const h = String(Math.floor(seconds / 3600)).padStart(2, "0");
      const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
      const s = String(seconds % 60).padStart(2, "0");
      return h + ":" + m + ":" + s + ",000";
    };
    return (index + 1) + "\n" + stamp(start) + " --> " + stamp(end) + "\n" + sentence;
  });
  const blob = new Blob([blocks.join("\n\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "jesus-translator-tamil.srt"; a.click();
  URL.revokeObjectURL(url);
});
