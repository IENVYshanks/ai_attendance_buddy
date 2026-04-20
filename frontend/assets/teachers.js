import { getJson, postJson } from "./api.js";
import {
  clearState,
  formatDateTime,
  loadState,
  requireTeacherSession,
  renderCards,
  renderTable,
  saveState,
  setActiveNav,
  setStatus,
  summarizeAttendance,
  syncProtectedLinks,
} from "./shared.js";

setActiveNav("teachers");
requireTeacherSession();
syncProtectedLinks();

const teacherKey = "aab_teacher";
const registerForm = document.getElementById("teacher-register-form");
const loginForm = document.getElementById("teacher-login-form");
const subjectForm = document.getElementById("subject-create-form");
const registerStatus = document.getElementById("teacher-register-status");
const loginStatus = document.getElementById("teacher-login-status");
const subjectStatus = document.getElementById("subject-create-status");
const sessionBadge = document.getElementById("teacher-session-badge");
const logoutButton = document.getElementById("teacher-logout");
const subjectGrid = document.getElementById("teacher-subject-grid");
const attendanceTable = document.getElementById("teacher-attendance-table");
const statSubjects = document.getElementById("teacher-stat-subjects");
const statStudents = document.getElementById("teacher-stat-students");
const statPresent = document.getElementById("teacher-stat-present");
const statRecords = document.getElementById("teacher-stat-records");

function getTeacher() {
  return loadState(teacherKey);
}

function updateSessionUI() {
  const teacher = getTeacher();
  sessionBadge.innerHTML = teacher
    ? `<span class="pill">Signed in as ${teacher.name || teacher.username}</span>`
    : `<span class="pill warn">No teacher session</span>`;
}

function renderTeacherStats(subjects, records) {
  const totalStudents = subjects.reduce((sum, item) => sum + Number(item.total_students || 0), 0);
  const attendance = summarizeAttendance(records);
  statSubjects.textContent = String(subjects.length);
  statStudents.textContent = String(totalStudents);
  statPresent.textContent = String(attendance.present);
  statRecords.textContent = String(attendance.total);
}

function renderTeacherSubjects(subjects) {
  renderCards(
    subjectGrid,
    subjects,
    (subject) => `
      <article class="subject-card">
        <div class="kicker">${subject.subject_code}</div>
        <h4>${subject.name}</h4>
        <p class="muted">Section ${subject.section || "N/A"} &middot; Teacher ${subject.teacher_id}</p>
        <div class="action-row">
          <span class="pill info">${subject.total_students} students</span>
          <span class="pill warn">${subject.total_classes} sessions</span>
        </div>
      </article>
    `,
    "Create a subject to see it appear here."
  );
}

function renderTeacherAttendance(records) {
  renderTable(
    attendanceTable,
    [
      { label: "Student", key: "student_name" },
      { label: "Subject", key: "subject_name" },
      { label: "Code", key: "subject_code" },
      { label: "Status", render: (row) => (row.is_present ? "Present" : "Absent") },
      { label: "Timestamp", render: (row) => formatDateTime(row.timestamp) },
    ],
    records,
    "Attendance records will appear here after scanning or saving logs."
  );
}

async function refreshTeacherWorkspace() {
  const teacher = getTeacher();
  updateSessionUI();

  const [subjects, records] = await Promise.all([
    getJson(`/teachers/${teacher.teacher_id}/subjects`),
    getJson(`/teachers/${teacher.teacher_id}/attendance`),
  ]);

  renderTeacherSubjects(subjects);
  renderTeacherAttendance(records);
  renderTeacherStats(subjects, records);
}

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(registerStatus, "Creating teacher profile...", "info");

  try {
    const teacher = await postJson("/teachers/register", {
      username: registerForm.username.value.trim(),
      password: registerForm.password.value,
      name: registerForm.name.value.trim(),
    });
    saveState(teacherKey, teacher);
    registerForm.reset();
    setStatus(registerStatus, "Teacher profile created and saved locally.", "success");
    await refreshTeacherWorkspace();
  } catch (error) {
    setStatus(registerStatus, error.message, "error");
  }
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(loginStatus, "Signing in...", "info");

  try {
    const teacher = await postJson("/teachers/login", {
      username: loginForm.username.value.trim(),
      password: loginForm.password.value,
    });
    saveState(teacherKey, teacher);
    loginForm.reset();
    setStatus(loginStatus, "Signed in successfully.", "success");
    await refreshTeacherWorkspace();
  } catch (error) {
    setStatus(loginStatus, error.message, "error");
  }
});

subjectForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const teacher = getTeacher();
  setStatus(subjectStatus, "Creating subject...", "info");

  try {
    await postJson("/subjects", {
      subject_code: subjectForm.subject_code.value.trim(),
      name: subjectForm.name.value.trim(),
      section: subjectForm.section.value.trim(),
      teacher_id: teacher.teacher_id,
    });
    subjectForm.reset();
    setStatus(subjectStatus, "Subject created successfully.", "success");
    await refreshTeacherWorkspace();
  } catch (error) {
    setStatus(subjectStatus, error.message, "error");
  }
});

logoutButton.addEventListener("click", () => {
  clearState(teacherKey);
  window.location.href = "/?auth=required&next=%2Fpages%2Fteachers.html";
});

try {
  await refreshTeacherWorkspace();
} catch (error) {
  setStatus(subjectStatus, error.message, "error");
}
