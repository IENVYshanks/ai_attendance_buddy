import { getJson, postJson } from "./api.js";
import {
  clearState,
  formatDateTime,
  getTeacherSession,
  loadState,
  saveState,
  setActiveNav,
  setStatus,
  syncProtectedLinks,
} from "./shared.js";

setActiveNav("home");
syncProtectedLinks();

const params = new URLSearchParams(window.location.search);
const nextPath = params.get("next") || "/pages/teachers.html";

const healthStatus = document.getElementById("health-status");
const teacherSnapshot = document.getElementById("teacher-snapshot");
const studentSnapshot = document.getElementById("student-snapshot");
const apiSnapshot = document.getElementById("api-snapshot");
const authBanner = document.getElementById("auth-banner");
const sessionChip = document.getElementById("session-chip");
const loginForm = document.getElementById("home-login-form");
const signupForm = document.getElementById("home-signup-form");
const loginStatus = document.getElementById("home-login-status");
const signupStatus = document.getElementById("home-signup-status");
const showLogin = document.getElementById("show-login");
const showSignup = document.getElementById("show-signup");

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function switchTab(mode) {
  const loginActive = mode === "login";
  showLogin.classList.toggle("active", loginActive);
  showSignup.classList.toggle("active", !loginActive);
  loginForm.classList.toggle("hidden", !loginActive);
  signupForm.classList.toggle("hidden", loginActive);
}

function renderBanner() {
  const teacher = getTeacherSession();
  if (teacher) {
    authBanner.innerHTML = `
      <div class="gateway-state success">
        <strong>Access unlocked.</strong>
        <span>${escapeHtml(teacher.name || teacher.username)} is signed in. Protected pages are now available.</span>
        <button class="ghost-action" id="sign-out-home" type="button">Sign out</button>
      </div>
    `;
    document.getElementById("sign-out-home")?.addEventListener("click", () => {
      clearState("aab_teacher");
      syncProtectedLinks();
      renderBanner();
      renderSnapshots();
      renderSessionChip();
    });
    return;
  }

  if (params.get("auth") === "required") {
    authBanner.innerHTML = `
      <div class="gateway-state warn">
        <strong>Login required.</strong>
        <span>The page you requested is protected. Sign in or create a teacher account to continue.</span>
      </div>
    `;
    return;
  }

  authBanner.innerHTML = `
    <div class="gateway-state info">
      <strong>Protected workflow.</strong>
      <span>Sign in once and the teacher, student, and attendance pages stay unlocked for this browser session.</span>
    </div>
  `;
}

function renderSessionChip() {
  const teacher = getTeacherSession();
  if (teacher) {
    sessionChip.innerHTML = `
      <span class="pill">Session live for ${escapeHtml(teacher.name || teacher.username)}</span>
      <span class="mini-note">Next stop: ${escapeHtml(nextPath)}</span>
    `;
    return;
  }

  sessionChip.innerHTML = `
    <span class="pill warn">No session yet</span>
    <span class="mini-note">Protected pages stay locked until authentication succeeds.</span>
  `;
}

function renderSnapshots() {
  const teacher = getTeacherSession();
  const student = loadState("aab_student");

  teacherSnapshot.innerHTML = teacher
    ? `
      <div class="kicker">Teacher session</div>
      <h4>${escapeHtml(teacher.name || teacher.username)}</h4>
      <p class="muted">Signed in as @${escapeHtml(teacher.username)} with teacher id ${teacher.teacher_id}.</p>
      <a class="button secondary" href="${nextPath}">Continue to workspace</a>
    `
    : `
      <div class="kicker">Teacher session</div>
      <h4>Workspace locked</h4>
      <p class="muted">Use login or sign up on this page to unlock the dedicated tools.</p>
    `;

  studentSnapshot.innerHTML = student
    ? `
      <div class="kicker">Student focus</div>
      <h4>${escapeHtml(student.name)}</h4>
      <p class="muted">Current student id is ${student.student_id}. Student tools unlock only after teacher authentication.</p>
      <a class="button secondary" data-protected-link="/pages/students.html" href="/pages/students.html">Open student workspace</a>
    `
    : `
      <div class="kicker">Student focus</div>
      <h4>No active student</h4>
      <p class="muted">After teacher login, you can create or enroll students and move between pages without losing context.</p>
    `;

  syncProtectedLinks();
}

async function loadHealth() {
  try {
    const health = await getJson("/health");
    setStatus(healthStatus, "Backend connection looks healthy.", "success");
    apiSnapshot.innerHTML = `
      <div class="kicker">Backend health</div>
      <h4>Status: ${escapeHtml(health.status)}</h4>
      <p class="muted">Last checked at ${formatDateTime(new Date().toISOString())}. The frontend is speaking to FastAPI in real time.</p>
    `;
  } catch (error) {
    setStatus(healthStatus, error.message, "error");
    apiSnapshot.innerHTML = `
      <div class="kicker">Backend health</div>
      <h4>Connection issue</h4>
      <p class="muted">The auth UI is ready, but the API is unreachable right now. Start FastAPI before continuing.</p>
    `;
  }
}

async function completeAuth(request) {
  const teacher = await request;
  saveState("aab_teacher", teacher);
  syncProtectedLinks();
  renderBanner();
  renderSessionChip();
  renderSnapshots();
  window.setTimeout(() => {
    window.location.href = nextPath;
  }, 450);
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(loginStatus, "Signing in...", "info");

  try {
    await completeAuth(
      postJson("/teachers/login", {
        username: loginForm.username.value.trim(),
        password: loginForm.password.value,
      })
    );
    setStatus(loginStatus, "Session created. Redirecting...", "success");
  } catch (error) {
    setStatus(loginStatus, error.message, "error");
  }
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(signupStatus, "Creating account...", "info");

  try {
    await completeAuth(
      postJson("/teachers/register", {
        username: signupForm.username.value.trim(),
        password: signupForm.password.value,
        name: signupForm.name.value.trim(),
      })
    );
    setStatus(signupStatus, "Account created. Redirecting...", "success");
  } catch (error) {
    setStatus(signupStatus, error.message, "error");
  }
});

showLogin.addEventListener("click", () => switchTab("login"));
showSignup.addEventListener("click", () => switchTab("signup"));

renderBanner();
renderSessionChip();
renderSnapshots();
loadHealth();
