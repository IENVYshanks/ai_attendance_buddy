import { getJson, postForm, postJson } from "./api.js";
import {
  formatDateTime,
  getTeacherSession,
  renderCards,
  renderTable,
  requireTeacherSession,
  setActiveNav,
  setStatus,
  syncProtectedLinks,
} from "./shared.js";

setActiveNav("attendance");
const teacher = requireTeacherSession();
syncProtectedLinks();

const subjectLookupForm = document.getElementById("attendance-subject-lookup");
const subjectStatus = document.getElementById("attendance-subject-status");
const predictionForm = document.getElementById("attendance-predict-form");
const predictStatus = document.getElementById("attendance-predict-status");
const saveButton = document.getElementById("attendance-save-button");
const saveStatus = document.getElementById("attendance-save-status");
const recognitionForm = document.getElementById("recognize-form");
const recognitionStatus = document.getElementById("recognize-status");
const subjectSummary = document.getElementById("attendance-subject-summary");
const enrolledGrid = document.getElementById("attendance-enrolled-grid");
const resultsTable = document.getElementById("attendance-results-table");
const recognitionResults = document.getElementById("recognition-results");
const statFaces = document.getElementById("attendance-stat-faces");
const statMatches = document.getElementById("attendance-stat-matches");
const statPresent = document.getElementById("attendance-stat-present");
const statAbsent = document.getElementById("attendance-stat-absent");

let currentSubject = null;
let pendingLogs = [];

function renderSubjectSummary(subject) {
  if (!subject) {
    subjectSummary.innerHTML = `<div class="empty">Load a subject by code before running attendance scans.</div>`;
    return;
  }

  subjectSummary.innerHTML = `
    <div class="kicker">Loaded subject</div>
    <h3>${subject.name}</h3>
    <p class="muted">Code ${subject.subject_code} &middot; Section ${subject.section || "N/A"} &middot; Teacher ${subject.teacher_id ?? "unassigned"}</p>
    <span class="pill info">Local teacher session: ${teacher.name || teacher.username}</span>
  `;
}

async function loadEnrolledStudents(subjectId) {
  const students = await getJson(`/subjects/${subjectId}/students`);
  renderCards(
    enrolledGrid,
    students,
    (student) => `
      <article class="student-card">
        <div class="kicker">Student ${student.student_id}</div>
        <h4>${student.name}</h4>
        <p class="muted">Face profile ${student.face_embeddings ? "available" : "missing"} &middot; Voice profile ${student.voice_embeddings ? "available" : "missing"}</p>
      </article>
    `,
    "No students are enrolled in this subject yet."
  );
}

function renderPrediction(payload) {
  pendingLogs = payload.logs || [];
  statFaces.textContent = String(payload.faces_detected || 0);
  statMatches.textContent = String((payload.matched_student_ids || []).length);
  statPresent.textContent = String((payload.results || []).filter((item) => item.is_present).length);
  statAbsent.textContent = String((payload.results || []).filter((item) => !item.is_present).length);

  renderTable(
    resultsTable,
    [
      { label: "Student ID", key: "student_id" },
      { label: "Name", key: "name" },
      { label: "Status", render: (row) => (row.is_present ? "Present" : "Absent") },
    ],
    payload.results || [],
    "Prediction results will appear here after you upload a classroom image."
  );
}

subjectLookupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const subjectCode = subjectLookupForm.subject_code.value.trim();
  if (!subjectCode) {
    setStatus(subjectStatus, "Enter a subject code.", "error");
    return;
  }

  setStatus(subjectStatus, "Loading subject data...", "info");

  try {
    currentSubject = await getJson(`/subjects/by-code/${encodeURIComponent(subjectCode)}`);
    renderSubjectSummary(currentSubject);
    await loadEnrolledStudents(currentSubject.subject_id);
    pendingLogs = [];
    renderPrediction({ results: [], matched_student_ids: [], faces_detected: 0, logs: [] });
    setStatus(subjectStatus, "Subject loaded successfully.", "success");
  } catch (error) {
    currentSubject = null;
    renderSubjectSummary(null);
    renderCards(enrolledGrid, [], null, "No subject loaded.");
    setStatus(subjectStatus, error.message, "error");
  }
});

predictionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentSubject) {
    setStatus(predictStatus, "Load a subject first.", "error");
    return;
  }

  const image = predictionForm.image.files[0];
  if (!image) {
    setStatus(predictStatus, "Choose a classroom image.", "error");
    return;
  }

  setStatus(predictStatus, "Analyzing faces and building attendance list...", "info");
  const formData = new FormData();
  formData.append("image", image);

  try {
    const payload = await postForm(`/attendance/predict?subject_id=${currentSubject.subject_id}`, formData);
    renderPrediction(payload);
    setStatus(predictStatus, "Prediction completed. Review and save if it looks right.", "success");
  } catch (error) {
    setStatus(predictStatus, error.message, "error");
  }
});

saveButton.addEventListener("click", async () => {
  if (!pendingLogs.length) {
    setStatus(saveStatus, "No pending attendance logs to save.", "error");
    return;
  }

  setStatus(saveStatus, "Saving attendance logs...", "info");
  try {
    const response = await postJson("/attendance", { logs: pendingLogs });
    setStatus(saveStatus, `Saved ${response.length} attendance rows.`, "success");
  } catch (error) {
    setStatus(saveStatus, error.message, "error");
  }
});

recognitionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const image = recognitionForm.image.files[0];
  if (!image) {
    setStatus(recognitionStatus, "Choose a student image first.", "error");
    return;
  }

  setStatus(recognitionStatus, "Checking uploaded face against student profiles...", "info");
  const formData = new FormData();
  formData.append("image", image);

  try {
    const payload = await postForm("/students/recognize", formData);
    renderCards(
      recognitionResults,
      payload.students || [],
      (student) => `
        <article class="result-card">
          <div class="kicker">Matched student</div>
          <h4>${student.name}</h4>
          <p class="muted">Student id ${student.student_id}. Face profile found in the recognition pipeline.</p>
        </article>
      `,
      "No matching student was found for the uploaded face."
    );
    setStatus(
      recognitionStatus,
      `Detected ${payload.faces_detected} face(s) and matched ${payload.matched_student_ids.length} student(s).`,
      "success"
    );
  } catch (error) {
    setStatus(recognitionStatus, error.message, "error");
  }
});

renderSubjectSummary(null);
renderCards(enrolledGrid, [], null, "Load a subject to see enrolled students.");
renderTable(resultsTable, [], [], "Prediction results will appear here after you upload a classroom image.");
renderCards(recognitionResults, [], null, "Upload a single-face image to test recognition.");
document.getElementById("teacher-context").innerHTML = `<span class="pill">Teacher session: ${getTeacherSession().name || getTeacherSession().username}</span>`;
document.getElementById("attendance-now").textContent = formatDateTime(new Date().toISOString());
