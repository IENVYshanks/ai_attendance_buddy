export function setActiveNav(pageName) {
  document.querySelectorAll("[data-nav]").forEach((link) => {
    const isActive = link.dataset.nav === pageName;
    link.classList.toggle("active", isActive);
  });
}

export function getTeacherSession() {
  return loadState("aab_teacher");
}

export function requireTeacherSession() {
  const teacher = getTeacherSession();
  if (teacher) {
    return teacher;
  }

  const redirectTo = encodeURIComponent(window.location.pathname);
  window.location.href = `/?auth=required&next=${redirectTo}`;
  throw new Error("Teacher authentication required.");
}

export function syncProtectedLinks() {
  const teacher = getTeacherSession();
  document.querySelectorAll("[data-protected-link]").forEach((link) => {
    const target = link.dataset.protectedLink;
    if (teacher) {
      link.setAttribute("href", target);
      link.classList.remove("is-locked");
      link.removeAttribute("aria-disabled");
    } else {
      link.setAttribute("href", `/?auth=required&next=${encodeURIComponent(target)}`);
      link.classList.add("is-locked");
      link.setAttribute("aria-disabled", "true");
    }
  });
}

export function setStatus(node, message, type = "info") {
  if (!node) {
    return;
  }
  node.textContent = message || "";
  node.className = `status ${type}`;
}

export function saveState(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadState(key) {
  const raw = localStorage.getItem(key);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearState(key) {
  localStorage.removeItem(key);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatDateTime(value) {
  if (!value) {
    return "Not available";
  }

  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function renderCards(container, items, renderer, emptyMessage) {
  if (!container) {
    return;
  }

  if (!items || items.length === 0) {
    container.innerHTML = `<div class="empty">${emptyMessage}</div>`;
    return;
  }

  container.innerHTML = items.map(renderer).join("");
}

export function renderTable(container, columns, rows, emptyMessage) {
  if (!container) {
    return;
  }

  if (!rows || rows.length === 0) {
    container.innerHTML = `<div class="empty">${emptyMessage}</div>`;
    return;
  }

  const head = columns.map((column) => `<th>${column.label}</th>`).join("");
  const body = rows
    .map((row) => {
      const cells = columns
        .map((column) => `<td>${column.render ? column.render(row) : row[column.key] ?? ""}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  container.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>
  `;
}

export function populateSelect(select, items, labelKey, valueKey, placeholder = "Choose an option") {
  if (!select) {
    return;
  }

  const options = [`<option value="">${placeholder}</option>`]
    .concat(
      items.map((item) => `<option value="${item[valueKey]}">${item[labelKey]}</option>`)
    )
    .join("");

  select.innerHTML = options;
}

export function summarizeAttendance(records) {
  const total = records.length;
  const present = records.filter((record) => record.is_present).length;
  const absent = total - present;
  return { total, present, absent };
}
