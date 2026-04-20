const headers = {
  Accept: "application/json",
};

const API_BASE = window.__API_BASE__ || "http://127.0.0.1:8000";

async function parseResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null
        ? body.detail || JSON.stringify(body)
        : body || `Request failed with status ${response.status}`;
    throw new Error(detail);
  }

  return body;
}

export async function getJson(url) {
  const response = await fetch(`${API_BASE}${url}`, {
    method: "GET",
    headers,
  });
  return parseResponse(response);
}

export async function postJson(url, payload) {
  const response = await fetch(`${API_BASE}${url}`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response);
}

export async function deleteJson(url) {
  const response = await fetch(`${API_BASE}${url}`, {
    method: "DELETE",
    headers,
  });
  return parseResponse(response);
}

export async function postForm(url, formData) {
  const response = await fetch(`${API_BASE}${url}`, {
    method: "POST",
    body: formData,
  });
  return parseResponse(response);
}
