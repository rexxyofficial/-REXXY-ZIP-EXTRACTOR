const zipInput = document.getElementById("zipInput");
const selectBtn = document.getElementById("selectBtn");
const extractBtn = document.getElementById("extractBtn");
const fileInfo = document.getElementById("fileInfo");
const message = document.getElementById("message");
const results = document.getElementById("results");
const fileList = document.getElementById("fileList");
const fileCount = document.getElementById("fileCount");
const progressBox = document.getElementById("progressBox");
const progressBar = document.getElementById("progressBar");
const progressText = document.getElementById("progressText");

let selectedFile = null;

selectBtn.addEventListener("click", () => zipInput.click());

zipInput.addEventListener("change", () => {
  selectedFile = zipInput.files[0] || null;
  results.style.display = "none";

  if (!selectedFile) return;

  if (!selectedFile.name.toLowerCase().endsWith(".zip")) {
    message.textContent = "Please select a ZIP file.";
    selectedFile = null;
    extractBtn.disabled = true;
    return;
  }

  fileInfo.textContent =
    selectedFile.name + " (" +
    (selectedFile.size / 1024 / 1024).toFixed(2) + " MB)";

  message.textContent = "";
  extractBtn.disabled = false;
});

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(2) + " KB";
  return (bytes / 1048576).toFixed(2) + " MB";
}

extractBtn.addEventListener("click", () => {
  if (!selectedFile) return;

  extractBtn.disabled = true;
  message.textContent = "";
  message.style.color = "#fb7185";
  progressBox.style.display = "block";
  progressBar.style.width = "0%";
  progressText.textContent = "Preparing upload...";

  const formData = new FormData();
  formData.append("zipfile", selectedFile);

  const xhr = new XMLHttpRequest();
  xhr.open("POST", "/api/extract");

  xhr.upload.onloadstart = () => {
    progressText.textContent = "Uploading ZIP...";
  };

  xhr.upload.onprogress = (event) => {
    if (event.lengthComputable) {
      const percent = Math.round(event.loaded / event.total * 100);
      progressBar.style.width = percent + "%";
      progressText.textContent = "Uploading: " + percent + "%";
    }
  };

  xhr.upload.onload = () => {
    progressText.textContent = "Upload complete. Extracting ZIP...";
  };

  xhr.onload = () => {
    extractBtn.disabled = false;

    let data;
    try {
      data = JSON.parse(xhr.responseText);
    } catch {
      message.textContent = "Invalid server response.";
      progressText.textContent = "Failed";
      return;
    }

    if (xhr.status < 200 || xhr.status >= 300 || !data.success) {
      message.textContent = data.error || "Extraction failed.";
      progressText.textContent = "Extraction failed";
      return;
    }

    progressBar.style.width = "100%";
    progressText.textContent = "Extraction complete!";

    message.style.color = "#4ade80";
    message.textContent = "✓ ZIP extracted successfully!";

    fileCount.textContent = data.totalFiles + " Files";
    fileList.innerHTML = "";

    data.files.forEach(file => {
      const item = document.createElement("div");
      item.className = "file-item";

      const info = document.createElement("div");

      const name = document.createElement("div");
      name.className = "file-name";
      name.textContent = "📄 " + file.name;

      const size = document.createElement("div");
      size.className = "file-size";
      size.textContent = formatSize(file.size);

      info.append(name, size);

      const link = document.createElement("a");
      link.className = "download-btn";
      link.textContent = "DOWNLOAD";
      link.href = "/api/download/" + encodeURIComponent(data.id) +
        "?file=" + encodeURIComponent(file.name);
      link.setAttribute("download", file.name);

      item.append(info, link);
      fileList.appendChild(item);
    });

    results.style.display = "block";
    results.scrollIntoView({ behavior: "smooth" });
  };

  xhr.onerror = () => {
    extractBtn.disabled = false;
    message.textContent = "Network error. Check your server.";
    progressText.textContent = "Failed";
  };

  xhr.ontimeout = () => {
    extractBtn.disabled = false;
    message.textContent = "Request timed out.";
    progressText.textContent = "Timed out";
  };

  xhr.timeout = 300000;
  xhr.send(formData);
});
