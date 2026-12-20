// ============================================================
//  AIE-A Section Portal - plain HTML / CSS / JavaScript version
//  Firebase is loaded from Google's CDN, so no npm install is needed.
//  Open the site through a local server (VS Code "Live Server"), not by double-clicking.
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  initializeFirestore, collection, getDocs, getDoc, addDoc, setDoc, updateDoc, deleteDoc, doc,
  query, where, serverTimestamp, writeBatch,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

/* ---------- 1. YOUR SETTINGS (replace every YOUR_... placeholder) ---------- */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDBDoZrqrOqal0uR74pqB5bc-mQ5nbhVVs",
  authDomain: "aie-a-section-portal.firebaseapp.com",
  projectId: "aie-a-section-portal",
  storageBucket: "aie-a-section-portal.firebasestorage.app",
  messagingSenderId: "56455248488",
  appId: "1:56455248488:web:c92dfa1e5b8520ccfad9dd",
};

// UID of your ONE admin account (Firebase console -> Authentication -> Users).
// It must also be written into firestore.rules.
const ADMIN_UID = "PdMzef2a8ZcCMDYWojpRWFTdHww2";

/* ---------- 2. Constants ---------- */

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

const CATEGORIES = [
  { key: "ppt", label: "PPTs", icon: "📊", exts: [".ppt", ".pptx"], hint: "Lecture and lab presentations (.ppt, .pptx)" },
  { key: "notes", label: "PDF Notes", icon: "📘", exts: [".pdf"], hint: "Subject notes (.pdf)" },
  { key: "lab", label: "Lab Materials", icon: "🧪", exts: [".pdf", ".ppt", ".pptx"], hint: "Lab sheets and manuals" },
  { key: "docs", label: "Documents", icon: "📝", exts: [".doc", ".docx", ".xls", ".xlsx"], hint: "Word and Excel documents (.doc, .docx, .xls, .xlsx)" },
];

