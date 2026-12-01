const app = {
  state: {
    audits: [],
    currentAudit: null,
    policies: [],
    controls: [],
    samples: [],
    settings: null,
    selectedFileBase64: null,
    selectedFileName: "",
  },

  async init() {
    this.bindNav();
    this.bindTheme();
    this.bindDropZone();
    await this.refreshAll();
  },

  bindNav() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => this.navigate(btn.dataset.view));
    });
  },

  bindTheme() {
    const saved = localStorage.getItem("reguguard_theme");
    if (saved === "dark") document.body.classList.add("dark");
    document.getElementById("theme-toggle").addEventListener("click", () => {
      document.body.classList.toggle("dark");
      localStorage.setItem("reguguard_theme", document.body.classList.contains("dark") ? "dark" : "light");
    });
  },

  bindDropZone() {
    const dropZone = document.getElementById("drop-zone");
    const fileInput = document.getElementById("audit-file-input");

    dropZone.addEventListener("click", () => fileInput.click());
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("dragover");
      if (e.dataTransfer.files.length) this.handleFileSelect(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener("change", (e) => {
      if (e.target.files.length) this.handleFileSelect(e.target.files[0]);
    });
  },

  handleFileSelect(file) {
    const reader = new FileReader();
    reader.onload = () => {
      this.state.selectedFileBase64 = reader.result;
      this.state.selectedFileName = file.name;
      document.getElementById("audit-doc-name").value = file.name;
      document.getElementById("audit-text-content").value = "";
      const pill = document.getElementById("selected-file-pill");
      pill.textContent = `Attached: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
      pill.classList.remove("hidden");
    };
    reader.readAsDataURL(file);
  },

  navigate(viewId) {
    const titles = {
      dashboard: ["Compliance Overview", "Real-time RBI regulatory & internal policy adherence monitoring"],
      "new-audit": ["New Compliance Audit", "Run multi-agent validation against RBI Master Directions & Internal Policies"],
      audits: ["Audit History & Checklist Matrix", "Inspect evidence citations, risk gaps, and record human sign-offs"],
      policies: ["Policy Knowledge Base", "Browse RBI circulars, internal policies, or add custom enterprise controls"],
      copilot: ["Agentic Compliance Copilot", "Ask grounded regulatory questions or generate compliant policy clauses"],
      settings: ["AI Engine Settings", "Switch between Built-in Agentic Engine, Google Gemini, or OpenAI-compatible APIs"],
    };
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    document.getElementById(`view-${viewId}`).classList.add("active");
    document.querySelectorAll(".nav-item").forEach((n) => {
      n.classList.toggle("active", n.dataset.view === viewId);
    });
    const [t, s] = titles[viewId] || ["ReguGuard AI", ""];
    document.getElementById("page-title").textContent = t;
    document.getElementById("page-subtitle").textContent = s;

    if (viewId === "copilot") this.loadChatHistory();
  },

  async api(path, options = {}) {
    const resp = await fetch(path, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    return data;
  },

  toast(msg) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    document.getElementById("toast-container").appendChild(el);
    setTimeout(() => el.remove(), 3400);
  },

  async refreshAll() {
    try {
      const [auditsRes, polRes, ctrlRes, sampRes, setRes] = await Promise.all([
        this.api("/api/audits"),
        this.api("/api/policies"),
        this.api("/api/controls"),
        this.api("/api/samples"),
        this.api("/api/settings"),
      ]);
      this.state.audits = auditsRes.audits || [];
      this.state.policies = polRes.policies || [];
      this.state.controls = ctrlRes.controls || [];
      this.state.samples = sampRes.samples || [];
      this.state.settings = setRes.settings;

      this.renderEngineBadge();
      this.renderDashboard();
      this.renderSamples();
      this.renderAuditHistory();
      this.renderPolicies();
      this.renderSettings();
      this.renderCopilotAuditSelect();
    } catch (err) {
      this.toast(`Load error: ${err.message}`);
    }
  },

  renderEngineBadge() {
    const s = this.state.settings;
    if (!s) return;
    document.getElementById("sidebar-engine-label").textContent = s.active_label;
    document.getElementById("settings-active-badge").textContent = s.active_label;
  },

  renderDashboard() {
    const audits = this.state.audits;
    const controls = this.state.controls;
    const avgScore = audits.length
      ? (audits.reduce((sum, a) => sum + Number(a.overall_score || 0), 0) / audits.length).toFixed(1)
      : "—";
    const totalGaps = audits.reduce((sum, a) => sum + Number((a.counts || {})["Non-Compliant"] || 0), 0);

    document.getElementById("dashboard-kpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Compliance Audits</div>
        <div class="kpi-value">${audits.length}</div>
        <div class="kpi-sub">Total documents validated</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Avg Readiness Score</div>
        <div class="kpi-value">${avgScore}${audits.length ? "%" : ""}</div>
        <div class="kpi-sub">Weighted across severity</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Open Non-Compliant Gaps</div>
        <div class="kpi-value" style="color: var(--danger)">${totalGaps}</div>
        <div class="kpi-sub">Across recorded audits</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Active Policy Controls</div>
        <div class="kpi-value">${controls.length}</div>
        <div class="kpi-sub">${this.state.policies.length} RBI &amp; Internal policies</div>
      </div>
    `;

    // Domain coverage breakdown
    document.getElementById("dash-control-total").textContent = `${controls.length} Controls`;
    const byDomain = {};
    controls.forEach((c) => {
      byDomain[c.domain] = (byDomain[c.domain] || 0) + 1;
    });
    const maxCnt = Math.max(1, ...Object.values(byDomain));
    document.getElementById("dash-domain-bars").innerHTML = Object.entries(byDomain)
      .map(
        ([domain, cnt]) => `
        <div>
          <div class="domain-row-top">
            <span>${this.esc(domain)}</span>
            <span class="muted small">${cnt} controls</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${Math.round((cnt / maxCnt) * 100)}%"></div>
          </div>
        </div>
      `
      )
      .join("");

    // Recent audits
    const recentEl = document.getElementById("dash-recent-audits");
    if (!audits.length) {
      recentEl.innerHTML = `
        <p class="muted">No audits executed yet. Click <strong>Run New Audit</strong> and test one of the preloaded RBI policy samples.</p>
      `;
    } else {
      recentEl.innerHTML = audits
        .slice(0, 5)
        .map(
          (a) => `
          <div class="audit-item" style="margin-bottom:10px" onclick="app.openAudit('${a.id}')">
            <div class="audit-item-head">
              <span>${this.esc(a.document_name)}</span>
              <span class="badge badge-${this.slug(a.risk_level)}">${a.overall_score}% · ${this.esc(a.risk_level)}</span>
            </div>
            <div class="audit-item-meta">
              <span>${this.esc((a.frameworks || []).join(" + "))}</span>
              <span>${new Date(a.created_at).toLocaleString()}</span>
            </div>
          </div>
        `
        )
        .join("");
    }
  },

  renderSamples() {
    const container = document.getElementById("sample-buttons");
    container.innerHTML = this.state.samples
      .map(
        (s) =>
          `<button class="chip" onclick="app.loadSample('${this.esc(s.id)}')">${this.esc(s.title)}</button>`
      )
      .join("");
  },

  loadSample(sampleId) {
    const found = this.state.samples.find((s) => s.id === sampleId);
    if (!found) return;
    document.getElementById("audit-doc-name").value = found.filename;
    document.getElementById("audit-text-content").value = found.content;
    this.state.selectedFileBase64 = null;
    this.state.selectedFileName = "";
    document.getElementById("selected-file-pill").classList.add("hidden");
    this.toast(`Loaded sample: ${found.title}`);
  },

  clearAuditForm() {
    document.getElementById("audit-doc-name").value = "";
    document.getElementById("audit-text-content").value = "";
    this.state.selectedFileBase64 = null;
    this.state.selectedFileName = "";
    document.getElementById("selected-file-pill").classList.add("hidden");
  },

  async submitAudit() {
    const docName =
      document.getElementById("audit-doc-name").value.trim() ||
      this.state.selectedFileName ||
      "Uploaded_Policy.md";
    const textContent = document.getElementById("audit-text-content").value.trim();
    const frameworks = Array.from(document.querySelectorAll('input[name="fw"]:checked')).map((el) => el.value);
    const useLive = document.getElementById("audit-use-live").checked;

    if (!textContent && !this.state.selectedFileBase64) {
      this.toast("Please paste policy text, load a sample, or upload a file.");
      return;
    }
    if (!frameworks.length) {
      this.toast("Select at least one policy framework (RBI or Internal).");
      return;
    }

    const btn = document.getElementById("run-audit-btn");
    const banner = document.getElementById("audit-running-banner");
    const steps = document.querySelectorAll(".pipeline-step");
    btn.disabled = true;
    banner.classList.remove("hidden");

    // Animate pipeline stages
    let stepIdx = 0;
    steps.forEach((s) => s.classList.remove("active", "done"));
    const timer = setInterval(() => {
      if (stepIdx > 0 && steps[stepIdx - 1]) {
        steps[stepIdx - 1].classList.remove("active");
        steps[stepIdx - 1].classList.add("done");
      }
      if (stepIdx < steps.length) {
        steps[stepIdx].classList.add("active");
        stepIdx += 1;
      }
    }, 220);

    try {
      const res = await this.api("/api/audits", {
        method: "POST",
        body: JSON.stringify({
          document_name: docName,
          text_content: textContent || null,
          file_base64: textContent ? null : this.state.selectedFileBase64,
          frameworks,
          use_live_llm: useLive,
        }),
      });
      clearInterval(timer);
      steps.forEach((s) => {
        s.classList.remove("active");
        s.classList.add("done");
      });

      await this.refreshAll();
      this.state.currentAudit = res.audit;
      this.renderAuditDetail();
      this.navigate("audits");
      this.toast(`Audit completed: ${res.audit.overall_score}% (${res.audit.risk_level} Risk)`);
    } catch (err) {
      clearInterval(timer);
      this.toast(`Audit failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      banner.classList.add("hidden");
    }
  },

  renderAuditHistory() {
    const list = document.getElementById("audit-history-list");
    document.getElementById("audit-list-count").textContent = this.state.audits.length;
    if (!this.state.audits.length) {
      list.innerHTML = `<p class="muted small">No audits recorded yet.</p>`;
      return;
    }
    const activeId = this.state.currentAudit?.id;
    list.innerHTML = this.state.audits
      .map(
        (a) => `
        <div class="audit-item ${a.id === activeId ? "active" : ""}" onclick="app.openAudit('${a.id}')">
          <div class="audit-item-head">
            <span>${this.esc(a.document_name)}</span>
            <span class="badge badge-${this.slug(a.risk_level)}">${a.overall_score}%</span>
          </div>
          <div class="audit-item-meta">
            <span>${this.esc(a.risk_level)} Risk</span>
            <span>NC: ${(a.counts || {})["Non-Compliant"] || 0}</span>
          </div>
        </div>
      `
      )
      .join("");
  },

  async openAudit(auditId) {
    try {
      const res = await this.api(`/api/audits/${auditId}`);
      this.state.currentAudit = res.audit;
      this.renderAuditHistory();
      this.renderAuditDetail();
      this.navigate("audits");
    } catch (err) {
      this.toast(`Error loading audit: ${err.message}`);
    }
  },

  renderAuditDetail() {
    const panel = document.getElementById("audit-detail-panel");
    const a = this.state.currentAudit;
    if (!a) return;

    const c = a.counts || {};
    const scoreColor =
      a.overall_score >= 85 ? "var(--success)" : a.overall_score >= 60 ? "var(--warning)" : "var(--danger)";

    panel.innerHTML = `
      <div class="card" style="margin-bottom:16px">
        <div class="audit-summary-banner">
          <div class="score-ring-box">
            <div class="score-circle" style="border-color:${scoreColor}; color:${scoreColor}">
              ${a.overall_score}%
            </div>
            <div>
              <h2 style="margin:0">${this.esc(a.document_name)}</h2>
              <div class="muted small">
                Engine: <strong>${this.esc(a.ai_mode)}</strong> · Frameworks: ${this.esc((a.frameworks || []).join(", "))}
              </div>
              <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">
                <span class="badge badge-${this.slug(a.risk_level)}">${this.esc(a.risk_level)} Risk</span>
                <span class="badge badge-compliant">${c["Compliant"] || 0} Compliant</span>
                <span class="badge badge-partial">${c["Partial"] || 0} Partial</span>
                <span class="badge badge-non-compliant">${c["Non-Compliant"] || 0} Non-Compliant</span>
                <span class="badge badge-not-applicable">${c["Not Applicable"] || 0} N/A</span>
              </div>
            </div>
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <a class="btn btn-ghost btn-sm" href="/api/audits/${a.id}/export?format=markdown">Export Markdown</a>
            <a class="btn btn-ghost btn-sm" href="/api/audits/${a.id}/export?format=json">Export JSON</a>
            <button class="btn btn-primary btn-sm" onclick="app.askCopilotAboutAudit('${a.id}')">Ask Copilot</button>
            <button class="btn btn-danger-ghost btn-sm" onclick="app.deleteAudit('${a.id}')">Delete</button>
          </div>
        </div>
        <p style="margin:14px 0 0; font-size:0.92rem">${this.esc(a.summary)}</p>

        <details style="margin-top:14px">
          <summary style="cursor:pointer; font-weight:600; font-size:0.86rem">View Agentic Workflow Execution Trace (${(a.agent_trace || []).length} steps)</summary>
          <div style="margin-top:10px; display:grid; gap:8px;">
            ${(a.agent_trace || [])
              .map(
                (t) => `
              <div class="ctrl-mini">
                <strong>Step ${t.step}: ${this.esc(t.agent)}</strong>
                <span class="badge badge-info">${this.esc(t.tool)}</span>
                <span class="muted small">(${t.duration_ms} ms)</span>
                <div class="muted small" style="margin-top:3px">${this.esc(t.observation)}</div>
              </div>
            `
              )
              .join("")}
          </div>
        </details>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Compliance Checklist Matrix (${(a.findings || []).length} Controls)</h3>
        </div>
        <div class="filters-bar">
          <select id="flt-status" onchange="app.renderFindingsList()">
            <option value="">All Statuses</option>
            <option value="Non-Compliant">Non-Compliant</option>
            <option value="Partial">Partial</option>
            <option value="Compliant">Compliant</option>
            <option value="Not Applicable">Not Applicable</option>
          </select>
          <select id="flt-framework" onchange="app.renderFindingsList()">
            <option value="">All Frameworks</option>
            <option value="RBI">RBI</option>
            <option value="Internal">Internal</option>
          </select>
          <select id="flt-severity" onchange="app.renderFindingsList()">
            <option value="">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <input type="text" id="flt-query" placeholder="Filter by keyword or code..." oninput="app.renderFindingsList()" />
        </div>
        <div id="findings-container"></div>
      </div>
    `;
    this.renderFindingsList();
  },

  renderFindingsList() {
    const a = this.state.currentAudit;
    const container = document.getElementById("findings-container");
    if (!a || !container) return;

    const st = document.getElementById("flt-status")?.value || "";
    const fw = document.getElementById("flt-framework")?.value || "";
    const sev = document.getElementById("flt-severity")?.value || "";
    const q = (document.getElementById("flt-query")?.value || "").toLowerCase();

    const filtered = (a.findings || []).filter((f) => {
      const eff = f.reviewer_status || f.status;
      if (st && eff !== st) return false;
      if (fw && f.framework !== fw) return false;
      if (sev && f.severity !== sev) return false;
      if (q && !`${f.control_code} ${f.title} ${f.domain} ${f.evidence} ${f.reasoning}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    if (!filtered.length) {
      container.innerHTML = `<p class="muted">No checklist items match the current filters.</p>`;
      return;
    }

    container.innerHTML = filtered
      .map((f) => {
        const eff = f.reviewer_status || f.status;
        const overridden = Boolean(f.reviewer_status);
        return `
        <div class="finding-card">
          <div class="finding-header" onclick="this.nextElementSibling.classList.toggle('hidden')">
            <div>
              <div class="finding-code">${this.esc(f.control_code)} · ${this.esc(f.framework)} · ${this.esc(f.domain)}</div>
              <div class="finding-title">${this.esc(f.title)}</div>
            </div>
            <div class="finding-badges">
              <span class="badge badge-${this.slug(f.severity)}">${this.esc(f.severity)}</span>
              <span class="badge badge-${this.slug(eff)}">${this.esc(eff)}${overridden ? " (Reviewed)" : ""}</span>
              <span class="badge badge-neutral">${Math.round(f.confidence * 100)}% conf</span>
            </div>
          </div>
          <div class="finding-body ${eff === "Non-Compliant" || eff === "Partial" ? "" : "hidden"}">
            <div><strong>Requirement:</strong> ${this.esc(f.requirement)}</div>
            <div>
              <strong>Matched Document Evidence:</strong>
              <div class="evidence-box">${this.esc(f.evidence)}</div>
            </div>
            <div><strong>AI Reasoning:</strong> ${this.esc(f.reasoning)}</div>
            <div class="remediation-box"><strong>Remediation Guidance:</strong> ${this.esc(f.remediation)}</div>
            <div class="review-box">
              <strong class="small">Human Sign-off:</strong>
              <select id="rev-status-${f.id}">
                <option value="">Keep AI Verdict (${this.esc(f.status)})</option>
                <option value="Compliant" ${f.reviewer_status === "Compliant" ? "selected" : ""}>Override: Compliant</option>
                <option value="Partial" ${f.reviewer_status === "Partial" ? "selected" : ""}>Override: Partial</option>
                <option value="Non-Compliant" ${f.reviewer_status === "Non-Compliant" ? "selected" : ""}>Override: Non-Compliant</option>
                <option value="Not Applicable" ${f.reviewer_status === "Not Applicable" ? "selected" : ""}>Override: Not Applicable</option>
              </select>
              <input type="text" id="rev-notes-${f.id}" value="${this.esc(f.reviewer_notes || "")}" placeholder="Reviewer justification or ticket link (e.g. JIRA-402)..." />
              <button class="btn btn-primary btn-sm" onclick="app.saveFindingReview('${f.id}')">Save Review</button>
            </div>
          </div>
        </div>
      `;
      })
      .join("");
  },

  async saveFindingReview(findingId) {
    const status = document.getElementById(`rev-status-${findingId}`).value;
    const notes = document.getElementById(`rev-notes-${findingId}`).value;
    try {
      const res = await this.api(`/api/findings/${findingId}`, {
        method: "PATCH",
        body: JSON.stringify({ reviewer_status: status, reviewer_notes: notes }),
      });
      await this.openAudit(this.state.currentAudit.id);
      await this.refreshAll();
      this.toast(`Review saved · Updated Score: ${res.audit_metrics.overall_score}%`);
    } catch (err) {
      this.toast(`Review error: ${err.message}`);
    }
  },

  async deleteAudit(auditId) {
    try {
      await this.api(`/api/audits/${auditId}`, { method: "DELETE" });
      if (this.state.currentAudit?.id === auditId) this.state.currentAudit = null;
      await this.refreshAll();
      document.getElementById("audit-detail-panel").innerHTML = `
        <div class="card empty-state"><h3>Audit Deleted</h3><p class="muted">Select another audit or run a new one.</p></div>
      `;
      this.toast("Audit deleted.");
    } catch (err) {
      this.toast(`Delete failed: ${err.message}`);
    }
  },

  renderPolicies() {
    const container = document.getElementById("policies-container");
    const q = (document.getElementById("policy-search")?.value || "").toLowerCase();
    const filtered = this.state.policies.filter(
      (p) => !q || `${p.code} ${p.title} ${p.domain} ${p.summary}`.toLowerCase().includes(q)
    );
    container.innerHTML = filtered
      .map((p) => {
        const ctrls = this.state.controls.filter((c) => c.policy_id === p.id);
        return `
        <div class="policy-item">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
            <div>
              <div class="finding-code">${this.esc(p.code)} · ${this.esc(p.framework)} · ${this.esc(p.domain)}</div>
              <strong>${this.esc(p.title)}</strong>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <span class="badge badge-info">${ctrls.length} Controls</span>
              ${!p.is_builtin ? `<button class="btn btn-danger-ghost btn-sm" onclick="app.deletePolicy('${p.id}')">Delete</button>` : ""}
            </div>
          </div>
          <p class="muted small" style="margin-top:6px">${this.esc(p.summary)}</p>
          <details style="margin-top:8px">
            <summary class="small" style="cursor:pointer; font-weight:600">Inspect Checklist Controls</summary>
            <div class="policy-controls-preview">
              ${ctrls
                .map(
                  (c) => `
                <div class="ctrl-mini">
                  <strong>${this.esc(c.code)}</strong> (${this.esc(c.severity)}): ${this.esc(c.title)}
                  <div class="muted small">${this.esc(c.requirement)}</div>
                </div>
              `
                )
                .join("")}
            </div>
          </details>
        </div>
      `;
      })
      .join("");
  },

  async createPolicy() {
    const title = document.getElementById("new-pol-title").value.trim();
    const code = document.getElementById("new-pol-code").value.trim();
    const framework = document.getElementById("new-pol-framework").value;
    const domain = document.getElementById("new-pol-domain").value.trim();
    const full_text = document.getElementById("new-pol-text").value.trim();
    if (!title || !full_text) {
      this.toast("Policy Title and Clauses are required.");
      return;
    }
    try {
      const res = await this.api("/api/policies", {
        method: "POST",
        body: JSON.stringify({ title, code, framework, domain, full_text }),
      });
      document.getElementById("new-pol-title").value = "";
      document.getElementById("new-pol-code").value = "";
      document.getElementById("new-pol-text").value = "";
      await this.refreshAll();
      this.toast(`Policy added with ${res.policy.controls.length} generated controls.`);
    } catch (err) {
      this.toast(`Failed to add policy: ${err.message}`);
    }
  },

  async deletePolicy(policyId) {
    try {
      await this.api(`/api/policies/${policyId}`, { method: "DELETE" });
      await this.refreshAll();
      this.toast("Custom policy deleted.");
    } catch (err) {
      this.toast(`Delete error: ${err.message}`);
    }
  },

  renderCopilotAuditSelect() {
    const sel = document.getElementById("copilot-audit-select");
    const prev = sel.value;
    sel.innerHTML =
      `<option value="">General Policy Knowledge Base (No Audit)</option>` +
      this.state.audits
        .map((a) => `<option value="${a.id}">${this.esc(a.document_name)} (${a.overall_score}%)</option>`)
        .join("");
    if (prev && this.state.audits.some((a) => a.id === prev)) sel.value = prev;
  },

  askCopilotAboutAudit(auditId) {
    this.navigate("copilot");
    document.getElementById("copilot-audit-select").value = auditId;
    this.loadChatHistory();
  },

  async loadChatHistory() {
    const auditId = document.getElementById("copilot-audit-select").value;
    try {
      const res = await this.api(`/api/chat?audit_id=${encodeURIComponent(auditId)}`);
      this.renderChatMessages(res.messages || []);
    } catch (err) {
      this.toast(`Chat load error: ${err.message}`);
    }
  },

  renderChatMessages(messages) {
    const box = document.getElementById("chat-messages");
    if (!messages.length) {
      box.innerHTML = `
        <div class="chat-msg assistant">
          <strong>Compliance Copilot Ready.</strong> Ask me about any RBI Master Direction (KYC, Digital Lending, Cyber Security, Data Localization, Outsourcing), internal policy rule, or remediation clause for a selected audit.
        </div>
      `;
      return;
    }
    box.innerHTML = messages
      .map((m) => {
        const toolsHtml = (m.tool_calls || []).length
          ? `<div class="tool-trace-inline">
              ${m.tool_calls.map((t) => `<span class="badge badge-neutral">Tool: ${this.esc(t.tool)}</span>`).join("")}
              ${(m.citations || []).map((c) => `<span class="badge badge-info">${this.esc(c.code)}</span>`).join("")}
            </div>`
          : "";
        return `
          <div class="chat-msg ${m.role}">
            <div>${this.formatMarkdownLight(m.content)}</div>
            ${toolsHtml}
          </div>
        `;
      })
      .join("");
    box.scrollTop = box.scrollHeight;
  },

  askQuickPrompt(text) {
    document.getElementById("chat-input").value = text;
    this.sendChat();
  },

  async sendChat() {
    const input = document.getElementById("chat-input");
    const btn = document.getElementById("chat-send-btn");
    const question = input.value.trim();
    const auditId = document.getElementById("copilot-audit-select").value;
    if (!question) return;

    input.value = "";
    btn.disabled = true;
    try {
      await this.api("/api/chat", {
        method: "POST",
        body: JSON.stringify({ question, audit_id: auditId }),
      });
      await this.loadChatHistory();
    } catch (err) {
      this.toast(`Copilot error: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  },

  renderSettings() {
    const s = this.state.settings;
    if (!s) return;
    document.getElementById("set-provider").value = s.llm_provider || "builtin";
    document.getElementById("set-gemini-key").value = s.gemini_api_key_masked || "";
    document.getElementById("set-gemini-model").value = s.gemini_model || "gemini-2.5-flash";
    document.getElementById("set-openai-base").value = s.llm_base_url || "https://api.openai.com/v1";
    document.getElementById("set-openai-key").value = s.openai_api_key_masked || "";
    document.getElementById("set-openai-model").value = s.openai_model || "gpt-4o-mini";
    this.toggleProviderFields();
  },

  toggleProviderFields() {
    const provider = document.getElementById("set-provider").value;
    document.getElementById("gemini-fields").classList.toggle("hidden", provider !== "gemini");
    document.getElementById("openai-fields").classList.toggle("hidden", provider !== "openai");
  },

  async saveSettings() {
    const payload = {
      llm_provider: document.getElementById("set-provider").value,
      gemini_api_key: document.getElementById("set-gemini-key").value,
      gemini_model: document.getElementById("set-gemini-model").value,
      llm_base_url: document.getElementById("set-openai-base").value,
      openai_api_key: document.getElementById("set-openai-key").value,
      openai_model: document.getElementById("set-openai-model").value,
    };
    try {
      const res = await this.api("/api/settings", { method: "POST", body: JSON.stringify(payload) });
      this.state.settings = res.settings;
      this.renderEngineBadge();
      const fb = document.getElementById("settings-feedback");
      fb.className = "settings-feedback ok";
      fb.textContent = `Saved! Active engine: ${res.settings.active_label}`;
      fb.classList.remove("hidden");
    } catch (err) {
      this.toast(`Settings error: ${err.message}`);
    }
  },

  async testConnection() {
    await this.saveSettings();
    const fb = document.getElementById("settings-feedback");
    try {
      const res = await this.api("/api/settings/test", { method: "POST", body: "{}" });
      fb.className = `settings-feedback ${res.ok ? "ok" : "err"}`;
      fb.textContent = res.message;
      fb.classList.remove("hidden");
    } catch (err) {
      fb.className = "settings-feedback err";
      fb.textContent = err.message;
      fb.classList.remove("hidden");
    }
  },

  slug(str) {
    return String(str || "neutral").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  },

  esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  formatMarkdownLight(text) {
    const safe = this.esc(text);
    return safe
      .replace(/^### (.+)$/gm, "<strong>$1</strong>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br/>");
  },
};

window.addEventListener("DOMContentLoaded", () => app.init());
