
function startTranslation() {
  const file = document.getElementById("videoFile").files[0];
  const link = document.getElementById("videoLink").value.trim();
  const message = document.getElementById("message");

  if (!file && !link) {
    alert("Please upload a video or paste a video link.");
    return;
  }

  if (file && link) {
    alert("Please select only one option.");
    return;
  }

  if (file && file.size > 100 * 1024 * 1024) {
    alert("Please select a video under 100 MB.");
    return;
  }

  message.classList.remove("hidden");

  message.innerText =
    "Video received! JESUS TRANSLATOR is preparing your translation system.";
}
