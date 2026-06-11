const $page = document.getElementById("page");
const $modal = document.getElementById("modalRoot");
const $toasts = document.getElementById("toasts");

/* ---------- helpers ---------- */

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function toast(msg, bad = false) {
  const el = document.createElement("div");
  el.className = "toast" + (bad ? " bad" : "");
  el.textContent = msg;
  $toasts.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

function pill(status) {
  return `<span class="pill ${esc(status)}">${esc(String(status).replace("_", " "))}</span>`;
}

function connPill(configured) {
  return configured
    ? '<span class="pill connected">connected</span>'
    : '<span class="pill skipped">not configured</span>';
}

function timeAgo(ts) {
  if (!ts) return "—";
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function fullTime(ts) {
  return ts ? new Date(ts).toLocaleString() : "—";
}

function openModal(html) {
  $modal.innerHTML = `<div class="modal">${html}</div>`;
  $modal.style.display = "grid";
  const first = $modal.querySelector("input, select");
  if (first) first.focus();
}

function closeModal() {
  $modal.style.display = "none";
  $modal.innerHTML = "";
}

$modal.addEventListener("click", (e) => { if (e.target === $modal) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

function head(title, sub, actions = "", crumb = "") {
  return `<div class="page-head">
    <div>
      ${crumb ? `<div class="crumb">${crumb}</div>` : ""}
      <h1>${esc(title)}</h1>
      ${sub ? `<p>${esc(sub)}</p>` : ""}
    </div>
    <div class="actions">${actions}</div>
  </div>`;
}

const icons = {
  plus: '<svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><path d="M15.5 14h-.8l-.3-.3a6.5 6.5 0 10-.7.7l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 110-9 4.5 4.5 0 010 9z"/></svg>',
  users: '<svg viewBox="0 0 24 24"><path d="M16 11c1.7 0 3-1.3 3-3s-1.3-3-3-3-3 1.3-3 3 1.3 3 3 3zm-8 0c1.7 0 3-1.3 3-3S9.7 5 8 5 5 6.3 5 8s1.3 3 3 3zm0 2c-2.3 0-7 1.2-7 3.5V19h14v-2.5C15 14.2 10.3 13 8 13z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 11h-5v-2h3V6h2v7z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>',
};

/* ---------- router ---------- */

const routes = {
  dashboard: renderDashboard,
  offboards: renderOffboards,
  offboard: renderOffboardDetail,
  reviews: renderReviews,
  review: renderReviewDetail,
  employees: renderEmployees,
  connectors: renderConnectors,
};

async function navigate() {
  const hash = location.hash.replace(/^#\//, "") || "dashboard";
  const [page, id] = hash.split("/");
  const render = routes[page] || renderDashboard;

  document.querySelectorAll(".sidebar nav a").forEach((a) => {
    const p = a.dataset.page;
    a.classList.toggle("active", p === page || (page === "offboard" && p === "offboards") || (page === "review" && p === "reviews"));
  });

  $page.innerHTML = '<div class="skeleton">Loading…</div>';
  try {
    await render(id);
  } catch (err) {
    $page.innerHTML = `<div class="empty"><div class="big">⚠</div>${esc(err.message)}</div>`;
  }
}

window.addEventListener("hashchange", navigate);

/* ---------- dashboard ---------- */

const eventLabels = {
  "review.started": ["Review started", ""],
  "connector.scanned": ["Connector scanned", ""],
  "connector.skipped": ["Connector skipped — not configured", "warn"],
  "connector.error": ["Connector error", "bad"],
  "offboard.planned": ["Offboard planned", "warn"],
  "offboard.approved": ["Plan approved", ""],
  "action.executed": ["Access revoked", "ok"],
  "action.skipped": ["Skipped — manual step", "warn"],
  "action.failed": ["Revocation failed", "bad"],
  "offboard.finished": ["Offboard finished", "ok"],
};

async function renderDashboard() {
  const [stats, health] = await Promise.all([api("/stats"), api("/connectors/health")]);

  const pending = (stats.offboards.planned || 0) + (stats.offboards.approved || 0);
  const failedActions = stats.actions.failed || 0;
  const activeUsers = stats.users.active || 0;
  const completed = stats.offboards.completed || 0;

  const maxGrant = Math.max(1, ...stats.grantsByConnector.map((g) => g.count));

  $page.innerHTML = `
    ${head("Dashboard", "What needs your attention across connected systems.",
      `<button class="btn" onclick="offboardModal()">${icons.plus} New offboard</button>`)}

    <div class="grid cols-4">
      <div class="card stat">
        <div class="glyph">${icons.users}</div>
        <div class="label">Active employees</div>
        <div class="value">${activeUsers}</div>
        <div class="hint">${stats.users.offboarding || 0} currently offboarding</div>
      </div>
      <div class="card stat warn">
        <div class="glyph">${icons.clock}</div>
        <div class="label">Pending offboards</div>
        <div class="value">${pending}</div>
        <div class="hint">${stats.offboards.planned || 0} awaiting approval</div>
      </div>
      <div class="card stat ok">
        <div class="glyph">${icons.check}</div>
        <div class="label">Completed offboards</div>
        <div class="value">${completed}</div>
        <div class="hint">${stats.actions.executed || 0} access grants revoked</div>
      </div>
      <div class="card stat ${failedActions ? "bad" : "ok"}">
        <div class="glyph">${icons.alert}</div>
        <div class="label">Failed actions</div>
        <div class="value">${failedActions}</div>
        <div class="hint">${failedActions ? "needs retry" : "all clear"}</div>
      </div>
    </div>

    <div class="grid cols-2 section-gap">
      <div class="card">
        <h2>Access grants by system</h2>
        ${stats.grantsByConnector.length ? `<div class="bars">
          ${stats.grantsByConnector.map((g) => `
            <div class="bar-row">
              <span>${esc(g.connector_id)}</span>
              <div class="track"><div class="fill" style="width:${(g.count / maxGrant) * 100}%"></div></div>
              <span class="num">${g.count}</span>
            </div>`).join("")}
        </div>` : `<div class="empty">No access discovered yet</div>`}

        <h2 style="margin-top:22px">Connectors</h2>
        <div class="health-grid">
          ${health.connectors.map((c) => `
            <div class="health-tile">
              <span class="name">${esc(c.connectorId)}</span>
              ${connPill(c.configured)}
            </div>`).join("")}
        </div>
      </div>

      <div class="card">
        <h2>Recent activity</h2>
        ${stats.recentActivity.length ? `<ul class="timeline">
          ${stats.recentActivity.map((e) => {
            const [label, tone] = eventLabels[e.event_type] || [e.event_type, ""];
            return `<li class="${tone}">
              <span class="dot"></span>
              <div class="t-head">
                <span class="t-title">${esc(label)}</span>
                <span class="t-time" title="${fullTime(e.created_at)}">${timeAgo(e.created_at)}</span>
              </div>
              <div class="t-body">${esc(e.email || "")} · by ${esc(e.actor)}</div>
            </li>`;
          }).join("")}
        </ul>` : `<div class="empty">Nothing has happened yet</div>`}
      </div>
    </div>`;
}

/* ---------- offboards ---------- */

async function renderOffboards() {
  const { offboards } = await api("/offboards");

  $page.innerHTML = `
    ${head("Offboarding", "Revocation plans and their approval state.",
      `<button class="btn" onclick="offboardModal()">${icons.plus} New offboard</button>`)}

    <div class="card flush">
      <div class="toolbar">
        <div class="searchbar">${icons.search}<input id="obSearch" placeholder="Filter by email…"></div>
        <span class="muted small">${offboards.length} request${offboards.length === 1 ? "" : "s"}</span>
      </div>
      <div style="overflow-x:auto">
      <table>
        <thead><tr>
          <th>Employee</th><th>Reason</th><th>Status</th><th>Actions</th>
          <th>Requested by</th><th>Ticket</th><th>Created</th>
        </tr></thead>
        <tbody id="obRows"></tbody>
      </table>
      </div>
    </div>`;

  const draw = (filter = "") => {
    const rows = offboards.filter((o) => o.email.includes(filter.toLowerCase()));
    document.getElementById("obRows").innerHTML = rows.length
      ? rows.map((o) => `
        <tr class="click" onclick="location.hash='#/offboard/${o.id}'">
          <td><strong>${esc(o.email)}</strong></td>
          <td class="muted">${esc(o.reason.replace("_", " "))}</td>
          <td>${pill(o.status)}</td>
          <td>${o.action_count}</td>
          <td class="muted">${esc(o.requested_by)}</td>
          <td><a class="mono" href="${esc(o.ticket_url || "#")}" target="_blank" onclick="event.stopPropagation()">${esc(o.ticket || "—")}</a></td>
          <td class="muted" title="${fullTime(o.created_at)}">${timeAgo(o.created_at)}</td>
        </tr>`).join("")
      : `<tr><td colspan="7"><div class="empty">No offboard requests${filter ? " match the filter" : " yet"}</div></td></tr>`;
  };

  draw();
  document.getElementById("obSearch").addEventListener("input", (e) => draw(e.target.value.trim()));
}

async function renderOffboardDetail(id) {
  const o = await api(`/offboard/${id}`);
  const canApprove = o.status === "planned";
  const canExecute = o.status === "approved" || o.status === "failed";

  const grouped = {};
  for (const a of o.actions) (grouped[a.connector_id] ??= []).push(a);

  $page.innerHTML = `
    ${head(o.email, "", `
      ${canApprove ? `<button class="btn ghost" onclick="approveModal('${o.id}')">${icons.check} Approve</button>` : ""}
      ${canExecute ? `<button class="btn danger" onclick="executeModal('${o.id}', ${o.actions.filter((a) => a.status !== "executed").length})">Execute plan</button>` : ""}
    `, `<a href="#/offboards">Offboarding</a> / detail`)}

    <div class="grid cols-2">
      <div>
        <div class="card">
          <h2>Request</h2>
          <dl class="kv">
            <dt>Status</dt><dd>${pill(o.status)}</dd>
            <dt>Reason</dt><dd>${esc(o.reason.replace("_", " "))}</dd>
            <dt>Requested by</dt><dd>${esc(o.requested_by)}</dd>
            <dt>Approved by</dt><dd>${o.approved_by ? esc(o.approved_by) : '<span class="muted">pending</span>'}</dd>
            <dt>Created</dt><dd title="${fullTime(o.created_at)}">${timeAgo(o.created_at)}</dd>
            <dt>Review</dt><dd><a href="#/review/${o.review_id}" class="mono small">${o.review_id.slice(0, 8)}…</a></dd>
          </dl>
        </div>

        <div class="card section-gap">
          <h2>Evidence trail</h2>
          <div id="evidenceBox" class="skeleton">Loading…</div>
        </div>
      </div>

      <div class="card flush">
        <h2>Revocation actions · ${o.actions.length}</h2>
        <div style="overflow-x:auto">
        <table>
          <thead><tr><th>System</th><th>Action</th><th>Status</th></tr></thead>
          <tbody>
            ${Object.entries(grouped).map(([conn, actions]) =>
              actions.map((a, i) => `
                <tr>
                  <td>${i === 0 ? `<strong>${esc(conn)}</strong>` : ""}</td>
                  <td>${esc(a.description)}${a.result?.detail ? `<div class="muted small">${esc(a.result.detail)}</div>` : ""}</td>
                  <td>${pill(a.status)}</td>
                </tr>`).join("")
            ).join("")}
          </tbody>
        </table>
        </div>
      </div>
    </div>`;

  api(`/access-review/${o.review_id}/evidence`).then(({ events }) => {
    document.getElementById("evidenceBox").outerHTML = renderTimeline(events);
  });
}

function renderTimeline(events) {
  if (!events.length) return '<div class="empty">No events</div>';
  return `<ul class="timeline">
    ${events.map((e) => {
      const [label, tone] = eventLabels[e.event_type] || [e.event_type, ""];
      const p = e.payload || {};
      const detail = p.connectorId
        ? `${p.connectorId}${p.target ? ` · ${p.target}` : ""}${p.grantCount != null ? ` · ${p.grantCount} grants` : ""}${p.error ? ` · ${p.error}` : ""}`
        : Object.entries(p).filter(([k]) => !["offboardId"].includes(k)).map(([k, v]) => `${k}: ${v}`).join(" · ");
      return `<li class="${tone}">
        <span class="dot"></span>
        <div class="t-head">
          <span class="t-title">${esc(label)}</span>
          <span class="t-time" title="${fullTime(e.created_at)}">${timeAgo(e.created_at)}</span>
        </div>
        <div class="t-body">${esc(detail)}${e.actor ? ` — ${esc(e.actor)}` : ""}</div>
      </li>`;
    }).join("")}
  </ul>`;
}

/* ---------- access reviews ---------- */

async function renderReviews() {
  const { reviews } = await api("/access-reviews");

  $page.innerHTML = `
    ${head("Access Reviews", "Point-in-time snapshots of who has access to what.",
      `<button class="btn" onclick="reviewModal()">${icons.plus} Start review</button>`)}

    <div class="card flush">
      <div class="toolbar">
        <div class="searchbar">${icons.search}<input id="rvSearch" placeholder="Filter by email…"></div>
        <span class="muted small">${reviews.length} review${reviews.length === 1 ? "" : "s"}</span>
      </div>
      <div style="overflow-x:auto">
      <table>
        <thead><tr><th>Employee</th><th>Status</th><th>Grants found</th><th>Started</th><th>Finished</th></tr></thead>
        <tbody id="rvRows"></tbody>
      </table>
      </div>
    </div>`;

  const draw = (filter = "") => {
    const rows = reviews.filter((r) => (r.email || "").includes(filter.toLowerCase()));
    document.getElementById("rvRows").innerHTML = rows.length
      ? rows.map((r) => `
        <tr class="click" onclick="location.hash='#/review/${r.id}'">
          <td><strong>${esc(r.email || "—")}</strong></td>
          <td>${pill(r.status)}</td>
          <td>${r.grant_count}</td>
          <td class="muted" title="${fullTime(r.started_at)}">${timeAgo(r.started_at)}</td>
          <td class="muted" title="${fullTime(r.finished_at)}">${timeAgo(r.finished_at)}</td>
        </tr>`).join("")
      : `<tr><td colspan="5"><div class="empty">No reviews${filter ? " match the filter" : " yet"}</div></td></tr>`;
  };

  draw();
  document.getElementById("rvSearch").addEventListener("input", (e) => draw(e.target.value.trim()));
}

async function renderReviewDetail(id) {
  const data = await api(`/access-review/${id}/evidence`);

  const grouped = {};
  for (const g of data.grants) (grouped[g.connector_id] ??= []).push(g);

  $page.innerHTML = `
    ${head("Review evidence", "", `
      <button class="btn ghost" onclick="downloadEvidence('${id}')">Download JSON</button>
    `, `<a href="#/reviews">Access Reviews</a> / <span class="mono">${id.slice(0, 8)}…</span>`)}

    <div class="grid cols-2">
      <div class="card flush">
        <h2>Discovered access · ${data.grants.length}</h2>
        ${data.grants.length ? `<div style="overflow-x:auto"><table>
          <thead><tr><th>System</th><th>Kind</th><th>Resource</th><th>Role</th></tr></thead>
          <tbody>
            ${Object.entries(grouped).map(([conn, grants]) =>
              grants.map((g, i) => `
                <tr>
                  <td>${i === 0 ? `<strong>${esc(conn)}</strong>` : ""}</td>
                  <td class="muted">${esc(g.kind)}</td>
                  <td class="mono">${esc(g.resource)}</td>
                  <td>${esc(g.role)}</td>
                </tr>`).join("")
            ).join("")}
          </tbody>
        </table></div>` : `<div class="empty">No access found</div>`}
      </div>

      <div class="card">
        <h2>Evidence trail</h2>
        ${renderTimeline(data.events)}
      </div>
    </div>`;
}

async function downloadEvidence(id) {
  const data = await api(`/access-review/${id}/evidence`);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `evidence-${id.slice(0, 8)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- employees ---------- */

async function renderEmployees() {
  const { users } = await api("/users");

  $page.innerHTML = `
    ${head("Employees", "Everyone the system has seen, with lifecycle state.")}

    <div class="card flush">
      <div class="toolbar">
        <div class="searchbar">${icons.search}<input id="empSearch" placeholder="Filter by email…"></div>
        <span class="muted small">${users.length} record${users.length === 1 ? "" : "s"}</span>
      </div>
      <div style="overflow-x:auto">
      <table>
        <thead><tr><th>Email</th><th>Status</th><th>Offboards</th><th>Last review</th><th>First seen</th><th></th></tr></thead>
        <tbody id="empRows"></tbody>
      </table>
      </div>
    </div>`;

  const draw = (filter = "") => {
    const rows = users.filter((u) => u.email.includes(filter.toLowerCase()));
    document.getElementById("empRows").innerHTML = rows.length
      ? rows.map((u) => `
        <tr>
          <td><strong>${esc(u.email)}</strong></td>
          <td>${pill(u.status)}</td>
          <td>${u.offboard_count}</td>
          <td class="muted" title="${fullTime(u.last_review_at)}">${timeAgo(u.last_review_at)}</td>
          <td class="muted" title="${fullTime(u.created_at)}">${timeAgo(u.created_at)}</td>
          <td style="text-align:right; white-space:nowrap">
            <button class="btn ghost sm" onclick="lookupModal('${esc(u.email)}')">View access</button>
            ${u.status === "active" ? `<button class="btn sm" onclick="offboardModal('${esc(u.email)}')">Offboard</button>` : ""}
          </td>
        </tr>`).join("")
      : `<tr><td colspan="6"><div class="empty">No employees${filter ? " match the filter" : " yet — start a review or offboard"}</div></td></tr>`;
  };

  draw();
  document.getElementById("empSearch").addEventListener("input", (e) => draw(e.target.value.trim()));
}

/* ---------- connectors ---------- */

const connectorMeta = {
  "google-workspace": { name: "Google Workspace", env: "GOOGLE_WORKSPACE_TOKEN", scope: "Users, group memberships and Drive shares" },
  github: { name: "GitHub", env: "GITHUB_TOKEN, GITHUB_ORG", scope: "Org and team memberships, repo collaborators" },
  slack: { name: "Slack", env: "SLACK_TOKEN", scope: "Workspace membership and private channels" },
  "aws-iam": { name: "AWS IAM", env: "AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY", scope: "IAM users, groups and attached policies" },
  "microsoft-365": { name: "Microsoft 365", env: "MS365_TOKEN", scope: "Entra groups and license assignments" },
  jira: { name: "Jira", env: "JIRA_TOKEN, JIRA_BASE_URL, JIRA_EMAIL", scope: "Site membership, project roles and tickets" },
};

async function renderConnectors() {
  const { connectors } = await api("/connectors/health");

  $page.innerHTML = `
    ${head("Connectors", "Each system Tenet can discover and revoke access in.")}

    <div class="grid cols-3">
      ${connectors.map((c) => {
        const meta = connectorMeta[c.connectorId] || { name: c.connectorId, env: "—", scope: "" };
        return `<div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px">
            <strong>${esc(meta.name)}</strong>
            ${connPill(c.configured)}
          </div>
          <p class="muted small" style="margin:0 0 12px">${esc(meta.scope)}</p>
          <dl class="kv small">
            <dt>Status</dt><dd>${c.configured ? (c.ok ? "reachable" : "unreachable") : "skipped during reviews"}</dd>
            <dt>Credentials</dt><dd class="mono">${esc(meta.env)}</dd>
          </dl>
        </div>`;
      }).join("")}
    </div>

    <div class="card section-gap">
      <h2>Configuration</h2>
      <p class="muted" style="margin:0">
        A connector becomes active once its credentials are set in the environment.
        Connectors without credentials are skipped during reviews and recorded as such
        in the evidence trail, so the audit record always shows exactly which systems were checked.
      </p>
    </div>`;
}

/* ---------- modals ---------- */

function offboardModal(email = "") {
  openModal(`
    <h3>New offboard</h3>
    <div class="sub">Builds a revocation plan across all connectors. Nothing is revoked until the plan is approved and executed.</div>
    <div class="field"><label>Employee email</label><input id="mEmail" type="email" value="${esc(email)}" placeholder="jane@acme.com"></div>
    <div class="field"><label>Reason</label>
      <select id="mReason"><option value="departure">Departure</option><option value="role_change">Role change</option></select>
    </div>
    <div class="field"><label>Requested by</label><input id="mRequestedBy" placeholder="hr@acme.com"></div>
    <div class="foot">
      <button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn" onclick="submitOffboard()">Create plan</button>
    </div>`);
}

async function submitOffboard() {
  const email = document.getElementById("mEmail").value.trim();
  const requestedBy = document.getElementById("mRequestedBy").value.trim();
  const reason = document.getElementById("mReason").value;
  if (!email || !requestedBy) return toast("Email and requester are required", true);
  try {
    const data = await api("/users/offboard", { method: "POST", body: JSON.stringify({ email, reason, requestedBy }) });
    closeModal();
    toast(`Plan created — ${data.actions.length} actions${data.ticket ? `, ticket ${data.ticket.key}` : ""}`);
    location.hash = `#/offboard/${data.offboardId}`;
  } catch (err) {
    toast(err.message, true);
  }
}

function approveModal(id) {
  openModal(`
    <h3>Approve plan</h3>
    <div class="sub">The approver must be different from the requester. This authorises execution but does not run anything yet.</div>
    <div class="field"><label>Approver email</label><input id="mApprover" placeholder="manager@acme.com"></div>
    <div class="foot">
      <button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn" onclick="submitApprove('${id}')">Approve</button>
    </div>`);
}

async function submitApprove(id) {
  const approvedBy = document.getElementById("mApprover").value.trim();
  if (!approvedBy) return toast("Approver email is required", true);
  try {
    await api(`/offboard/${id}/approve`, { method: "POST", body: JSON.stringify({ approvedBy }) });
    closeModal();
    toast("Plan approved");
    navigate();
  } catch (err) {
    toast(err.message, true);
  }
}

function executeModal(id, count) {
  openModal(`
    <h3>Execute revocation plan</h3>
    <div class="sub"><strong>${count}</strong> pending action${count === 1 ? "" : "s"} will run against the connected systems. Already-executed actions are skipped. This cannot be undone.</div>
    <div class="field"><label>Executed by</label><input id="mActor" placeholder="it@acme.com"></div>
    <div class="foot">
      <button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn danger" onclick="submitExecute('${id}')">Execute now</button>
    </div>`);
}

async function submitExecute(id) {
  const actor = document.getElementById("mActor").value.trim();
  if (!actor) return toast("Executor email is required", true);
  try {
    const data = await api(`/offboard/${id}/execute`, { method: "POST", body: JSON.stringify({ actor }) });
    closeModal();
    toast(data.status === "completed" ? "All actions executed" : "Finished with failures — you can retry", data.status !== "completed");
    navigate();
  } catch (err) {
    toast(err.message, true);
  }
}

async function lookupModal(email) {
  openModal(`
    <h3>${esc(email)}</h3>
    <div class="sub">Live access across all connectors.</div>
    <div id="mLookup" class="skeleton">Scanning…</div>
    <div class="foot"><button class="btn ghost" onclick="closeModal()">Close</button></div>`);
  try {
    const data = await api(`/users/${encodeURIComponent(email)}/access`);
    const rows = data.connectors.flatMap((c) =>
      !c.configured ? [`<tr><td>${esc(c.connectorId)}</td><td colspan="2" class="muted">not configured</td></tr>`]
      : c.error ? [`<tr><td>${esc(c.connectorId)}</td><td colspan="2" class="muted">error: ${esc(c.error)}</td></tr>`]
      : !c.found ? [`<tr><td>${esc(c.connectorId)}</td><td colspan="2" class="muted">no account</td></tr>`]
      : c.grants.map((g) => `<tr><td>${esc(g.connectorId)}</td><td class="mono">${esc(g.resource)}</td><td>${esc(g.role)}</td></tr>`)
    );
    document.getElementById("mLookup").outerHTML = `
      <div style="max-height:340px; overflow:auto">
      <table><thead><tr><th>System</th><th>Resource</th><th>Role</th></tr></thead>
      <tbody>${rows.join("")}</tbody></table></div>
      <div class="muted small" style="margin-top:10px">${data.totalGrants} grants total</div>`;
  } catch (err) {
    document.getElementById("mLookup").textContent = err.message;
  }
}

function reviewModal() {
  openModal(`
    <h3>Start access review</h3>
    <div class="sub">Scans every connector and stores a snapshot with an evidence trail. Independent of offboarding.</div>
    <div class="field"><label>Employee email</label><input id="mRvEmail" type="email" placeholder="jane@acme.com"></div>
    <div class="field"><label>Initiated by</label><input id="mRvActor" placeholder="audit@acme.com"></div>
    <div class="foot">
      <button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn" onclick="submitReview()">Start</button>
    </div>`);
}

async function submitReview() {
  const email = document.getElementById("mRvEmail").value.trim();
  const actor = document.getElementById("mRvActor").value.trim() || "admin-ui";
  if (!email) return toast("Email is required", true);
  try {
    const data = await api("/access-review/start", { method: "POST", body: JSON.stringify({ email, actor }) });
    closeModal();
    toast("Review completed");
    location.hash = `#/review/${data.reviewId}`;
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------- boot ---------- */

api("/connectors/health").then(({ connectors }) => {
  const live = connectors.filter((c) => c.configured).length;
  document.getElementById("envBadge").textContent =
    live === 0 ? "no connectors configured" : `${live}/${connectors.length} connectors connected`;
}).catch(() => {
  document.getElementById("envBadge").textContent = "api unreachable";
});

navigate();
