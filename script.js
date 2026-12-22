// Ganti dengan URL Cloudflare Worker Anda, contoh:
// https://ringkas-proxy.nama-anda.workers.dev
const PROXY_URL = "https://GANTI-URL-WORKER-ANDA.workers.dev";

const INTERNAL_MODEL = "deepseek-ai/DeepSeek-V3-0324";
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const ALLOWED_EXTS = ["pdf", "ppt", "pptx", "doc", "docx", "xls", "xlsx", "txt"];

const DONATION_URL = "https://trakteer.id/kingeto";
const CREATOR_NAME = "eto";
const CREATOR_HANDLE = "@kingeto";

const RINGKAS_PROMPT = `buat materi baru dari materi ini dengan penjelasan yang mudah di pahami dan mengerti dengan bahasa yang jelas dan sederhana tanpa menghilangkan poin penting di setiap paragrafnya untuk materi yang teknis tambahkan logika sederhana berbasis analogi kalau perlu, juga tambahkan gambar yang sesuai dengan desain yang konsisten dan bersih terstruktur, pastikan seluruh tata letak, paragraf, tabel, dan ilustrasi fleksibel serta nyaman dibaca baik di layar mobile maupun desktop, JANGAN GUNAKAN EMOTICON`;

const SYSTEM_PROMPT = `Anda adalah penyusun materi pembelajaran yang rapi, bersih, terstruktur, dan responsif.
Patuhi instruksi pengguna dengan ketat.
JANGAN GUNAKAN EMOTICON atau emoji dalam bentuk apa pun.
Buat struktur yang fleksibel untuk mobile dan desktop: gunakan subjudul jelas, paragraf ringkas, daftar poin yang rapi, tabel sederhana yang tidak terlalu lebar, dan diagram SVG inline yang skalabel serta bersih tanpa tautan gambar eksternal.`;

const ICONS = {
  summary: `<svg viewBox="0 0 24 24" fill="none"><path d="M5 4.5h10l4 4v11H5v-15Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.5 12h7M8.5 15.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  preview: `<svg viewBox="0 0 24 24" fill="none"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.5" stroke="currentColor" stroke-width="1.8"/></svg>`,
  donation: `<svg viewBox="0 0 24 24" fill="none"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  success: `<svg viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  error: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 8v5M12 16.2v.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5M12 7.8v.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
};

let filesCache = [];
let db = null;
let isBusy = false;
let activePreviewFile = null;

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const progressBox = document.getElementById("progressBox");
const progressLabel = document.getElementById("progressLabel");
const progressPercent = document.getElementById("progressPercent");
const progressFill = document.getElementById("progressFill");
const btnProgressPreview = document.getElementById("btnProgressPreview");

const fileListEl = document.getElementById("fileList");
const emptyState = document.getElementById("emptyState");
const countLabel = document.getElementById("countLabel");

const modal = document.getElementById("modal");
const modalBadge = document.getElementById("modalBadge");
const modalTitle = document.getElementById("modalTitle");
const modalBody = document.getElementById("modalBody");
const modalClose = document.getElementById("modalClose");

const confirmModal = document.getElementById("confirmModal");
const confirmTitle = document.getElementById("confirmTitle");
const confirmMessage = document.getElementById("confirmMessage");
const confirmCancel = document.getElementById("confirmCancel");
const confirmOk = document.getElementById("confirmOk");

const toastStack = document.getElementById("toastStack");

const btnTheme = document.getElementById("btnTheme");
const iconMoon = document.getElementById("iconMoon");
const iconSun = document.getElementById("iconSun");
const themeLabel = document.getElementById("themeLabel");

const btnDonateTop = document.getElementById("btnDonateTop");

function isProxyConfigured() {
  return /^https:\/\//.test(PROXY_URL) && !PROXY_URL.includes("GANTI-URL");
}

