import { deleteJson, getJson, postForm, postJson } from "./api.js";
import {
  clearState,
  formatDateTime,
  loadState,
  populateSelect,
  renderCards,
  renderTable,
  requireTeacherSession,
  saveState,
  setActiveNav,
  setStatus,
  syncProtectedLinks,
} from "./shared.js";

setActiveNav("students");
requireTeacherSession();
syncProtectedLinks();

const studentKey = "aab_student";
const studentsList = document.getElementById("students-list");
const studentSelect = document.getElementById("student-select");
const studentCreateForm = document.getElementById("student-create-form");
const studentFaceForm = document.getElementById("student-face-form");
const studentLookupButton = document.getElementById("student-load-profile");
const enrollForm = document.getElementById("student-enroll-form");
const createStatus = document.getElementById("student-create-status");
const faceStatus = document.getElementById("student-face-status");
const enrollStatus = document.getElementById("student-enroll-status");
const profilePanel = document.getElementById("student-profile");
const subjectPanel = document.getElementById("student-subjects");
const attendancePanel = document.getElementById("student-attendance");
const clearStudentButton = document.getElementById("student-clear-session");
const statTotal = document.getElementById("student-stat-total");
const statSubjects = document.getElementById("student-stat-subjects");
const statAttendance = document.getElementById("student-stat-attendance");
const statPresent = document.getElementById("student-stat-present");

let allStudents = [];

function currentStudent() {
  return loadState(studentKey);
}

function setCurrentStudent(student) {
  if (!student) {
    clearState(studentKey);
  } else {
    saveState(studentKey, student);
  }
}

function renderStudentList() {
  statTotal.textContent = String(allStudents.length);

  renderCards(
    studentsList,
    allStudents,
    (student) => `
      <article class="student-card">
        <div class="kicker">Student ${student.student_id}</div>
        <h4>${student.name}</h4>
        <p class="muted">Face profile: ${student.face_embeddings ? "Yes" : "No"} &middot; Voice profile: ${student.voice_embeddings ? "Yes" : "No"}</p>
        <div class="action-row">
          <button class="secondary" data-student-pick="${student.student_id}">Use this profile</button>
        </div>
      </article>
    `,
    "Create a student profile to begin."
  );

  studentsList.querySelectorAll("[data-student-pick]").forEach((button) => {
    button.addEventListener("click", async () => {
      const selected = allStudents.find((student) => String(student.student_id) === button.dataset.studentPick);
      if (selected) {
        setCurrentStudent(selected);
        studentSelect.value = String(selected.student_id);
        await loadStudentWorkspace();
      }
    });
  });

  populateSelect(
    studentSelect,
    allStudents.map((student) => ({
      value: student.student_id,
      label: `${student.name} (#${student.student_id})`,
    })),
    "label",
    "value",
    "Choose a student profile"
  );
}

function renderStudentProfile(student) {
  if (!student) {
    profilePanel.innerHTML = `<div class="empty">Choose a student to inspect subjects and attendance.</div>`;
    return;
  }

  profilePanel.innerHTML = `
    <div class="kicker">Active profile</div>
    <h3>${student.name}</h3>
    <p class="muted">Student id ${student.student_id}. Face profile ${student.face_embeddings ? "available" : "not added"} and voice profile ${student.voice_embeddings ? "available" : "not added"}.</p>
    <div class="action-row">
      <span class="pill">${student.face_embeddings ? "Face ready" : "Face missing"}</span>
      <span class="pill info">${student.voice_embeddings ? "Voice ready" : "Voice missing"}</span>
    </div>
  `;
}

async function refreshStudents() {
  allStudents = await getJson("/students");
  renderStudentList();
}