const MIME = {
  ".pdf": "application/pdf",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

// The whole-semester timetable is one file, stored under this fixed id.
const TIMETABLE_DOC_ID = "semester-timetable";
const TIMETABLE_EXTS = [".pdf", ".png", ".jpg", ".jpeg"];
const CALENDAR_DOC_ID = "academic-calendar";

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

const isPlaceholder = (v) => !v || String(v).startsWith("YOUR_");
const CONFIGURED = !Object.values(FIREBASE_CONFIG).some(isPlaceholder) && !isPlaceholder(ADMIN_UID);

/* ---------- 3. Firebase setup ---------- */

let auth = null, db = null;
if (CONFIGURED) {
  const app = initializeApp(FIREBASE_CONFIG);
  auth = getAuth(app);
  // Long polling works on more mobile networks and proxies, so uploads stop stalling at 0%.
  db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
}

// Sample data used in demo mode (before Firebase is configured).
const demo = {
  subjects: [
    { id: "s1", code: "SUB-101", name: "Sample Subject 1", icon: "🧠" },
    { id: "s2", code: "SUB-102", name: "Sample Subject 2", icon: "💻" },
    { id: "s3", code: "SUB-103", name: "Sample Subject 3", icon: "🔌" },
    { id: "s4", code: "SUB-104", name: "Sample Subject 4", icon: "📐" },
  ],
  timetable: [
    { id: "t1", day: "Monday", subjectCode: "SUB-101", subjectName: "Sample Subject 1", labTiming: "10:00 AM - 12:00 PM" },
    { id: "t2", day: "Tuesday", subjectCode: "SUB-102", subjectName: "Sample Subject 2", labTiming: "02:00 PM - 04:00 PM" },
    { id: "t3", day: "Wednesday", subjectCode: "SUB-103", subjectName: "Sample Subject 3", labTiming: "10:00 AM - 12:00 PM" },
    { id: "t4", day: "Thursday", subjectCode: "SUB-104", subjectName: "Sample Subject 4", labTiming: "02:00 PM - 04:00 PM" },
    { id: "t5", day: "Friday", subjectCode: "SUB-101", subjectName: "Sample Subject 1", labTiming: "11:00 AM - 01:00 PM" },
  ],
  announcements: [
    { id: "a1", title: "Welcome to the AIE-A Section Portal", body: "Sample content. Post real updates from the admin dashboard.", createdAt: new Date("2026-12-01T09:00:00") },
  ],
};

/* ---------- 4. Small helpers ---------- */

const $ = (selector) => document.querySelector(selector);

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const fmtSize = (bytes) => (!bytes ? "" : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const extOf = (name = "") => { const i = name.lastIndexOf("."); return i >= 0 ? name.slice(i).toLowerCase() : ""; };
const fileTypeOf = (name) => extOf(name).slice(1).toUpperCase();
const timeOf = (d) => (d ? new Date(d).getTime() : 0);
// Home page "Recent Materials" only shows files uploaded within this window. Subject pages still show every file.
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
const requireConfig = () => { if (!CONFIGURED) throw new Error("Firebase is not configured yet. Fill in script.js first."); };

function friendlyError(err) {
  const code = String(err?.code || err?.message || "");
  if (code.includes("auth/")) return "Incorrect email or password, or too many attempts. Please try again later.";
  return err?.message || "Something went wrong.";
}

function toast(message, type = "success") {
  const el = $("#toast");
  el.textContent = message;
  el.className = `toast show ${type}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.className = "toast"), 4000);
}

function validateFile(file, categoryKey) {
  if (!file) return "Please choose a file.";
  const e = extOf(file.name);
  const category = CATEGORIES.find((c) => c.key === categoryKey);
  if (!MIME[e]) return `Unsupported file type. Allowed: ${Object.keys(MIME).join(", ")}`;
  if (categoryKey === "timetable" || categoryKey === "calendar") {
    if (!TIMETABLE_EXTS.includes(e)) return `This file must be one of: ${TIMETABLE_EXTS.join(", ")}`;
  } else if (!category?.exts.includes(e)) {
    return `${category?.label || "This category"} accepts only: ${category?.exts.join(", ")}`;
  }
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_BYTES) return "File is too large. The maximum size is 20 MB.";
  return null;
}

/* ---------- 5. Data layer (Firestore only, or demo data) ---------- */

const mapDocs = (snapshot) =>
  snapshot.docs.map((d) => {
    const x = d.data();
    return { ...x, id: d.id, uploadedAt: x.uploadedAt?.toDate?.() ?? null, createdAt: x.createdAt?.toDate?.() ?? null };
  });

// ----- File storage without Firebase Storage (works on the free Spark plan) -----
// Each PDF/PPT is cut into pieces of about 600 KB. Every piece is saved as one
// Firestore document in the "materialChunks" collection, and the file is rebuilt
// in the browser when a student clicks Download.
const CHUNK_BYTES = 600 * 1024;   // raw bytes per document (about 800 KB after base64, under Firestore's 1 MiB limit)
const CHUNKS_PER_BATCH = 4;       // pieces written per batch request
const PARALLEL_BATCHES = 3;       // batch requests sent at the same time (faster uploads)

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// Rejects with a friendly message if a request takes longer than ms.
function withTimeout(promise, ms, message) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// Saves all pieces of one file version. Returns how many pieces were written.
async function writeChunks(materialId, version, bytes, onProgress) {
  const total = Math.ceil(bytes.length / CHUNK_BYTES);
  const starts = [];
  for (let s = 0; s < total; s += CHUNKS_PER_BATCH) starts.push(s);
  let written = 0;
  for (let k = 0; k < starts.length; k += PARALLEL_BATCHES) {
    await Promise.all(starts.slice(k, k + PARALLEL_BATCHES).map(async (start) => {
      const end = Math.min(start + CHUNKS_PER_BATCH, total);
      const batch = writeBatch(db);
      for (let i = start; i < end; i++) {
        const piece = bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
        batch.set(doc(db, "materialChunks", `${materialId}_${version}_${i}`), {
          materialId, version, index: i, data: bytesToBase64(piece),
        });
      }
      await withTimeout(batch.commit(), 60000, "The upload stopped responding. Check your internet connection and try again.");
      written += end - start;
      onProgress?.(written / total);
    }));
  }
  return total;
}

// Deletes every piece of a material except the version to keep (or all of them).
async function deleteChunks(materialId, keepVersion = null) {
  const snap = await getDocs(query(collection(db, "materialChunks"), where("materialId", "==", materialId)));
  const old = snap.docs.filter((d) => d.data().version !== keepVersion);
  for (let i = 0; i < old.length; i += 400) {
    const batch = writeBatch(db);
    old.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

// Rebuilds a file from its pieces.
async function readFile(material) {
  const snap = await getDocs(query(collection(db, "materialChunks"), where("materialId", "==", material.id)));
  const parts = snap.docs
    .map((d) => d.data())
    .filter((c) => c.version === material.version)
    .sort((a, b) => a.index - b.index)
    .map((c) => base64ToBytes(c.data));
  if (parts.length !== material.chunkCount) {
    throw new Error("This file is incomplete. Ask the admin to upload it again.");
  }
  return new Blob(parts, { type: MIME[extOf(material.fileName)] || "application/octet-stream" });
}

const fileFields = (file) => ({ fileName: file.name, fileType: fileTypeOf(file.name), fileSize: file.size });

const scriptCache = {};

const api = {
  async subjects() {
    if (!CONFIGURED) return demo.subjects;
    return mapDocs(await getDocs(collection(db, "subjects"))).sort((a, b) => (a.code || "").localeCompare(b.code || ""));
  },

  async materials(subjectId) {
    if (!CONFIGURED) return [];
    const q = subjectId ? query(collection(db, "materials"), where("subjectId", "==", subjectId)) : collection(db, "materials");
    return mapDocs(await getDocs(q))
      .filter((m) => m.category !== "timetable" && m.category !== "calendar")
      .sort((a, b) => timeOf(b.uploadedAt) - timeOf(a.uploadedAt));
  },

  async timetable() {
    if (!CONFIGURED) return demo.timetable;
    return mapDocs(await getDocs(collection(db, "timetable"))).sort(
      (a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || (a.subjectCode || "").localeCompare(b.subjectCode || ""),
    );
  },

  async announcements() {
    if (!CONFIGURED) return demo.announcements;
    return mapDocs(await getDocs(collection(db, "announcements"))).sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
  },

  async saveSubject({ id, code, name, icon, hasLab }) {
    requireConfig();
    const data = { code: code.trim().toUpperCase(), name: name.trim(), icon: (icon || "").trim() || "📘", hasLab: hasLab !== false };
    if (id) await updateDoc(doc(db, "subjects", id), data);
    else await addDoc(collection(db, "subjects"), { ...data, createdAt: serverTimestamp() });
  },

  async deleteSubject(subject) {
    requireConfig();
    for (const m of await api.materials(subject.id)) await api.deleteMaterial(m);
    await deleteDoc(doc(db, "subjects", subject.id));
  },

  async addMaterial({ subject, category, file, onProgress }) {
    requireConfig();
    const error = validateFile(file, category);
    if (error) throw new Error(error);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const materialRef = doc(collection(db, "materials"));
    const version = Date.now().toString();
    try {
      const chunkCount = await writeChunks(materialRef.id, version, bytes, onProgress);
      await setDoc(materialRef, {
        subjectId: subject.id, subjectCode: subject.code, subjectName: subject.name, category,
        ...fileFields(file), version, chunkCount, uploadedAt: serverTimestamp(),
      });
    } catch (err) {
      await deleteChunks(materialRef.id).catch(() => {});
      throw err;
    }
  },

  // Saves the order of files in one category: the first file in the list gets sortOrder 0, and so on.
  async saveFileOrder(list) {
    requireConfig();
    const batch = writeBatch(db);
    list.forEach((m, i) => batch.update(doc(db, "materials", m.id), { sortOrder: i }));
    await batch.commit();
  },

  async replaceMaterial({ material, file, onProgress }) {
    requireConfig();
    const error = validateFile(file, material.category);
    if (error) throw new Error(error);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const version = Date.now().toString();
    const chunkCount = await writeChunks(material.id, version, bytes, onProgress);
    await updateDoc(doc(db, "materials", material.id), { ...fileFields(file), version, chunkCount, uploadedAt: serverTimestamp() });
    await deleteChunks(material.id, version);
  },

  async deleteMaterial(material) {
    requireConfig();
    await deleteChunks(material.id);
    await deleteDoc(doc(db, "materials", material.id));
  },

  // Loads a free browser helper script once (used only when a Word or Excel file is previewed).
  loadScript(src) {
    if (!scriptCache[src]) {
      scriptCache[src] = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = resolve;
        s.onerror = () => {
          delete scriptCache[src];
          reject(new Error("Could not load the preview tool. Check your internet connection and try again."));
        };
        document.head.appendChild(s);
      });
    }
    return scriptCache[src];
  },

  // Converts a .docx or .xlsx into a readable HTML page. Returns null for other types.
  async officeHtml(material, blob) {
    const name = material.fileName.toLowerCase();
    const bytes = await blob.arrayBuffer();
    let body;
    if (name.endsWith(".docx")) {
      await api.loadScript("https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js");
      body = (await window.mammoth.convertToHtml({ arrayBuffer: bytes })).value;
    } else if (name.endsWith(".xlsx")) {
      await api.loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js");
      const wb = window.XLSX.read(bytes, { type: "array" });
      body = wb.SheetNames
        .map((sheetName) => `<h2>${esc(sheetName)}</h2>` + window.XLSX.utils.sheet_to_html(wb.Sheets[sheetName]))
        .join("");
    } else {
      return null;
    }
    const page = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(material.fileName)}</title>` +
      `<style>body{font-family:system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;line-height:1.5}` +
      `table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #ccc;padding:4px 8px}img{max-width:100%}</style>` +
      `</head><body>${body}</body></html>`;
    return new Blob([page], { type: "text/html" });
  },

  // Opens a PDF, image, Word (.docx) or Excel (.xlsx) file in a browser tab.
  async openMaterial(id, win) {
    requireConfig();
    const snap = await getDoc(doc(db, "materials", id));
    if (!snap.exists()) throw new Error("This file no longer exists.");
    const material = { ...snap.data(), id };
    const blob = await readFile(material);
    let previewBlob = blob;
    if (blob.type !== "application/pdf" && !blob.type.startsWith("image/")) {
      previewBlob = await api.officeHtml(material, blob);
      if (!previewBlob) {
        throw new Error("Preview is not available for this file type. Use Download instead.");
      }
    }
    const url = URL.createObjectURL(previewBlob);
    win.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  },

  async downloadMaterial(id) {
    requireConfig();
    const snap = await getDoc(doc(db, "materials", id));
    if (!snap.exists()) throw new Error("This file no longer exists.");
    const material = { ...snap.data(), id };
    const blob = await readFile(material);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = material.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },

  async saveTimetable({ id, day, subjectCode, subjectName, labTiming }) {
    requireConfig();
    if (!DAYS.includes(day)) throw new Error("Choose a day from Monday to Friday.");
    const data = { day, subjectCode: subjectCode.trim().toUpperCase(), subjectName: subjectName.trim(), labTiming: labTiming.trim() };
    if (id) await updateDoc(doc(db, "timetable", id), data);
    else await addDoc(collection(db, "timetable"), { ...data, createdAt: serverTimestamp() });
  },

  async deleteTimetable(id) {
    requireConfig();
    await deleteDoc(doc(db, "timetable", id));
  },

  // The whole-semester timetable file (one file for all subjects).
  async timetableFile() {
    if (!CONFIGURED) return null;
    const snap = await getDoc(doc(db, "materials", TIMETABLE_DOC_ID));
    if (!snap.exists()) return null;
    const data = snap.data();
    return { ...data, id: TIMETABLE_DOC_ID, uploadedAt: data.uploadedAt?.toDate?.() ?? null };
  },

  async uploadTimetableFile({ file, onProgress }) {
    requireConfig();
    const error = validateFile(file, "timetable");
    if (error) throw new Error(error);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const version = Date.now().toString();
    const chunkCount = await writeChunks(TIMETABLE_DOC_ID, version, bytes, onProgress);
    await setDoc(doc(db, "materials", TIMETABLE_DOC_ID), {
      subjectId: "timetable", subjectCode: "", subjectName: "Semester timetable", category: "timetable",
      ...fileFields(file), version, chunkCount, uploadedAt: serverTimestamp(),
    });
    await deleteChunks(TIMETABLE_DOC_ID, version);
  },

  async deleteTimetableFile() {
    requireConfig();
    await deleteChunks(TIMETABLE_DOC_ID);
    await deleteDoc(doc(db, "materials", TIMETABLE_DOC_ID));
  },

  // The academic calendar file (one file for the whole semester).
  async calendarFile() {
    if (!CONFIGURED) return null;
    const snap = await getDoc(doc(db, "materials", CALENDAR_DOC_ID));
    if (!snap.exists()) return null;
    const data = snap.data();
    return { ...data, id: CALENDAR_DOC_ID, uploadedAt: data.uploadedAt?.toDate?.() ?? null };
  },

  async uploadCalendarFile({ file, onProgress }) {
    requireConfig();
    const error = validateFile(file, "calendar");
    if (error) throw new Error(error);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const version = Date.now().toString();
    const chunkCount = await writeChunks(CALENDAR_DOC_ID, version, bytes, onProgress);
    await setDoc(doc(db, "materials", CALENDAR_DOC_ID), {
      subjectId: "calendar", subjectCode: "", subjectName: "Academic calendar", category: "calendar",
      ...fileFields(file), version, chunkCount, uploadedAt: serverTimestamp(),
    });
    await deleteChunks(CALENDAR_DOC_ID, version);
  },

  async deleteCalendarFile() {
    requireConfig();
    await deleteChunks(CALENDAR_DOC_ID);
    await deleteDoc(doc(db, "materials", CALENDAR_DOC_ID));
  },

  async addAnnouncement({ title, body }) {
    requireConfig();
    await addDoc(collection(db, "announcements"), { title: title.trim(), body: body.trim(), createdAt: serverTimestamp() });
  },

  async deleteAnnouncement(id) {
    requireConfig();
    await deleteDoc(doc(db, "announcements", id));
  },

  async links() {
    if (!CONFIGURED) return [];
    return mapDocs(await getDocs(collection(db, "links"))).sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
  },

  async saveLink({ id, title, url, note }) {
    requireConfig();
    const data = { title: title.trim(), url: url.trim(), note: (note || "").trim() };
    if (id) await updateDoc(doc(db, "links", id), data);
    else await addDoc(collection(db, "links"), { ...data, createdAt: serverTimestamp() });
  },

  async deleteLink(id) {
    requireConfig();
    await deleteDoc(doc(db, "links", id));
  },

  // Writes the sample subjects, timetable and announcement into an EMPTY database.
  async seed() {
    requireConfig();
    const existing = await getDocs(collection(db, "subjects"));
    if (!existing.empty) throw new Error("Subjects already exist, so sample data was not added.");
    const batch = writeBatch(db);
    demo.subjects.forEach(({ code, name, icon }) => batch.set(doc(collection(db, "subjects")), { code, name, icon, createdAt: serverTimestamp() }));
    demo.timetable.forEach(({ day, subjectCode, subjectName, labTiming }) =>
      batch.set(doc(collection(db, "timetable")), { day, subjectCode, subjectName, labTiming, createdAt: serverTimestamp() }));
    demo.announcements.forEach(({ title, body }) => batch.set(doc(collection(db, "announcements")), { title, body, createdAt: serverTimestamp() }));
    await batch.commit();
  },
};

/* ---------- 6. Shared view pieces ---------- */

const state = {
  authReady: !CONFIGURED,
  isAdmin: false,
  adminTab: "subjects",
  editSubjectId: null,
  editRowId: null,
  fileSubjectId: null,
  files: [],
};

function materialRow(m, showSubject = false) {
  const kind = /PPT/i.test(m.fileType || "") ? "ppt" : /DOC|XLS/i.test(m.fileType || "") ? "doc" : "pdf";
  const link = `<div class="row-actions">
      <button class="btn small ghost" data-action="view" data-id="${esc(m.id)}">View</button>
      <button class="btn small primary" data-action="download" data-id="${esc(m.id)}">Download</button>
    </div>`;
  return `
    <li class="material-row">
      <span class="file-icon ${kind}">${esc(m.fileType || "FILE")}</span>
      <div class="material-info">
        <strong title="${esc(m.fileName)}">${esc(m.fileName)}</strong>
        <small>${showSubject && m.subjectName ? esc(m.subjectName) + " · " : ""}${esc(m.fileType)}${m.fileSize ? " · " + fmtSize(m.fileSize) : ""} · Uploaded ${fmtDate(m.uploadedAt)}</small>
      </div>
      ${link}
    </li>`;
}

function showView(name) {
  ["home", "subject", "login", "admin"].forEach((v) => ($("#view-" + v).hidden = v !== name));
}

/* ---------- 7. Public home page ---------- */

function renderSubjects(list) {
  $("#subjects-grid").innerHTML = list.length
    ? list.map((s) => `
        <a class="card subject-card" href="#subject/${esc(s.id)}" aria-label="${esc(s.code)} ${esc(s.name)}: view PPTs and PDFs">
          <span class="subject-icon" aria-hidden="true">${esc(s.icon || "📘")}</span>
          <span class="subject-code">${esc(s.code)}</span>
          <h3>${esc(s.name)}</h3>
          <span class="btn small primary">View PPTs, PDFs &amp; Docs →</span>
        </a>`).join("")
    : `<div class="state"><h4>No subjects yet</h4><p>The admin has not added any subjects yet.</p></div>`;
}

function renderAnnouncements(list) {
  $("#announcements-list").innerHTML = list.length
    ? list.slice(0, 6).map((a) => `
        <article class="card announcement">
          <span class="announcement-date">${fmtDate(a.createdAt)}</span>
          <h3>${esc(a.title)}</h3>
          ${a.body ? `<p>${esc(a.body)}</p>` : ""}
        </article>`).join("")
    : `<div class="state"><h4>No announcements</h4><p>Recent updates will show up here.</p></div>`;
}

function renderLinks(list) {
  $("#links-list").innerHTML = list.length
    ? `<div class="link-grid">${list.map((l) => `
        <a class="card link-card" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">
          <strong>${esc(l.title)}</strong>
          ${l.note ? `<small>${esc(l.note)}</small>` : ""}
          <span class="link-open">Open link →</span>
        </a>`).join("")}</div>`
    : `<div class="state"><h4>No links yet</h4><p>Useful faculty and college links will appear here.</p></div>`;
}

function renderTimetableFile(file) {
  $("#timetable-file").innerHTML = file
    ? `<div class="card timetable-file">
         <div class="material-info">
           <strong>Full semester timetable</strong>
           <small>${esc(file.fileName)} · ${fmtSize(file.fileSize)} · Updated ${fmtDate(file.uploadedAt)}</small>
         </div>
         <div class="row-actions">
           <button class="btn small ghost" data-action="view" data-id="${TIMETABLE_DOC_ID}">View</button>
           <button class="btn small primary" data-action="download" data-id="${TIMETABLE_DOC_ID}">Download</button>
         </div>
       </div>`
    : "";
}

function renderCalendarFile(file) {
  $("#calendar-file").innerHTML = file
    ? `<div class="card timetable-file">
         <div class="material-info">
           <strong>Academic calendar</strong>
           <small>${esc(file.fileName)} · ${fmtSize(file.fileSize)} · Updated ${fmtDate(file.uploadedAt)}</small>
         </div>
         <div class="row-actions">
           <button class="btn small ghost" data-action="view" data-id="${CALENDAR_DOC_ID}">View</button>
           <button class="btn small primary" data-action="download" data-id="${CALENDAR_DOC_ID}">Download</button>
         </div>
       </div>`
    : `<div class="state"><h4>No academic calendar yet</h4><p>The calendar will appear here once uploaded.</p></div>`;
}

function renderRecent(list) {
  $("#recent-list").innerHTML = list.length
    ? `<ul class="material-list">${list.map((m) => materialRow(m, true)).join("")}</ul>`
    : `<div class="state"><h4>No files uploaded yet</h4><p>Files uploaded in the last 24 hours will appear here.</p></div>`;
}

async function loadHome() {
  const jobs = [
    ["#subjects-grid", () => api.subjects(), renderSubjects],
    ["#announcements-list", () => api.announcements(), renderAnnouncements],
    ["#links-list", () => api.links(), renderLinks],
    ["#timetable-file", () => api.timetableFile(), renderTimetableFile],
    ["#calendar-file", () => api.calendarFile(), renderCalendarFile],
    ["#recent-list", () => api.materials().then((m) => m.filter((x) => timeOf(x.uploadedAt) >= Date.now() - RECENT_WINDOW_MS).slice(0, 10)), renderRecent],
  ];
  await Promise.all(jobs.map(async ([selector, load, render]) => {
    const el = $(selector);
    if (!["timetable-file", "calendar-file"].includes(el.id)) el.innerHTML = `<div class="state">Loading…</div>`;
    try {
      render(await load());
    } catch (err) {
      el.innerHTML = `<div class="state error">${esc(err.message)}</div>`;
    }
  }));
}

/* ---------- 8. Subject page ---------- */

async function renderSubject(id) {
  showView("subject");
  const view = $("#subject-view");
  view.innerHTML = `<div class="container page"><div class="state">Loading…</div></div>`;
  try {
    const subject = (await api.subjects()).find((s) => s.id === id);
    if (!subject) {
      view.innerHTML = `<div class="container page"><div class="state"><h4>Subject not found</h4><a class="btn primary small" href="#subjects">Back to subjects</a></div></div>`;
      return;
    }
    const files = await api.materials(id);
    view.innerHTML = `
      <section class="subject-hero">
        <div class="container">
          <a class="back-link" href="#subjects">← Back</a>
          <div class="subject-hero-main">
            <span class="subject-icon large" aria-hidden="true">${esc(subject.icon || "📘")}</span>
            <div>
              <span class="subject-code light">${esc(subject.code)}</span>
              <h1>${esc(subject.name)}</h1>
              <p>${files.length} file(s)</p>
            </div>
          </div>
        </div>
      </section>
      <section class="section">
        <div class="container">
          ${CATEGORIES.filter((c) => c.key !== "lab" || subject.hasLab !== false).map((c) => {
            const list = orderFiles(files).filter((f) => f.category === c.key);
            return `
              <div class="card material-group">
                <div class="material-group-head">
                  <h2>${c.icon} ${c.label}</h2>
                  <small>${c.hint}</small>
                </div>
                ${list.length
                  ? `<ul class="material-list">${list.map((m) => materialRow(m)).join("")}</ul>`
                  : `<p class="muted">Nothing uploaded in this category yet.</p>`}
              </div>`;
          }).join("")}
        </div>
      </section>`;
  } catch (err) {
    view.innerHTML = `<div class="container page"><div class="state error">${esc(err.message)}</div></div>`;
  }
}

/* ---------- 9. Admin login ---------- */

function showLogin() {
  showView("login");
  $("#login-notice").hidden = CONFIGURED;
}

/* ---------- 10. Admin dashboard ---------- */

function renderAdminShell() {
  const tabs = [["subjects", "Subjects"], ["files", "Files (PPT / PDF / Docs)"], ["timetable", "Timetable"], ["calendar", "Academic Calendar"], ["announcements", "Announcements"], ["links", "Links"]];
  $("#admin-view").innerHTML = `
    <div class="container admin-page">
      <div class="admin-head">
        <div>
          <h1>Admin Dashboard</h1>
          <p class="muted">Signed in as ${esc(auth.currentUser?.email || "")}</p>
        </div>
        <button class="btn small ghost" data-action="logout">Log out</button>
      </div>
      <div class="tabs" role="tablist">
        ${tabs.map(([key, label]) => `<button class="tab ${state.adminTab === key ? "active" : ""}" data-action="tab" data-tab="${key}">${label}</button>`).join("")}
      </div>
      <div class="card admin-panel" id="admin-panel"><div class="state">Loading…</div></div>
    </div>`;
  showView("admin");
  const panels = { subjects: renderAdminSubjects, files: renderAdminFiles, timetable: renderAdminTimetable, calendar: renderAdminCalendar, announcements: renderAdminAnnouncements, links: renderAdminLinks };
  panels[state.adminTab]();
}

const refreshAdmin = () => renderAdminShell();

async function renderAdminSubjects() {
  const list = await api.subjects();
  const edit = list.find((s) => s.id === state.editSubjectId) || {};
  $("#admin-panel").innerHTML = `
    <h2>Subjects</h2>
    <p class="muted">Add subjects and edit their names and codes. Each subject gets its own page for students.</p>
    <form id="form-subject" class="card-inset form-row">
      <input type="hidden" name="recordId" value="${esc(edit.id || "")}" />
      <label><span>Subject code</span><input name="code" required maxlength="20" value="${esc(edit.code || "")}" placeholder="SUB-101" /></label>
      <label class="grow"><span>Subject name</span><input name="name" required maxlength="120" value="${esc(edit.name || "")}" /></label>
      <label class="icon-field"><span>Icon</span><input name="icon" maxlength="4" value="${esc(edit.icon || "")}" placeholder="🧠" /></label>
      <label class="check-field"><input type="checkbox" name="hasLab" ${edit.hasLab !== false ? "checked" : ""} /> <span>Has a lab (show Lab Materials)</span></label>
      <div class="form-actions">
        <button class="btn primary small" type="submit">${edit.id ? "Save changes" : "Add subject"}</button>
        ${edit.id ? `<button type="button" class="btn ghost small" data-action="cancel-subject">Cancel edit</button>` : ""}
      </div>
    </form>
    ${list.length
      ? `<ul class="admin-list">${list.map((s) => `
          <li class="admin-item">
            <span class="subject-icon small">${esc(s.icon || "📘")}</span>
            <div class="material-info"><strong>${esc(s.code)}</strong><small>${esc(s.name)}</small></div>
            <div class="row-actions">
              <button class="btn small ghost" data-action="edit-subject" data-id="${esc(s.id)}">Edit</button>
              <button class="btn small danger" data-action="delete-subject" data-id="${esc(s.id)}">Delete</button>
            </div>
          </li>`).join("")}</ul>`
      : `<div class="state"><h4>No subjects yet</h4><button class="btn primary small" data-action="seed">Add sample subjects &amp; timetable</button></div>`}`;
}

// Files with a saved position come first, in that order. Files without one follow, oldest first,
// so a newly uploaded file always lands at the bottom of its category.
function orderFiles(list) {
  return [...list].sort((a, b) => (a.sortOrder ?? 1e9) - (b.sortOrder ?? 1e9) || timeOf(a.uploadedAt) - timeOf(b.uploadedAt));
}

async function renderAdminFiles() {
  const subjects = await api.subjects();
  if (!subjects.length) {
    $("#admin-panel").innerHTML = `<div class="state"><h4>Add a subject first</h4><p>Files belong to a subject. Create one in the Subjects tab.</p></div>`;
    return;
  }
  const sid = subjects.some((s) => s.id === state.fileSubjectId) ? state.fileSubjectId : subjects[0].id;
  state.fileSubjectId = sid;
  const subject = subjects.find((s) => s.id === sid);
  state.files = await api.materials(sid);

  $("#admin-panel").innerHTML = `
    <h2>Files (PPT / PDF / Docs)</h2>
    <p class="muted">Upload, replace or delete files. Maximum size 20 MB. Types are checked before upload.</p>
    <form id="form-upload" class="card-inset">
      <div class="form-row">
        <label>
          <span>Subject</span>
          <select name="subject" id="file-subject">
            ${subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === sid ? "selected" : ""}>${esc(s.code)} - ${esc(s.name)}</option>`).join("")}
          </select>
        </label>
        <label>
          <span>Category</span>
          <select name="category">${CATEGORIES.map((c) => `<option value="${c.key}">${c.label}</option>`).join("")}</select>
        </label>
        <label class="grow"><span>Add files (tap again to add more)</span><input id="upload-picker" type="file" multiple accept="application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx" /></label>
      </div>
      <div id="pending-list"></div>
      <div class="progress" id="upload-progress" hidden><span></span></div>
      <p class="muted" id="upload-status"></p>
      <div class="form-actions"><button class="btn primary small" type="submit">Upload all selected files</button></div>
    </form>
    <h3>Files for ${esc(subject.code)}</h3>
    ${CATEGORIES.map((c) => {
      const list = orderFiles(state.files).filter((f) => f.category === c.key);
      return `
        <div class="admin-group">
          <h4>${c.icon} ${c.label} <span class="count">${list.length}</span></h4>
          ${list.length
            ? `<p class="muted drag-hint">Press and hold the ☰ handle, then drag a file up or down to change its order.</p>
              <ul class="admin-list sortable" data-category="${c.key}">${list.map((m) => `
                <li class="admin-item" data-id="${esc(m.id)}">
                  <span class="drag-handle" title="Drag to reorder" aria-label="Drag to reorder">☰</span>
                  <div class="material-info">
                    <strong>${esc(m.fileName)}</strong>
                    <small>${esc(m.fileType)} · ${fmtSize(m.fileSize)} · ${fmtDate(m.uploadedAt)}</small>
                  </div>
                  <div class="row-actions">
                    <button class="btn small ghost" data-action="view" data-id="${esc(m.id)}">View</button>
                    <button class="btn small ghost" data-action="download" data-id="${esc(m.id)}">Download</button>
                    <label class="btn small ghost file-replace">Replace
                      <input type="file" hidden data-replace="${esc(m.id)}" accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx" />
                    </label>
                    <button class="btn small danger" data-action="delete-file" data-id="${esc(m.id)}">Delete</button>
                  </div>
                </li>`).join("")}</ul>`
            : `<p class="muted">None uploaded yet.</p>`}
        </div>`;
    }).join("")}`;
  renderPending();
}

// Drag-to-reorder for the admin file lists. Works with a mouse and with a finger on a phone.
// Stops the phone's long-press menu (copy / select text) from cancelling a drag on the handle.
document.addEventListener("contextmenu", (event) => {
  if (event.target.closest(".drag-handle")) event.preventDefault();
});

// The dragged row follows the finger; a dashed gap (the placeholder) shows where it will land.
let dragState = null;

document.addEventListener("pointerdown", (event) => {
  const handle = event.target.closest(".drag-handle");
  if (!handle || dragState) return;
  const li = handle.closest("li[data-id]");
  if (!li) return;
  const ul = li.parentElement;
  const rect = li.getBoundingClientRect();
  const placeholder = document.createElement("li");
  placeholder.className = "drop-slot";
  placeholder.style.height = `${rect.height}px`;
  ul.insertBefore(placeholder, li.nextSibling);
  dragState = { li, ul, placeholder, category: ul.dataset.category, startY: event.clientY, pointerId: event.pointerId };
  li.classList.add("dragging");
  handle.setPointerCapture?.(event.pointerId);
  event.preventDefault();
});

document.addEventListener("pointermove", (event) => {
  if (!dragState) return;
  const { li, ul, placeholder } = dragState;
  li.style.transform = `translateY(${event.clientY - dragState.startY}px)`;

  // Scroll the page when the finger is near the top or bottom of the screen.
  if (event.clientY < 90) window.scrollBy(0, -14);
  else if (event.clientY > window.innerHeight - 90) window.scrollBy(0, 14);

  // Find the first row whose middle is below the finger; the placeholder goes just above it.
  const rows = [...ul.children].filter((el) => el !== li && el !== placeholder);
  const beforeRow = rows.find((el) => {
    const r = el.getBoundingClientRect();
    return event.clientY < r.top + r.height / 2;
  });
  if (beforeRow) {
    if (placeholder.nextElementSibling !== beforeRow) ul.insertBefore(placeholder, beforeRow);
  } else if (ul.lastElementChild !== placeholder) {
    ul.appendChild(placeholder);
  }
});

async function finishDrag() {
  if (!dragState) return;
  const { li, ul, placeholder, category } = dragState;
  dragState = null;
  ul.insertBefore(li, placeholder);
  placeholder.remove();
  li.classList.remove("dragging");
  li.style.transform = "";
  const ids = [...ul.querySelectorAll("li[data-id]")].map((el) => el.dataset.id);
  const current = orderFiles(state.files).filter((f) => f.category === category);
  const ordered = ids.map((id) => current.find((f) => f.id === id)).filter(Boolean);
  if (ordered.length !== current.length || ordered.every((f, i) => f.id === current[i].id)) return;
  try {
    await api.saveFileOrder(ordered);
    toast("Order saved.");
  } catch (err) {
    toast(err.message || "Could not save the order.", "error");
  }
  refreshAdmin();
}
document.addEventListener("pointerup", finishDrag);
document.addEventListener("pointercancel", finishDrag);

// Files picked for upload but not yet sent. Picking again adds to this list.
function renderPending() {
  const el = $("#pending-list");
  if (!el) return;
  const files = state.pendingFiles || [];
  el.innerHTML = files.length
    ? `<ul class="admin-list">${files.map((f, i) => `
        <li class="admin-item">
          <div class="material-info"><strong>${esc(f.name)}</strong><small>${fmtSize(f.size)} · ready to upload</small></div>
          <div class="row-actions"><button type="button" class="btn small danger" data-action="remove-pending" data-index="${i}">Remove</button></div>
        </li>`).join("")}</ul>`
    : `<p class="muted">No files selected yet.</p>`;
}

async function renderAdminCalendar() {
  const file = await api.calendarFile();
  const fileBlock = file
    ? `<div class="admin-item">
         <div class="material-info"><strong>${esc(file.fileName)}</strong><small>${fmtSize(file.fileSize)} · Uploaded ${fmtDate(file.uploadedAt)}</small></div>
         <div class="row-actions">
           <button class="btn small ghost" data-action="view" data-id="${CALENDAR_DOC_ID}">View</button>
           <button class="btn small ghost" data-action="download" data-id="${CALENDAR_DOC_ID}">Download</button>
           <button class="btn small danger" data-action="delete-calendar-file">Delete</button>
         </div>
       </div>`
    : `<p class="muted">No academic calendar uploaded yet.</p>`;
  $("#admin-panel").innerHTML = `
    <h2>Academic Calendar</h2>
    <p class="muted">Upload the academic calendar as one file (PDF, PNG or JPG). It appears in the Academic Calendar section of the homepage.</p>
    ${fileBlock}
    <form id="form-calendar-file" class="card-inset form-row">
      <label class="grow"><span>${file ? "Replace with" : "Choose file"}</span><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required /></label>
      <div class="form-actions"><button class="btn primary small" type="submit">${file ? "Replace file" : "Upload file"}</button></div>
    </form>`;
}

async function renderAdminTimetable() {
  const [subjects, rows, file] = await Promise.all([api.subjects(), api.timetable(), api.timetableFile()]);
  const edit = rows.find((r) => r.id === state.editRowId) || {};
  const fileBlock = file
    ? `<div class="admin-item">
         <div class="material-info"><strong>${esc(file.fileName)}</strong><small>${fmtSize(file.fileSize)} · Uploaded ${fmtDate(file.uploadedAt)}</small></div>
         <div class="row-actions">
           <button class="btn small ghost" data-action="view" data-id="${TIMETABLE_DOC_ID}">View</button>
           <button class="btn small ghost" data-action="download" data-id="${TIMETABLE_DOC_ID}">Download</button>
           <button class="btn small danger" data-action="delete-timetable-file">Delete</button>
         </div>
       </div>`
    : `<p class="muted">No timetable file uploaded yet.</p>`;
  $("#admin-panel").innerHTML = `
    <h2>Timetable</h2>
    <p class="muted">Upload the whole semester timetable as one file (PDF, PNG or JPG). It appears above the weekly table on the homepage.</p>
    ${fileBlock}
    <form id="form-timetable-file" class="card-inset form-row">
      <label class="grow"><span>${file ? "Replace with" : "Choose file"}</span><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required /></label>
      <div class="form-actions"><button class="btn primary small" type="submit">${file ? "Replace file" : "Upload file"}</button></div>
    </form>
    <h3>Weekly lab table</h3>
    <p class="muted">Add, edit or remove weekly lab slots shown on the homepage.</p>
    <form id="form-timetable" class="card-inset form-row">
      <input type="hidden" name="recordId" value="${esc(edit.id || "")}" />
      <label><span>Day</span>
        <select name="day">${DAYS.map((d) => `<option ${edit.day === d ? "selected" : ""}>${d}</option>`).join("")}</select>
      </label>
      <label class="grow"><span>Subject</span>
        <select name="subject">
          <option value="">Select a subject</option>
          ${subjects.map((s) => `<option value="${esc(s.id)}" ${s.code === edit.subjectCode ? "selected" : ""}>${esc(s.code)} - ${esc(s.name)}</option>`).join("")}
        </select>
      </label>
      <label class="grow"><span>Lab timing</span>
        <input name="labTiming" required maxlength="60" value="${esc(edit.labTiming || "")}" placeholder="10:00 AM - 12:00 PM" />
      </label>
      <div class="form-actions">
        <button class="btn primary small" type="submit">${edit.id ? "Save row" : "Add row"}</button>
        ${edit.id ? `<button type="button" class="btn ghost small" data-action="cancel-row">Cancel edit</button>` : ""}
      </div>
    </form>
    ${rows.length
      ? `<div class="table-wrap"><table class="admin-table">
          <thead><tr><th>Day</th><th>Code</th><th>Subject</th><th>Lab timing</th><th></th></tr></thead>
          <tbody>${rows.map((r) => `
            <tr>
              <td>${esc(r.day)}</td><td>${esc(r.subjectCode)}</td><td>${esc(r.subjectName)}</td><td>${esc(r.labTiming)}</td>
              <td class="row-actions">
                <button class="btn small ghost" data-action="edit-row" data-id="${esc(r.id)}">Edit</button>
                <button class="btn small danger" data-action="delete-row" data-id="${esc(r.id)}">Delete</button>
              </td>
            </tr>`).join("")}</tbody>
        </table></div>`
      : `<p class="muted">No timetable rows yet.</p>`}`;
}

async function renderAdminAnnouncements() {
  const list = await api.announcements();
  $("#admin-panel").innerHTML = `
    <h2>Announcements</h2>
    <p class="muted">Publish or remove updates shown on the homepage. Nothing is posted automatically; add an announcement here only when you want students to see it.</p>
    <form id="form-announce" class="card-inset form">
      <label><span>Title</span><input name="title" required maxlength="150" /></label>
      <label><span>Details (optional)</span><textarea name="body" rows="3" maxlength="2000"></textarea></label>
      <div class="form-actions"><button class="btn primary small" type="submit">Publish announcement</button></div>
    </form>
    ${list.length
      ? `<ul class="admin-list">${list.map((a) => `
          <li class="admin-item">
            <div class="material-info"><strong>${esc(a.title)}</strong><small>${fmtDate(a.createdAt)}${a.body ? " · " + esc(a.body) : ""}</small></div>
            <div class="row-actions"><button class="btn small danger" data-action="delete-announcement" data-id="${esc(a.id)}">Delete</button></div>
          </li>`).join("")}</ul>`
      : `<p class="muted">No announcements yet.</p>`}`;
}

async function renderAdminLinks() {
  const list = await api.links();
  const edit = list.find((l) => l.id === state.editLinkId) || {};
  $("#admin-panel").innerHTML = `
    <h2>Links</h2>
    <p class="muted">Add faculty, college or useful website links. They appear in the Links section of the homepage. Links must start with https://</p>
    <form id="form-link" class="card-inset form">
      <input type="hidden" name="recordId" value="${esc(edit.id || "")}" />
      <label><span>Title</span><input name="title" required maxlength="120" value="${esc(edit.title || "")}" placeholder="e.g. Amrita Ummah / Faculty profile" /></label>
      <label><span>Web address (URL)</span><input name="url" type="url" required maxlength="500" value="${esc(edit.url || "")}" placeholder="https://..." /></label>
      <label><span>Short note (optional)</span><input name="note" maxlength="200" value="${esc(edit.note || "")}" /></label>
      <div class="form-actions">
        <button class="btn primary small" type="submit">${edit.id ? "Save changes" : "Add link"}</button>
        ${edit.id ? `<button type="button" class="btn ghost small" data-action="cancel-link">Cancel edit</button>` : ""}
      </div>
    </form>
    ${list.length
      ? `<ul class="admin-list">${list.map((l) => `
          <li class="admin-item">
            <div class="material-info"><strong>${esc(l.title)}</strong><small>${esc(l.url)}${l.note ? " · " + esc(l.note) : ""}</small></div>
            <div class="row-actions">
              <button class="btn small ghost" data-action="edit-link" data-id="${esc(l.id)}">Edit</button>
              <button class="btn small danger" data-action="delete-link" data-id="${esc(l.id)}">Delete</button>
            </div>
          </li>`).join("")}</ul>`
      : `<p class="muted">No links yet.</p>`}`;
}

// Opens every uploaded file, grouped by subject.
async function renderAllMaterials() {
  showView("subject");
  const view = $("#subject-view");
  view.innerHTML = `<div class="container page"><div class="state">Loading…</div></div>`;
  try {
    const [subjects, files] = await Promise.all([api.subjects(), api.materials()]);
    const groups = subjects
      .map((s) => ({ subject: s, list: files.filter((f) => f.subjectId === s.id) }))
      .filter((g) => g.list.length);
    view.innerHTML = `
      <section class="subject-hero">
        <div class="container">
          <a class="back-link" href="#home">← Back</a>
          <div class="subject-hero-main">
            <span class="subject-icon large" aria-hidden="true">📚</span>
            <div>
              <h1>All Materials</h1>
              <p>${files.length} file(s) uploaded across ${groups.length} subject(s)</p>
            </div>
          </div>
        </div>
      </section>
      <section class="section">
        <div class="container">
          ${groups.length
            ? groups.map((g) => `
              <div class="card material-group">
                <div class="material-group-head">
                  <h2>${esc(g.subject.icon || "📘")} ${esc(g.subject.name)}</h2>
                  <small>${esc(g.subject.code)} · ${g.list.length} file(s) · <a href="#subject/${esc(g.subject.id)}">Open subject</a></small>
                </div>
                <ul class="material-list">${g.list.map((m) => materialRow(m)).join("")}</ul>
              </div>`).join("")
            : `<div class="state"><h4>No files uploaded yet</h4><p>Files will appear here once uploaded.</p></div>`}
        </div>
      </section>`;
  } catch (err) {
    view.innerHTML = `<div class="container page"><div class="state error">${esc(err.message)}</div></div>`;
  }
}

/* ---------- 11. Router (hash based) ---------- */

const HOME_SECTIONS = ["home", "subjects", "announcements", "timetable", "calendar", "home-materials", "links", "about"];

// Set when the admin or a subject page is open, so the homepage reloads its data when you come back.
let homeStale = false;

// Where the visitor was on the home page when they left it, so Back can return to the same spot.
let savedHomeScroll = null;

function route() {
  const [page, arg] = (location.hash.replace(/^#/, "") || "home").split("/");

  if (["subject", "admin", "all-materials"].includes(page) && !$("#view-home").hidden) {
    savedHomeScroll = window.scrollY;
  }
  if (page === "subject" || page === "admin") homeStale = true;

  if (page === "subject") return renderSubject(arg);
  if (page === "all-materials") return renderAllMaterials();

  if (page === "admin") {
    if (arg === "login" || !CONFIGURED) return showLogin();
    if (!state.authReady) {
      showView("admin");
      $("#admin-view").innerHTML = `<div class="container page"><div class="state">Checking admin session…</div></div>`;
      return;
    }
    if (!state.isAdmin) return showLogin();
    return renderAdminShell();
  }

  showView("home");
  const reload = homeStale;
  homeStale = false;
  // Going back to Subjects returns to the spot the visitor left; other links start at the section.
  const restoreY = page === "subjects" ? savedHomeScroll : null;
  if (page === "subjects") savedHomeScroll = null;
  const ready = reload ? loadHome() : Promise.resolve();
  if (HOME_SECTIONS.includes(page)) {
    ready.then(() => requestAnimationFrame(() => {
      if (restoreY !== null) {
        window.scrollTo({ top: restoreY, behavior: "instant" });
        return;
      }
      const target = page === "home" ? null : document.getElementById(page);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0 });
    }));
  }
}

/* ---------- 12. Event handling ---------- */

// Buttons with data-action (delegated, so re-rendered content still works).
document.addEventListener("click", async (event) => {
  if (event.target.closest("#toggle-password")) {
    const input = $("#login-password");
    const btn = $("#toggle-password");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.textContent = show ? "Hide" : "View";
    btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    return;
  }
  if (event.target.closest("#forgot-password")) {
    const email = prompt("Enter the admin email address. A password reset link will be sent to it.");
    if (!email) return;
    try {
      requireConfig();
      await sendPasswordResetEmail(auth, email.trim());
      toast("If this email belongs to the admin account, a reset link was sent. Check inbox and spam folder.");
    } catch (err) {
      toast(err.message || "Could not send the reset email.", "error");
    }
    return;
  }
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const { action, id, tab } = btn.dataset;
  try {
    switch (action) {
      case "view": {
        // Open the tab right away (browsers block pop-ups opened after a delay), then fill it in.
        const win = window.open("", "_blank");
        try {
          toast("Opening preview…");
          await api.openMaterial(id, win);
        } catch (err) {
          win?.close();
          throw err;
        }
        break;
      }
      case "download":
        toast("Preparing your download…");
        await api.downloadMaterial(id);
        break;
      case "logout":
        await signOut(auth);
        location.hash = "#home";
        break;
      case "tab":
        state.adminTab = tab;
        renderAdminShell();
        break;
      case "edit-subject":
        state.editSubjectId = id;
        renderAdminShell();
        break;
      case "cancel-subject":
        state.editSubjectId = null;
        renderAdminShell();
        break;
      case "delete-subject": {
        const subject = (await api.subjects()).find((s) => s.id === id);
        if (subject && confirm(`Delete ${subject.code} - ${subject.name}? Its uploaded files will also be deleted. This cannot be undone.`)) {
          await api.deleteSubject(subject);
          toast("Subject deleted.");
          refreshAdmin();
        }
        break;
      }
      case "edit-row":
        state.editRowId = id;
        renderAdminShell();
        break;
      case "cancel-row":
        state.editRowId = null;
        renderAdminShell();
        break;
      case "remove-pending": {
        state.pendingFiles.splice(Number(btn.dataset.index), 1);
        renderPending();
        break;
      }
      case "delete-calendar-file":
        if (confirm("Delete the academic calendar file?")) {
          await api.deleteCalendarFile();
          toast("Academic calendar deleted.");
          refreshAdmin();
        }
        break;
      case "delete-timetable-file":
        if (confirm("Delete the full timetable file?")) {
          await api.deleteTimetableFile();
          toast("Timetable file deleted.");
          refreshAdmin();
        }
        break;
      case "delete-row":
        if (confirm("Remove this timetable row?")) {
          await api.deleteTimetable(id);
          toast("Timetable row removed.");
          refreshAdmin();
        }
        break;
      case "delete-file": {
        const m = state.files.find((f) => f.id === id);
        if (m && confirm(`Delete "${m.fileName}"? This cannot be undone.`)) {
          await api.deleteMaterial(m);
          toast("File deleted.");
          refreshAdmin();
        }
        break;
      }
      case "edit-link":
        state.editLinkId = id;
        refreshAdmin();
        break;
      case "cancel-link":
        state.editLinkId = null;
        refreshAdmin();
        break;
      case "delete-link":
        if (confirm("Delete this link?")) {
          await api.deleteLink(id);
          toast("Link deleted.");
          refreshAdmin();
        }
        break;
      case "delete-announcement":
        if (confirm("Delete this announcement?")) {
          await api.deleteAnnouncement(id);
          toast("Announcement deleted.");
          refreshAdmin();
        }
        break;
      case "seed":
        await api.seed();
        toast("Sample subjects and timetable added. Edit them as needed.");
        refreshAdmin();
        break;
    }
  } catch (err) {
    toast(friendlyError(err), "error");
  }
});

// Forms.
document.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const d = Object.fromEntries(new FormData(form));
  try {
    switch (form.id) {
      case "form-login": {
        requireConfig();
        const cred = await signInWithEmailAndPassword(auth, d.email.trim(), d.password);
        if (cred.user.uid !== ADMIN_UID) {
          await signOut(auth);
          throw new Error("This account is not authorised as the portal admin.");
        }
        location.hash = "#admin";
        break;
      }
      case "form-subject":
        await api.saveSubject({ id: d.recordId || null, code: d.code, name: d.name, icon: d.icon, hasLab: d.hasLab === "on" });
        state.editSubjectId = null;
        toast("Subject saved.");
        refreshAdmin();
        break;
      case "form-upload": {
        const subject = (await api.subjects()).find((s) => s.id === d.subject);
        const files = [...(state.pendingFiles || [])];
        if (!files.length) {
          toast("Choose at least one file first.", "error");
          break;
        }
        const bar = $("#upload-progress");
        const status = $("#upload-status");
        bar.hidden = false;
        let uploaded = 0;
        const failed = [];
        const failures = [];
        for (const [i, file] of files.entries()) {
          status.textContent = `Uploading ${i + 1} of ${files.length}: ${file.name}. Keep this page open until it finishes.`;
          bar.firstElementChild.style.width = "0%";
          try {
            await api.addMaterial({
              subject,
              category: d.category,
              file,
              onProgress: (p) => (bar.firstElementChild.style.width = `${Math.round(p * 100)}%`),
            });
            uploaded++;
          } catch (err) {
            failed.push(file);
            failures.push(`${file.name} (${err.message})`);
          }
        }
        state.fileSubjectId = d.subject;
        state.pendingFiles = failed; // keep only the files that failed, so they can be retried
        bar.hidden = true;
        status.textContent = "";
        if (failures.length) toast(`${uploaded} uploaded. Failed: ${failures.join("; ")}`, "error");
        else toast(`Uploaded ${uploaded} file(s).`);
        refreshAdmin();
        break;
      }
      case "form-timetable": {
        const subject = (await api.subjects()).find((s) => s.id === d.subject);
        if (!subject) throw new Error("Choose a subject.");
        await api.saveTimetable({
          id: d.recordId || null, day: d.day, subjectCode: subject.code, subjectName: subject.name, labTiming: d.labTiming,
        });
        state.editRowId = null;
        toast("Timetable saved.");
        refreshAdmin();
        break;
      }
      case "form-timetable-file": {
        const file = form.elements.file.files[0];
        await api.uploadTimetableFile({ file });
        toast(`Timetable file saved: ${file.name}`);
        refreshAdmin();
        break;
      }
      case "form-calendar-file": {
        const file = form.elements.file.files[0];
        await api.uploadCalendarFile({ file });
        toast(`Academic calendar saved: ${file.name}`);
        refreshAdmin();
        break;
      }
      case "form-link": {
        let parsed;
        try { parsed = new URL(d.url.trim()); } catch { throw new Error("Enter a full web address that starts with https://"); }
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("The link must start with https:// or http://");
        await api.saveLink({ id: d.recordId || null, title: d.title, url: parsed.href, note: d.note || "" });
        state.editLinkId = null;
        toast(d.recordId ? "Link updated." : "Link added.");
        refreshAdmin();
        break;
      }
      case "form-announce":
        await api.addAnnouncement({ title: d.title, body: d.body || "" });
        toast("Announcement published.");
        refreshAdmin();
        break;
    }
  } catch (err) {
    toast(friendlyError(err), "error");
  }
});

// Subject dropdown on the Files tab, and "Replace" file pickers.
document.addEventListener("change", async (event) => {
  const el = event.target;
  if (el.id === "file-subject") {
    state.fileSubjectId = el.value;
    state.pendingFiles = [];
    return renderAdminShell();
  }
  if (el.id === "upload-picker") {
    const picked = Array.from(el.files || []);
    el.value = "";
    const current = state.pendingFiles || [];
    const fresh = picked.filter((f) => !current.some((c) => c.name === f.name && c.size === f.size));
    state.pendingFiles = [...current, ...fresh];
    return renderPending();
  }
  if (el.dataset.replace) {
    const file = el.files[0];
    el.value = "";
    if (!file) return;
    const material = state.files.find((f) => f.id === el.dataset.replace);
    try {
      await api.replaceMaterial({ material, file, onProgress: () => {} });
      toast(`Replaced with ${file.name}.`);
      refreshAdmin();
    } catch (err) {
      toast(friendlyError(err), "error");
    }
  }
});

// Mobile menu.
$("#nav-toggle").addEventListener("click", (e) => {
  const open = e.currentTarget.classList.toggle("is-open");
  $("#site-nav").classList.toggle("open", open);
  e.currentTarget.setAttribute("aria-expanded", String(open));
});
document.querySelectorAll("#site-nav a").forEach((a) =>
  a.addEventListener("click", () => {
    $("#nav-toggle").classList.remove("is-open");
    $("#site-nav").classList.remove("open");
  }),
);

/* ---------- 13. Start ---------- */

$("#demo-banner").hidden = CONFIGURED;

if (CONFIGURED) {
  onAuthStateChanged(auth, (user) => {
    state.isAdmin = Boolean(user && user.uid === ADMIN_UID);
    state.authReady = true;
    if (location.hash.startsWith("#admin")) route();
  });
}

window.addEventListener("hashchange", route);
loadHome();
route();