function showToast(type, title, message = "", duration = 3600) {
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;

  const iconSvg =
    type === "error" ? ICONS.error :
    type === "info" ? ICONS.info :
    ICONS.success;

  el.innerHTML = `
    <div class="toast-icon" aria-hidden="true">${iconSvg}</div>
    <div class="toast-content">
      <div class="toast-title">${escapeHtml(title)}</div>
      ${message ? `<div class="toast-message">${escapeHtml(message)}</div>` : ""}
    </div>
    <div class="toast-timer"></div>
  `;

  const dismiss = () => {
    if (el.classList.contains("toast-out")) return;
    el.classList.add("toast-out");
    setTimeout(() => el.remove(), 230);
  };

  el.addEventListener("click", dismiss);
  toastStack.appendChild(el);

  const timer = setTimeout(dismiss, duration);
  el.addEventListener("click", () => clearTimeout(timer));
}

let confirmResolver = null;

function openConfirmDialog({ title, message, okText = "Hapus" }) {
  confirmTitle.textContent = title;
  confirmMessage.textContent = message;
  confirmOk.textContent = okText;

  confirmModal.classList.remove("hidden", "closing");
  document.body.style.overflow = "hidden";

  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

function finishConfirm(result) {
  if (confirmModal.classList.contains("hidden")) return;
  confirmModal.classList.add("closing");
  document.body.style.overflow = "";

  setTimeout(() => {
    confirmModal.classList.add("hidden");
    confirmModal.classList.remove("closing");
    if (confirmResolver) {
      const r = confirmResolver;
      confirmResolver = null;
      r(result);
    }
  }, 170);
}

confirmCancel.addEventListener("click", () => finishConfirm(false));
confirmOk.addEventListener("click", () => finishConfirm(true));
confirmModal.addEventListener("click", (e) => {
  if (e.target === confirmModal) finishConfirm(false);
});

function openDynamicModal({ title, iconKey = "summary", bodyNode }) {
  modalTitle.textContent = title;
  modalBadge.innerHTML = ICONS[iconKey] || ICONS.summary;
  modalBody.innerHTML = "";
  modalBody.appendChild(bodyNode);

  modal.classList.remove("hidden", "closing");
  document.body.style.overflow = "hidden";
}

function closeModal() {
  if (modal.classList.contains("hidden")) return;
  modal.classList.add("closing");
  document.body.style.overflow = "";

  setTimeout(() => {
    modal.classList.add("hidden");
    modal.classList.remove("closing");
    modalBody.innerHTML = "";
    if (modal.dataset.blobUrl) {
      URL.revokeObjectURL(modal.dataset.blobUrl);
      delete modal.dataset.blobUrl;
    }
  }, 170);
}

modalClose.addEventListener("click", closeModal);
modal.addEventListener("click", (e) => {
  if (e.target === modal) closeModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!confirmModal.classList.contains("hidden")) finishConfirm(false);
    else if (!modal.classList.contains("hidden")) closeModal();
  }
});

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("rm_theme", theme);

  if (theme === "light") {
    iconMoon.classList.add("hidden");
    iconSun.classList.remove("hidden");
    themeLabel.textContent = "Gelap";
  } else {
    iconMoon.classList.remove("hidden");
    iconSun.classList.add("hidden");
    themeLabel.textContent = "Terang";
  }
}