async function loadStudentWorkspace() {
  const student = currentStudent();
  renderStudentProfile(student);

  if (!student) {
    renderCards(subjectPanel, [], null, "No student selected.");
    renderTable(attendancePanel, [], [], "No student selected.");
    statSubjects.textContent = "0";
    statAttendance.textContent = "0";
    statPresent.textContent = "0";
    return;
  }

  const [subjects, attendance] = await Promise.all([
    getJson(`/students/${student.student_id}/subjects`),
    getJson(`/students/${student.student_id}/attendance`),
  ]);

  statSubjects.textContent = String(subjects.length);
  statAttendance.textContent = String(attendance.length);
  statPresent.textContent = String(attendance.filter((item) => item.is_present).length);

  renderCards(
    subjectPanel,
    subjects,
    (subject) => `
      <article class="subject-card">
        <div class="kicker">${subject.subject_code}</div>
        <h4>${subject.name}</h4>
        <p class="muted">Section ${subject.section || "N/A"} &middot; Teacher ${subject.teacher_id}</p>
        <div class="action-row">
          <button class="secondary" data-unenroll="${subject.subject_id}">Unenroll</button>
        </div>
      </article>
    `,
    "The selected student is not enrolled in any subject yet."
  );

  subjectPanel.querySelectorAll("[data-unenroll]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await deleteJson(`/subjects/${button.dataset.unenroll}/students/${student.student_id}`);
        setStatus(enrollStatus, "Student unenrolled successfully.", "success");
        await loadStudentWorkspace();
      } catch (error) {
        setStatus(enrollStatus, error.message, "error");
      }
    });
  });

  renderTable(
    attendancePanel,
    [
      { label: "Subject", key: "subject_name" },
      { label: "Code", key: "subject_code" },
      { label: "Section", key: "section" },
      { label: "Status", render: (row) => (row.is_present ? "Present" : "Absent") },
      { label: "Timestamp", render: (row) => formatDateTime(row.timestamp) },
    ],
    attendance,
    "Attendance records will appear after you save attendance logs."
  );
}

studentCreateForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(createStatus, "Creating student profile...", "info");

  try {
    const student = await postJson("/students", {
      name: studentCreateForm.name.value.trim(),
      face_embeddings: null,
      voice_embeddings: null,
    });
    setCurrentStudent(student);
    studentCreateForm.reset();
    setStatus(createStatus, "Student profile created.", "success");
    await refreshStudents();
    studentSelect.value = String(student.student_id);
    await loadStudentWorkspace();
  } catch (error) {
    setStatus(createStatus, error.message, "error");
  }
});

studentFaceForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(faceStatus, "Uploading face image and extracting embedding...", "info");

  const formData = new FormData();
  formData.append("name", studentFaceForm.name.value.trim());
  formData.append("image", studentFaceForm.image.files[0]);

  try {
    const student = await postForm("/students/from-face", formData);
    setCurrentStudent(student);
    studentFaceForm.reset();
    setStatus(faceStatus, "Face-based student profile created.", "success");
    await refreshStudents();
    studentSelect.value = String(student.student_id);
    await loadStudentWorkspace();
  } catch (error) {
    setStatus(faceStatus, error.message, "error");
  }
});

studentLookupButton.addEventListener("click", async () => {
  const selectedId = studentSelect.value;
  if (!selectedId) {
    setStatus(enrollStatus, "Choose a student profile first.", "error");
    return;
  }

  const student = allStudents.find((item) => String(item.student_id) === selectedId);
  setCurrentStudent(student || null);
  await loadStudentWorkspace();
});

enrollForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const student = currentStudent();
  if (!student) {
    setStatus(enrollStatus, "Select a student before enrolling into a subject.", "error");
    return;
  }

  const subjectCode = enrollForm.subject_code.value.trim();
  if (!subjectCode) {
    setStatus(enrollStatus, "Enter a subject code.", "error");
    return;
  }

  setStatus(enrollStatus, "Looking up subject and enrolling student...", "info");

  try {
    const subject = await getJson(`/subjects/by-code/${encodeURIComponent(subjectCode)}`);
    await postJson(`/subjects/${subject.subject_id}/enroll`, {
      student_id: student.student_id,
    });
    enrollForm.reset();
    setStatus(enrollStatus, `Enrolled in ${subject.name}.`, "success");
    await loadStudentWorkspace();
  } catch (error) {
    setStatus(enrollStatus, error.message, "error");
  }
});

clearStudentButton.addEventListener("click", async () => {
  setCurrentStudent(null);
  studentSelect.value = "";
  await loadStudentWorkspace();
  setStatus(enrollStatus, "Student session cleared from this browser.", "info");
});

try {
  await refreshStudents();
  const savedStudent = currentStudent();
  if (savedStudent) {
    studentSelect.value = String(savedStudent.student_id);
  }
  await loadStudentWorkspace();
} catch (error) {
  setStatus(enrollStatus, error.message, "error");
}