function initTheme() {
  const saved = localStorage.getItem("rm_theme");
  applyTheme(saved === "light" ? "light" : "dark");

  btnTheme.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("RingkasMateriDB", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("files")) {
        req.result.createObjectStore("files", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbPut(record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    tx.objectStore("files").put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function dbGetAll() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readonly");
    const req = tx.objectStore("files").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function dbGet(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readonly");
    const req = tx.objectStore("files").get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function dbDelete(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    tx.objectStore("files").delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getExt(name) {
  const parts = name.split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "";
}

function getTypeGroup(ext) {
  if (ext === "pdf") return "PDF";
  if (["doc", "docx"].includes(ext)) return "DOC";
  if (["xls", "xlsx"].includes(ext)) return "XLS";
  if (["ppt", "pptx"].includes(ext)) return "PPT";
  if (ext === "txt") return "TXT";
  return "FILE";
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function setProgress(visible, label = "", percent = 0, showPreviewBtn = false) {
  progressBox.classList.toggle("hidden", !visible);
  if (visible) {
    progressLabel.textContent = label;
    progressPercent.textContent = `${Math.round(percent)}%`;
    progressFill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    btnProgressPreview.classList.toggle("hidden", !showPreviewBtn || !activePreviewFile);
  } else {
    btnProgressPreview.classList.add("hidden");
  }
}

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

async function extractTextFromFile(file, ext) {
  if (ext === "txt") return await file.text();

  if (ext === "pdf") {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let result = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const strings = content.items.map((item) => item.str);
      result += `\n[Halaman ${i}]\n${strings.join(" ")}\n`;
      setProgress(true, `Membaca halaman ${i} dari ${pdf.numPages}`, 12 + (i / pdf.numPages) * 28, false);
    }
    return result.trim();
  }

  if (ext === "docx") {
    const arrayBuffer = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer });
    return res.value || "";
  }

  if (ext === "doc") {
    const buffer = await file.arrayBuffer();
    const raw = new TextDecoder("latin1").decode(buffer);
    return (
      raw.replace(/[^\x20-\x7E\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 30000) ||
      "(Teks dokumen tidak terbaca penuh)"
    );
  }

  if (["xls", "xlsx"].includes(ext)) {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, { type: "array" });
    let out = "";
    workbook.SheetNames.forEach((sheetName) => {
      const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
      out += `\n[Lembar: ${sheetName}]\n${csv}\n`;
    });
    return out.trim();
  }

  if (ext === "pptx") {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const slideNames = Object.keys(zip.files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => parseInt(a.match(/slide(\d+)\.xml/)[1], 10) - parseInt(b.match(/slide(\d+)\.xml/)[1], 10));

    let out = "";
    for (const name of slideNames) {
      const xml = await zip.file(name).async("string");
      const matches = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]);
      out += `\n[Salindia]\n${matches.join(" ")}\n`;
    }
    return out.trim();
  }

  if (ext === "ppt") {
    const buffer = await file.arrayBuffer();
    const raw = new TextDecoder("latin1").decode(buffer);
    return (
      raw.replace(/[^\x20-\x7E\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 30000) ||
      "(Teks salindia tidak terbaca penuh)"
    );
  }

  throw new Error("Format tidak didukung.");
}

async function buildSummary(text) {
  if (!isProxyConfigured()) {
    throw new Error("Layanan ringkasan belum diatur. Pasang URL Worker terlebih dahulu.");
  }

  const truncated = text.length > 32000
    ? text.slice(0, 32000) + "\n\n[Bagian akhir dipotong agar sesuai batas panjang]"
    : text;

  const response = await fetch(PROXY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: INTERNAL_MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `${RINGKAS_PROMPT}\n\n---\nISI MATERI:\n${truncated}` }
      ],
      temperature: 0.4,
      max_tokens: 4096
    })
  });

  const rawText = await response.text();
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error("Layanan belum dapat dihubungi.");
  }

  if (!response.ok) {
    const msg = data.error?.message || data.error || "Ringkasan belum dapat disusun saat ini.";
    throw new Error(msg);
  }

  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Hasil ringkasan kosong.");
  return content;
}

async function handleUploadFile(file) {
  if (isBusy || !file) return;

  const ext = getExt(file.name);
  if (!ALLOWED_EXTS.includes(ext)) {
    showToast("error", "Format tidak didukung", "Gunakan PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, atau TXT.");
    return;
  }

  if (file.size > MAX_FILE_SIZE) {
    showToast("error", "Ukuran berkas terlalu besar", "Batas maksimal setiap berkas adalah 50 MB.");
    return;
  }

  isBusy = true;
  setProgress(true, "Menyiapkan berkas...", 6, false);

  try {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const record = {
      id,
      name: file.name,
      ext,
      group: getTypeGroup(ext),
      size: file.size,
      uploadedAt: Date.now(),
      blob: file,
      extractedText: "",
      summary: "",
      summaryStatus: "extracted"
    };

    await dbPut(record);
    activePreviewFile = record;
    await refreshList();

    setProgress(true, "Membaca isi materi...", 22, true);
    const text = await extractTextFromFile(file, ext);

    if (!text || text.trim().length < 20) {
      record.summaryStatus = "empty";
      await dbPut(record);
      await refreshList();
      setProgress(true, "Teks materi terlalu pendek untuk dieksekusi.", 100, false);
      showToast("info", "Teks terlalu pendek", "Berkas tersimpan, tetapi isi teks tidak cukup untuk diringkas.");
      setTimeout(() => setProgress(false), 2600);
      return;
    }

    record.extractedText = text;
    record.summaryStatus = "ready_to_execute";
    await dbPut(record);
    await refreshList();

    setProgress(true, "Berkas siap. Pratinjau dulu atau jalankan Eksekusi.", 100, true);
    showToast("success", "Berkas siap", "Gunakan Pratinjau untuk mengecek materi, lalu tekan Eksekusi.");
    setTimeout(() => setProgress(false), 2600);
  } catch (err) {
    console.error(err);
    setProgress(true, "Berkas tidak dapat dibaca.", 100, false);
    showToast("error", "Gagal membaca berkas", "Pastikan berkas tidak rusak dan sesuai format.");
    setTimeout(() => setProgress(false), 3500);
  } finally {
    isBusy = false;
    fileInput.value = "";
  }
}

async function executeRecord(fileId) {
  if (isBusy) {
    showToast("info", "Masih memproses", "Tunggu proses sebelumnya selesai.");
    return;
  }

  if (!isProxyConfigured()) {
    showToast("error", "Layanan belum diatur", "Isi PROXY_URL dengan URL Cloudflare Worker terlebih dahulu.");
    return;
  }

  const record = await dbGet(fileId);
  if (!record) return;

  if (!record.extractedText || record.extractedText.trim().length < 20) {
    showToast("error", "Tidak bisa dieksekusi", "Isi teks materi terlalu pendek atau kosong.");
    return;
  }

  isBusy = true;
  activePreviewFile = record;
  record.summaryStatus = "executing";
  await dbPut(record);
  await refreshList();

  setProgress(true, "Sedang mengeksekusi materi...", 35, true);

  try {
    const summary = await buildSummary(record.extractedText);
    record.summary = summary;
    record.summaryStatus = "done";
    await dbPut(record);

    setProgress(true, "Eksekusi selesai. Hasil siap diunduh sebagai PDF.", 100, true);
    await refreshList();
    showToast("success", "Eksekusi selesai", "Hasil sudah siap. Anda dapat melihat hasil atau mengunduh PDF.");
    setTimeout(() => setProgress(false), 2200);
  } catch (err) {
    console.error(err);
    record.summaryStatus = "unavailable";
    await dbPut(record);
    await refreshList();
    setProgress(true, "Eksekusi gagal. Anda dapat mencoba lagi.", 100, true);
    showToast("error", "Eksekusi gagal", err.message || "Layanan sedang tidak dapat dihubungi. Coba lagi nanti.");
    setTimeout(() => setProgress(false), 3500);
  } finally {
    isBusy = false;
  }
}

async function refreshList() {
  filesCache = await dbGetAll();
  renderList();
}

function renderList() {
  const list = filesCache.slice().sort((a, b) => b.uploadedAt - a.uploadedAt);
  countLabel.textContent = `${list.length} berkas`;
  fileListEl.innerHTML = "";

  if (list.length === 0) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  list.forEach((file) => {
    const card = document.createElement("article");
    card.className = `file-card ${file.summaryStatus === "executing" ? "is-executing" : ""}`;

    const typeClass = `t-${file.group.toLowerCase()}`;
    let statusHtml = "";
    let actionsHtml = "";

    if (file.summaryStatus === "extracted" || file.summaryStatus === "pending") {
      statusHtml = `<p class="file-status muted">Siap diperiksa. Pratinjau dulu sebelum eksekusi.</p>`;
      actionsHtml = `
        <button class="btn" data-action="preview" data-id="${file.id}" type="button">Pratinjau</button>
        <button class="btn primary" data-action="execute" data-id="${file.id}" type="button">Eksekusi</button>
        <button class="btn danger" data-action="delete" data-id="${file.id}" type="button">Hapus</button>
      `;
    } else if (file.summaryStatus === "ready_to_execute") {
      statusHtml = `<p class="file-status muted">Teks siap. Pratinjau dulu, lalu eksekusi.</p>`;
      actionsHtml = `
        <button class="btn" data-action="preview" data-id="${file.id}" type="button">Pratinjau</button>
        <button class="btn primary" data-action="execute" data-id="${file.id}" type="button">Eksekusi</button>
        <button class="btn danger" data-action="delete" data-id="${file.id}" type="button">Hapus</button>
      `;
    } else if (file.summaryStatus === "executing") {
      statusHtml = `<p class="file-status">Sedang dieksekusi...</p>`;
      actionsHtml = `
        <button class="btn" data-action="preview" data-id="${file.id}" type="button">Pratinjau</button>
        <button class="btn primary" type="button" disabled>Sedang Dieksekusi</button>
      `;
    } else if (file.summaryStatus === "done" || file.summaryStatus === "ready") {
      statusHtml = `<p class="file-status">Eksekusi selesai. Hasil siap dibaca dan diunduh sebagai PDF.</p>`;
      actionsHtml = `
        <button class="btn primary" data-action="download-pdf" data-id="${file.id}" type="button">Unduh PDF</button>
        <button class="btn" data-action="summary" data-id="${file.id}" type="button">Lihat Hasil</button>
        <button class="btn" data-action="preview" data-id="${file.id}" type="button">Pratinjau</button>
        <button class="btn danger" data-action="delete" data-id="${file.id}" type="button">Hapus</button>
      `;
    } else if (file.summaryStatus === "unavailable") {
      statusHtml = `<p class="file-status muted">Eksekusi sebelumnya gagal. Anda dapat mencoba lagi.</p>`;
      actionsHtml = `
        <button class="btn primary" data-action="execute" data-id="${file.id}" type="button">Eksekusi Ulang</button>
        <button class="btn" data-action="preview" data-id="${file.id}" type="button">Pratinjau</button>
        <button class="btn danger" data-action="delete" data-id="${file.id}" type="button">Hapus</button>
      `;
    } else {
      statusHtml = `<p class="file-status muted">Teks terlalu pendek untuk dieksekusi.</p>`;
      actionsHtml = `
        <button class="btn" data-action="preview" data-id="${file.id}" type="button">Pratinjau</button>
        <button class="btn danger" data-action="delete" data-id="${file.id}" type="button">Hapus</button>
      `;
    }

    card.innerHTML = `
      <div class="file-row">
        <div class="file-type ${typeClass}">${file.group}</div>
        <div class="file-info">
          <h3 class="file-name">${escapeHtml(file.name)}</h3>
          <p class="file-meta">${formatBytes(file.size)} · ${formatDate(file.uploadedAt)}</p>
          ${statusHtml}
        </div>
      </div>
      <div class="file-actions">
        ${actionsHtml}
      </div>
    `;
    fileListEl.appendChild(card);
  });
}

async function handleListClick(e) {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;

  const action = btn.dataset.action;
  const file = filesCache.find((f) => f.id === btn.dataset.id);
  if (!file) return;

  if (action === "delete") {
    if (file.summaryStatus === "executing") {
      showToast("info", "Sedang dieksekusi", "Tunggu proses selesai sebelum menghapus.");
      return;
    }

    const confirmed = await openConfirmDialog({
      title: "Hapus materi ini?",
      message: `Berkas "${file.name}" beserta hasilnya akan dihapus permanen dari peramban ini.`,
      okText: "Hapus Berkas"
    });
    if (!confirmed) return;

    await dbDelete(file.id);
    if (activePreviewFile && activePreviewFile.id === file.id) activePreviewFile = null;
    await refreshList();
    showToast("success", "Materi dihapus", `${file.name} telah dihapus.`);
    return;
  }

  if (action === "preview") {
    openPreviewModal(file);
    return;
  }

  if (action === "execute") {
    executeRecord(file.id);
    return;
  }

  if (action === "summary") {
    openSummaryModal(file);
    return;
  }

  if (action === "download-pdf") {
    downloadSummaryPdf(file);
  }
}

function openPreviewModal(file) {
  const wrapper = document.createElement("div");

  if (file.ext === "pdf") {
    const blobUrl = URL.createObjectURL(file.blob);
    const iframe = document.createElement("iframe");
    iframe.src = blobUrl;
    iframe.title = file.name;
    wrapper.appendChild(iframe);
    modal.dataset.blobUrl = blobUrl;
  } else if (file.ext === "txt") {
    const card = document.createElement("div");
    card.className = "modal-notice-card";
    const pre = document.createElement("pre");
    pre.style.whiteSpace = "pre-wrap";
    pre.style.fontFamily = "inherit";
    pre.textContent = file.extractedText || "Memuat teks...";
    card.appendChild(pre);
    wrapper.appendChild(card);
    if (!file.extractedText) file.blob.text().then((t) => (pre.textContent = t));
  } else {
    const card = document.createElement("div");
    card.className = "modal-notice-card";
    card.innerHTML = `
      <p>Pratinjau langsung di peramban tersedia untuk PDF dan TXT. Untuk format Office, Anda dapat mengunduh berkas ini untuk membukanya di aplikasi terkait.</p>
      <div class="modal-actions-row">
        <button id="btnModalDownload" class="btn primary" type="button">Unduh Berkas Asli</button>
      </div>
    `;
    wrapper.appendChild(card);
    card.querySelector("#btnModalDownload").addEventListener("click", () => {
      const url = URL.createObjectURL(file.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      showToast("info", "Mengunduh berkas", file.name);
    });
  }

  openDynamicModal({
    title: `Pratinjau: ${file.name}`,
    iconKey: "preview",
    bodyNode: wrapper
  });
}

function sanitizeSummaryHtml(html) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
  doc.querySelectorAll("script, iframe, object, embed, link, meta").forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => {
    [...el.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      const val = attr.value.toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      if ((name === "href" || name === "src") && val.startsWith("javascript:")) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return doc.body.firstChild.innerHTML;
}

function openSummaryModal(file) {
  const wrapper = document.createElement("div");

  if (file.summary) {
    const rawHtml = marked.parse(file.summary, { breaks: true });
    const content = document.createElement("div");
    content.className = "summary-content";
    content.innerHTML = sanitizeSummaryHtml(rawHtml);
    wrapper.appendChild(content);

    const actions = document.createElement("div");
    actions.className = "modal-actions-row";
    actions.style.marginTop = "16px";
    actions.innerHTML = `<button id="btnPdfFromModal" class="btn primary" type="button">Unduh Hasil sebagai PDF</button>`;
    wrapper.appendChild(actions);

    actions.querySelector("#btnPdfFromModal").addEventListener("click", () => {
      downloadSummaryPdf(file);
    });
  } else {
    const card = document.createElement("div");
    card.className = "modal-notice-card";
    card.innerHTML = `<p>Hasil belum tersedia untuk berkas ini. Jalankan Eksekusi terlebih dahulu.</p>`;
    wrapper.appendChild(card);
  }

  openDynamicModal({
    title: `Hasil: ${file.name}`,
    iconKey: "summary",
    bodyNode: wrapper
  });
}

function buildPdfHtml(file) {
  const rawHtml = marked.parse(file.summary || "", { breaks: true });
  const clean = sanitizeSummaryHtml(rawHtml);
  const container = document.createElement("div");
  container.style.width = "100%";
  container.style.maxWidth = "794px";
  container.style.margin = "0 auto";
  container.style.padding = "28px";
  container.style.background = "#ffffff";
  container.style.color = "#0f172a";
  container.style.fontFamily = "Inter, Segoe UI, system-ui, sans-serif";
  container.style.fontSize = "13px";
  container.style.lineHeight = "1.65";

  container.innerHTML = `
    <div style="border-bottom:1px solid #d9e1ec;padding-bottom:12px;margin-bottom:18px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;color:#0e9f6e;">RINGKAS MATERI</div>
      <div style="font-size:18px;font-weight:800;margin-top:4px;color:#060913;">${escapeHtml(file.name)}</div>
    </div>
    <div class="pdf-content">${clean}</div>
  `;

  container.querySelectorAll("svg, img").forEach((el) => {
    el.style.maxWidth = "100%";
    el.style.height = "auto";
    el.style.display = "block";
    el.style.margin = "14px auto";
  });

  container.querySelectorAll("table").forEach((tbl) => {
    tbl.style.width = "100%";
    tbl.style.borderCollapse = "collapse";
    tbl.style.fontSize = "12px";
  });

  container.querySelectorAll("th, td").forEach((cell) => {
    cell.style.border = "1px solid #cbd5e1";
    cell.style.padding = "6px 8px";
    cell.style.textAlign = "left";
  });

  return container;
}

async function downloadSummaryPdf(file) {
  if (!file.summary) {
    showToast("error", "Belum ada hasil", "Jalankan Eksekusi terlebih dahulu sebelum mengunduh PDF.");
    return;
  }

  if (typeof window.html2pdf === "undefined") {
    showToast("error", "Gagal membuat PDF", "Pustaka PDF belum termuat.");
    return;
  }

  showToast("info", "Menyiapkan PDF", "Hasil sedang disusun menjadi berkas PDF.");

  const container = buildPdfHtml(file);
  const mount = document.createElement("div");
  mount.style.position = "fixed";
  mount.style.left = "-9999px";
  mount.style.top = "0";
  mount.appendChild(container);
  document.body.appendChild(mount);

  const baseName = file.name.replace(/\.[^.]+$/, "");

  try {
    await html2pdf()
      .set({
        margin: 10,
        filename: `${baseName}-ringkasan.pdf`,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"] }
      })
      .from(container)
      .save();

    showToast("success", "PDF selesai diunduh", `${baseName}-ringkasan.pdf`);
  } catch (err) {
    console.error(err);
    showToast("error", "Gagal membuat PDF", "Terjadi kendala saat menyusun dokumen PDF.");
  } finally {
    mount.remove();
  }
}

function openDonationModal() {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <div class="donation-sheet">
      <div class="donation-person">
        <div class="donation-mark">E</div>
        <div>
          <div class="donation-name">${escapeHtml(CREATOR_NAME)}</div>
          <div class="donation-sub">${escapeHtml(CREATOR_HANDLE)}</div>
        </div>
      </div>
      <p class="donation-text">
        Ringkas Materi dibuat untuk membantu merapikan materi belajar menjadi catatan yang mudah dipahami.
        Dukungan Anda membantu keberlanjutan pengembangan dan biaya layanan.
      </p>
      <div class="donation-row">
        <a class="donation-primary" href="${DONATION_URL}" target="_blank" rel="noopener noreferrer">Buka Halaman Trakteer</a>
        <button id="btnCopyDonation" class="btn" type="button">Salin Tautan Donasi</button>
      </div>
      <p class="donation-url">${escapeHtml(DONATION_URL)}</p>
    </div>
  `;

  const btnCopy = wrapper.querySelector("#btnCopyDonation");
  btnCopy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(DONATION_URL);
      btnCopy.textContent = "Tersalin";
      showToast("success", "Tautan tersalin", "Tautan donasi sudah disalin.");
      setTimeout(() => (btnCopy.textContent = "Salin Tautan Donasi"), 1800);
    } catch {
      btnCopy.textContent = "Gagal menyalin";
      showToast("error", "Gagal menyalin", "Peramban menolak akses papan klip.");
      setTimeout(() => (btnCopy.textContent = "Salin Tautan Donasi"), 1800);
    }
  });

  openDynamicModal({
    title: "Donasi",
    iconKey: "donation",
    bodyNode: wrapper
  });
}

function bindEvents() {
  const triggerPick = () => fileInput.click();

  dropzone.addEventListener("click", triggerPick);
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      triggerPick();
    }
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) handleUploadFile(e.target.files[0]);
  });

  ["dragenter", "dragover"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleUploadFile(file);
  });

  btnProgressPreview.addEventListener("click", () => {
    if (activePreviewFile) openPreviewModal(activePreviewFile);
  });

  fileListEl.addEventListener("click", handleListClick);
  btnDonateTop.addEventListener("click", openDonationModal);
}

async function init() {
  initTheme();
  db = await openDB();
  bindEvents();
  await refreshList();
}

init();