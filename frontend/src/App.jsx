import React, { useCallback, useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  FileText,
  Upload,
  LogOut,
  Plus,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Trash2,
  ClipboardList,
  ShieldCheck,
  History,
  Edit3,
  Send,
  Lock,
} from "lucide-react";

const API_URL = (
  import.meta.env.VITE_API_URL || "/api/v1"
).replace(/\/$/, "");

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const supabase =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

// Always retrieve the latest session and attach its access token.
async function apiRequest(path, options = {}) {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${session.access_token}`);

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (response.status === 401) {
    throw new Error(
      "Backend rejected the access token. Please check authentication.",
    );
  }

  if (!response.ok) {
    const detail = typeof data === "object" ? data?.detail : data;

    throw new Error(
      typeof detail === "string"
        ? detail
        : JSON.stringify(detail || "Request failed"),
    );
  }

  return data;
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString();
}

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function money(value, currency = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

// Backend may send "DRAFT" or "draft"; compare in lowercase everywhere.
function normalizeStatus(status) {
  return (status || "").toLowerCase();
}

function StatusBadge({ status }) {
  const value = normalizeStatus(status) || "draft";

  return (
    <span className={`status-badge status-${value}`}>
      {value.replaceAll("_", " ")}
    </span>
  );
}

// ---------------- AUTHENTICATION ----------------

function AuthScreen() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    setError("");
    setMessage("");
    setLoading(true);

    try {
      if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
          },
        });

        if (authError) throw authError;

        if (data.session) {
          setMessage("Account created successfully. You are signed in.");
        } else {
          setMessage(
            "Account created. If email confirmation is enabled in Supabase, complete it before signing in.",
          );
        }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (authError) throw authError;
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-mark">
          <FileText size={25} />
        </div>

        <h1>PO Approval System</h1>
        <p className="muted">
          Manage purchase orders and approvals in one place.
        </p>

        <div className="auth-tabs">
          <button
            type="button"
            className={mode === "login" ? "active" : ""}
            onClick={() => {
              setMode("login");
              setError("");
              setMessage("");
            }}
          >
            Sign in
          </button>

          <button
            type="button"
            className={mode === "signup" ? "active" : ""}
            onClick={() => {
              setMode("signup");
              setError("");
              setMessage("");
            }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === "signup" && (
            <label>
              Full name
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
                required
              />
            </label>
          )}

          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              minLength={6}
              required
            />
          </label>

          {error && <div className="alert error">{error}</div>}
          {message && <div className="alert success">{message}</div>}

          <button className="primary-button full-width" disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}

// ---------------- APPROVER DASHBOARD ----------------

function ApproverDashboard({ profile, onLogout }) {
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [success, setSuccess] = useState("");

  const [selected, setSelected] = useState(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [pdfError, setPdfError] = useState("");
  const [opening, setOpening] = useState(false);

  const [rejectReason, setRejectReason] = useState("");
  const [deciding, setDeciding] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setPageError("");

    try {
      const response = await apiRequest("/purchase-orders/approval-queue");
      setQueue(response.items || []);
    } catch (err) {
      setPageError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  function closeDetails() {
    setSelected(null);
    setPdfUrl("");
    setPdfError("");
    setRejectReason("");
  }

  async function openOrder(id) {
    closeDetails();
    setOpening(true);
    setPageError("");
    setSuccess("");

    try {
      const po = await apiRequest(`/purchase-orders/${id}`);
      setSelected(po);

      if (po.document_path) {
        try {
          const doc = await apiRequest(`/purchase-orders/${id}/document-url`);
          setPdfUrl(doc.url);
        } catch (err) {
          setPdfError(err.message);
        }
      } else {
        setPdfError("No PDF is attached to this purchase order.");
      }
    } catch (err) {
      setPageError(err.message);
    } finally {
      setOpening(false);
    }
  }

  async function decide(decision) {
    if (!selected) return;

    const comments = rejectReason.trim();

    if (decision === "reject" && !comments) {
      setPageError("Please enter a rejection reason.");
      return;
    }

    const label = decision === "approve" ? "Approve" : "Reject";
    if (!window.confirm(`${label} ${selected.po_number}?`)) return;

    setDeciding(true);
    setPageError("");
    setSuccess("");

    try {
      const result = await apiRequest(
        `/purchase-orders/${selected.id}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            comments: comments || null,
          }),
        },
      );

      setSuccess(
        `${selected.po_number} is now ${normalizeStatus(result.status).replaceAll("_", " ")}.`,
      );
      closeDetails();
      await loadQueue();
    } catch (err) {
      setPageError(err.message);
      // The PO may have been decided by someone else; refresh the list.
      await loadQueue();
    } finally {
      setDeciding(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark small">
            <FileText size={20} />
          </div>
          <span>PO Manager</span>
        </div>

        <div className="sidebar-nav">
          <button
            type="button"
            className="nav-item active"
            style={{
              background: "transparent",
              border: 0,
              width: "100%",
              textAlign: "left",
              cursor: "default",
              font: "inherit",
            }}
          >
            <ShieldCheck size={18} /> Approval Workflow
          </button>
        </div>

        <div className="sidebar-user">
          <div className="avatar">
            {(profile?.full_name || profile?.email || "U")
              .charAt(0)
              .toUpperCase()}
          </div>

          <div className="user-info">
            <strong>{profile?.full_name || profile?.email || "User"}</strong>
            <span>{profile?.role}</span>
          </div>

          <button className="icon-button" onClick={onLogout} title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">WORKSPACE / APPROVALS</span>
            <h1>Approver dashboard</h1>
          </div>
        </header>

        {pageError && (
          <div className="alert error">
            <AlertCircle size={17} />
            {pageError}
          </div>
        )}

        {success && (
          <div className="alert success">
            <CheckCircle size={17} />
            {success}
          </div>
        )}

        {selected && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>{selected.po_number}</h2>
                <p>
                  Submitted by {selected.creator_name || selected.creator_email}
                </p>
              </div>

              <button
                className="icon-button"
                onClick={closeDetails}
                title="Close"
              >
                ×
              </button>
            </div>

            <div className="form-grid">
              <div>
                <strong>Vendor</strong>
                <p>{selected.vendor_name}</p>
              </div>
              <div>
                <strong>Vendor address</strong>
                <p>{selected.vendor_address || "—"}</p>
              </div>
              <div>
                <strong>Buyer</strong>
                <p>{selected.buyer_name || "—"}</p>
              </div>
              <div>
                <strong>Status</strong>
                <p>
                  <StatusBadge status={selected.status} />
                </p>
              </div>
              <div>
                <strong>Issue date</strong>
                <p>{formatDate(selected.issue_date)}</p>
              </div>
              <div>
                <strong>Delivery date</strong>
                <p>{formatDate(selected.delivery_date)}</p>
              </div>
            </div>

            <h3>Line items</h3>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Quantity</th>
                    <th>Unit price</th>
                    <th>Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {(selected.line_items || []).map((item) => (
                    <tr key={item.id}>
                      <td>{item.description}</td>
                      <td>{Number(item.quantity)}</td>
                      <td>{money(item.unit_price, selected.currency)}</td>
                      <td>{money(item.line_total, selected.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p>
              Subtotal: {money(selected.subtotal, selected.currency)} · Tax:{" "}
              {money(selected.tax_amount, selected.currency)} ·{" "}
              <strong>
                Total: {money(selected.total_amount, selected.currency)}
              </strong>
            </p>

            <div className="history-box">
              <h3>Complete PO history</h3>
              {(selected.history || []).length === 0 ? (
                <p className="muted">
                  No history events are available for this purchase order.
                </p>
              ) : (
                <ol className="history-list">
                  {selected.history.map((entry) => (
                    <li key={entry.id}>
                      <strong>{entry.action_label || entry.action}</strong>
                      <div>
                        {entry.actor_name || entry.actor_email || "System"}
                        {entry.actor_email && entry.actor_name
                          ? ` (${entry.actor_email})`
                          : ""}
                      </div>
                      <small>{formatDateTime(entry.created_at)}</small>
                      {entry.comments && <p>{entry.comments}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <h3>Original PDF</h3>
            {pdfError && <div className="alert error">{pdfError}</div>}
            {pdfUrl && (
              <>
                <p>
                  <a href={pdfUrl} target="_blank" rel="noreferrer">
                    Open PDF in a new tab
                  </a>{" "}
                  (link expires in 5 minutes)
                </p>
                <iframe
                  src={pdfUrl}
                  title={`PDF for ${selected.po_number}`}
                  style={{
                    width: "100%",
                    height: "600px",
                    border: "1px solid #ddd",
                  }}
                />
              </>
            )}

            <h3>Decision</h3>
            <label>
              Rejection reason (required to reject)
              <textarea
                rows={3}
                maxLength={2000}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why this purchase order is rejected"
                style={{ width: "100%" }}
              />
            </label>

            <div className="form-actions">
              <button
                className="secondary-button"
                onClick={() => decide("reject")}
                disabled={deciding || !rejectReason.trim()}
              >
                Reject
              </button>

              <button
                className="primary-button"
                onClick={() => decide("approve")}
                disabled={deciding}
              >
                {deciding ? "Saving..." : "Approve"}
              </button>
            </div>
          </section>
        )}

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Pending approval</h2>
              <p>Purchase orders submitted by employees.</p>
            </div>

            <button
              className="secondary-button"
              onClick={loadQueue}
              disabled={loading}
            >
              <RefreshCw size={16} className={loading ? "spin" : ""} />
              Refresh
            </button>
          </div>

          {loading && queue.length === 0 ? (
            <div className="empty-state">
              <RefreshCw className="spin" size={24} />
              <p>Loading...</p>
            </div>
          ) : queue.length === 0 ? (
            <div className="empty-state">
              <ClipboardList size={36} />
              <h3>Nothing to approve</h3>
              <p>New submissions will appear here.</p>
            </div>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>PO number</th>
                    <th>Vendor</th>
                    <th>Submitted by</th>
                    <th>Total amount</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((order) => (
                    <tr key={order.id}>
                      <td className="po-number">{order.po_number}</td>
                      <td>{order.vendor_name}</td>
                      <td>{order.creator_name || order.creator_email}</td>
                      <td>{money(order.total_amount, order.currency)}</td>
                      <td>
                        <StatusBadge status={order.status} />
                      </td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => openOrder(order.id)}
                          disabled={opening || deciding}
                        >
                          {selected?.id === order.id ? "Viewing" : "Review"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="footer">
          PO Approval System · Secure purchase-order workflow
        </footer>
      </main>
    </div>
  );
}

// ---------------- DASHBOARD ----------------

function Dashboard({ onLogout }) {
  const [profile, setProfile] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const [pageError, setPageError] = useState("");
  const [success, setSuccess] = useState("");

  const [showUpload, setShowUpload] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [storagePath, setStoragePath] = useState("");
  const [extracted, setExtracted] = useState(null);

  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submittingId, setSubmittingId] = useState(null);
  const [inspectedOrder, setInspectedOrder] = useState(null);
  const [editingOrder, setEditingOrder] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [activePage, setActivePage] = useState("dashboard");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setPageError("");

    try {
      const [me, poResponse] = await Promise.all([
        apiRequest("/auth/me"),
        apiRequest("/purchase-orders/?page_size=100"),
      ]);

      setProfile(me);

      setOrders(
        Array.isArray(poResponse) ? poResponse : poResponse.items || [],
      );
    } catch (err) {
      setPageError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Upload and extract PDF.
  async function uploadAndExtract(event) {
    event.preventDefault();

    if (!selectedFile) return;

    if (selectedFile.size > 5 * 1024 * 1024) {
      setSuccess("");
      setPageError("PDF size must not exceed 5 MB.");
      return;
    }

    setProcessing(true);
    setPageError("");
    setSuccess("");
    setExtracted(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const uploadResult = await apiRequest("/uploads/", {
        method: "POST",
        body: formData,
      });

      const path = uploadResult.storage_path;
      setStoragePath(path);

      const extractionResult = await apiRequest(
        `/uploads/extract/${path.split("/").map(encodeURIComponent).join("/")}`,
        { method: "POST" },
      );

      setExtracted({
        ...extractionResult.data,
        document_path: path,
      });

      if (extractionResult.status === "manual_entry_required") {
        setPageError(extractionResult.message);
      } else {
        setSuccess(
          extractionResult.message ||
            "Document extracted. Review the fields below.",
        );
      }
    } catch (err) {
      setPageError(err.message);
    } finally {
      setProcessing(false);
    }
  }

  function updateExtracted(field, value) {
    setExtracted((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  function updateLineItem(index, field, value) {
    setExtracted((previous) => ({
      ...previous,
      line_items: previous.line_items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    }));
  }

  function addLineItem() {
    setExtracted((previous) => ({
      ...previous,
      line_items: [
        ...(previous.line_items || []),
        {
          description: "",
          quantity: 1,
          unit_price: 0,
        },
      ],
    }));
  }

  function removeLineItem(index) {
    setExtracted((previous) => ({
      ...previous,
      line_items: previous.line_items.filter(
        (_, itemIndex) => itemIndex !== index,
      ),
    }));
  }

  // Save reviewed PO as a draft.
  async function saveDraft(event) {
    event.preventDefault();

    if (!extracted) return;

    setSaving(true);
    setPageError("");
    setSuccess("");

    try {
      const payload = {
        po_number: extracted.po_number,
        vendor_name: extracted.vendor_name,
        vendor_address: extracted.vendor_address || null,
        buyer_name: extracted.buyer_name || null,
        issue_date: extracted.issue_date || null,
        delivery_date: extracted.delivery_date || null,
        currency: extracted.currency || "INR",
        tax_amount: Number(extracted.tax_amount || 0),
        document_path: storagePath,
        line_items: (extracted.line_items || []).map((item) => ({
          description: item.description,
          quantity: Number(item.quantity || 0),
          unit_price: Number(item.unit_price || 0),
        })),
      };

      if (!payload.po_number || !payload.vendor_name) {
        throw new Error("PO number and vendor name are required.");
      }

      if (
        payload.line_items.length === 0 ||
        payload.line_items.some(
          (item) =>
            !item.description || item.quantity <= 0 || item.unit_price < 0,
        )
      ) {
        throw new Error(
          "Add at least one valid line item with a description and positive quantity.",
        );
      }

      await apiRequest("/purchase-orders/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      setSuccess("Purchase order saved as a draft.");

      setExtracted(null);
      setSelectedFile(null);
      setStoragePath("");
      setShowUpload(false);

      await loadDashboard();
    } catch (err) {
      setPageError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function inspectOrder(orderId) {
    setPageError("");
    setSuccess("");
    setEditingOrder(null);

    try {
      const [detail, historyResponse] = await Promise.all([
        apiRequest(`/purchase-orders/${orderId}`),
        apiRequest(`/purchase-orders/${orderId}/history`),
      ]);
      setInspectedOrder({
        ...detail,
        history: historyResponse.history || detail.history || [],
      });
      setActivePage("details");
    } catch (err) {
      setPageError(err.message);
    }
  }

  async function openEditOrder(order) {
    const status = normalizeStatus(order.status);
    if (status !== "draft" && status !== "rejected") {
      setPageError(
        `Purchase orders in ${status.replaceAll("_", " ")} status are locked and cannot be edited.`,
      );
      return;
    }

    setPageError("");
    setSuccess("");

    try {
      const detail = await apiRequest(`/purchase-orders/${order.id}`);
      setEditingOrder({
        id: detail.id,
        po_number: detail.po_number,
        status: detail.status,
        vendor_name: detail.vendor_name || "",
        vendor_address: detail.vendor_address || "",
        buyer_name: detail.buyer_name || "",
        issue_date: detail.issue_date ? detail.issue_date.slice(0, 10) : "",
        delivery_date: detail.delivery_date
          ? detail.delivery_date.slice(0, 10)
          : "",
        currency: detail.currency || "INR",
        tax_amount: detail.tax_amount ?? 0,
        line_items:
          detail.line_items && detail.line_items.length > 0
            ? detail.line_items.map((item) => ({
                description: item.description || "",
                quantity: Number(item.quantity ?? 1),
                unit_price: Number(item.unit_price ?? 0),
              }))
            : [{ description: "", quantity: 1, unit_price: 0 }],
      });
    } catch (err) {
      setPageError(err.message);
    }
  }

  function updateEditField(field, value) {
    setEditingOrder((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  function updateEditLineItem(index, field, value) {
    setEditingOrder((prev) =>
      prev
        ? {
            ...prev,
            line_items: prev.line_items.map((item, idx) =>
              idx === index ? { ...item, [field]: value } : item,
            ),
          }
        : prev,
    );
  }

  function addEditLineItem() {
    setEditingOrder((prev) =>
      prev
        ? {
            ...prev,
            line_items: [
              ...prev.line_items,
              { description: "", quantity: 1, unit_price: 0 },
            ],
          }
        : prev,
    );
  }

  function removeEditLineItem(index) {
    setEditingOrder((prev) =>
      prev
        ? {
            ...prev,
            line_items: prev.line_items.filter((_, idx) => idx !== index),
          }
        : prev,
    );
  }

  async function saveOrderEdit(event) {
    event.preventDefault();
    if (!editingOrder) return;

    setSavingEdit(true);
    setPageError("");
    setSuccess("");

    try {
      const payload = {
        vendor_name: editingOrder.vendor_name.trim(),
        vendor_address: editingOrder.vendor_address?.trim() || null,
        buyer_name: editingOrder.buyer_name?.trim() || null,
        issue_date: editingOrder.issue_date || null,
        delivery_date: editingOrder.delivery_date || null,
        currency: (editingOrder.currency || "INR").trim().toUpperCase(),
        tax_amount: Number(editingOrder.tax_amount || 0),
        line_items: (editingOrder.line_items || []).map((item) => ({
          description: item.description.trim(),
          quantity: Number(item.quantity || 0),
          unit_price: Number(item.unit_price || 0),
        })),
      };

      if (!payload.vendor_name) {
        throw new Error("Vendor name is required.");
      }

      if (
        payload.line_items.length === 0 ||
        payload.line_items.some(
          (item) =>
            !item.description || item.quantity <= 0 || item.unit_price < 0,
        )
      ) {
        throw new Error(
          "Add at least one valid line item with a description and positive quantity.",
        );
      }

      const updated = await apiRequest(`/purchase-orders/${editingOrder.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      setSuccess(
        `Updated ${updated.po_number}. You can now resubmit it for approval.`,
      );
      setEditingOrder(null);
      if (inspectedOrder?.id === updated.id) {
        setInspectedOrder(updated);
      }
      await loadDashboard();
    } catch (err) {
      setPageError(err.message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function submitOrder(order) {
    const isResubmit = normalizeStatus(order.status) === "rejected";
    const promptText = isResubmit
      ? `Resubmit ${order.po_number} for approval with its current PO number? It will be locked while pending approval.`
      : `Submit ${order.po_number} for approval? You will not be able to edit it afterwards.`;

    if (!window.confirm(promptText)) {
      return;
    }

    setSubmittingId(order.id);
    setPageError("");
    setSuccess("");

    try {
      const result = await apiRequest(`/purchase-orders/${order.id}/submit`, {
        method: "POST",
      });

      setSuccess(
        result?.message ||
          (isResubmit
            ? "Purchase order resubmitted for approval."
            : "Purchase order submitted for approval."),
      );
      if (inspectedOrder?.id === order.id && result?.purchase_order) {
        setInspectedOrder(result.purchase_order);
      }
      await loadDashboard();
    } catch (err) {
      setPageError(err.message);
    } finally {
      setSubmittingId(null);
    }
  }

  async function deleteOrder(id) {
    if (!window.confirm("Are you sure you want to cancel this draft?")) {
      return;
    }

    setPageError("");
    setSuccess("");

    try {
      await apiRequest(`/purchase-orders/${id}`, {
        method: "DELETE",
      });

      if (inspectedOrder?.id === id) {
        setInspectedOrder(null);
      }
      if (editingOrder?.id === id) {
        setEditingOrder(null);
      }

      setSuccess("Draft purchase order deleted.");
      await loadDashboard();
    } catch (err) {
      setPageError(err.message);
    }
  }

  async function logout() {
    await onLogout();
  }

  if (profile && normalizeStatus(profile.role) === "approver") {
    return <ApproverDashboard profile={profile} onLogout={logout} />;
  }

  const totalValue = orders.reduce(
    (sum, order) => sum + Number(order.total_amount || 0),
    0,
  );

  if (loading && !profile) {
    return (
      <div className="loading-screen">
        <RefreshCw className="spin" size={24} />
        Loading dashboard...
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark small">
            <FileText size={20} />
          </div>
          <span>PO Manager</span>
        </div>

        <div className="sidebar-nav">
          <button
            type="button"
            className={`nav-item ${activePage === "dashboard" ? "active" : ""}`}
            style={{
              background: "transparent",
              border: 0,
              width: "100%",
              textAlign: "left",
              cursor: "pointer",
              font: "inherit",
            }}
            onClick={() => {
              setActivePage("dashboard");
              setInspectedOrder(null);
            }}
          >
            <ClipboardList size={18} /> Dashboard
          </button>
          <button
            type="button"
            className={`nav-item ${activePage === "workflow" || activePage === "details" ? "active" : ""}`}
            style={{
              background: "transparent",
              border: 0,
              width: "100%",
              textAlign: "left",
              cursor: "pointer",
              font: "inherit",
            }}
            onClick={() => {
              setActivePage("workflow");
              setInspectedOrder(null);
              setEditingOrder(null);
            }}
          >
            <ShieldCheck size={18} /> Approval workflow
          </button>
        </div>

        <div className="sidebar-user">
          <div className="avatar">
            {(profile?.full_name || profile?.email || "U")
              .charAt(0)
              .toUpperCase()}
          </div>

          <div className="user-info">
            <strong>{profile?.full_name || "User"}</strong>
            <span>{profile?.role || "employee"}</span>
          </div>

          <button className="icon-button" onClick={logout} title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">
              WORKSPACE /{" "}
              {activePage === "dashboard"
                ? "OVERVIEW"
                : activePage === "details"
                  ? "PURCHASE ORDER DETAILS"
                  : "APPROVAL WORKFLOW"}
            </span>
            <h1>
              {activePage === "dashboard"
                ? "Dashboard"
                : activePage === "details"
                  ? "Purchase order details"
                  : "Approval workflow"}
            </h1>
          </div>
          {activePage === "dashboard" && (
            <button
              className="primary-button"
              onClick={() => {
                setShowUpload(true);
                setPageError("");
                setSuccess("");
              }}
            >
              <Plus size={18} /> New purchase order
            </button>
          )}
        </header>

        {pageError && (
          <div className="alert error">
            <AlertCircle size={17} />
            {pageError}
          </div>
        )}

        {success && (
          <div className="alert success">
            <CheckCircle size={17} />
            {success}
          </div>
        )}

        {activePage === "dashboard" && (
          <section className="stats-grid">
            <div className="stat-card">
              <span>Total purchase orders</span>
              <strong>{orders.length}</strong>
              <small>Orders created by you</small>
            </div>

            <div className="stat-card">
              <span>Total PO value</span>
              <strong>{money(totalValue)}</strong>
              <small>Combined order value</small>
            </div>

            <div className="stat-card">
              <span>Pending approval</span>
              <strong>
                {
                  orders.filter(
                    (order) =>
                      normalizeStatus(order.status) === "pending_approval",
                  ).length
                }
              </strong>
              <small>Awaiting review</small>
            </div>

            <div className="stat-card">
              <span>Approved</span>
              <strong>
                {
                  orders.filter(
                    (order) => normalizeStatus(order.status) === "approved",
                  ).length
                }
              </strong>
              <small>Completed approvals</small>
            </div>
          </section>
        )}

        {editingOrder && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>
                  Edit {editingOrder.po_number}{" "}
                  <StatusBadge status={editingOrder.status} />
                </h2>
                <p>
                  Update details on this same PO before resubmitting for
                  approval.
                </p>
              </div>

              <button
                className="icon-button"
                onClick={() => setEditingOrder(null)}
                title="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={saveOrderEdit}>
              <div className="form-grid">
                <label>
                  Vendor name
                  <input
                    value={editingOrder.vendor_name}
                    onChange={(e) =>
                      updateEditField("vendor_name", e.target.value)
                    }
                    required
                  />
                </label>

                <label>
                  Buyer name
                  <input
                    value={editingOrder.buyer_name}
                    onChange={(e) =>
                      updateEditField("buyer_name", e.target.value)
                    }
                  />
                </label>

                <label>
                  Vendor address
                  <input
                    value={editingOrder.vendor_address}
                    onChange={(e) =>
                      updateEditField("vendor_address", e.target.value)
                    }
                  />
                </label>

                <label>
                  Currency
                  <input
                    value={editingOrder.currency}
                    maxLength={10}
                    onChange={(e) =>
                      updateEditField("currency", e.target.value)
                    }
                  />
                </label>

                <label>
                  Issue date
                  <input
                    type="date"
                    value={editingOrder.issue_date}
                    onChange={(e) =>
                      updateEditField("issue_date", e.target.value)
                    }
                  />
                </label>

                <label>
                  Delivery date
                  <input
                    type="date"
                    value={editingOrder.delivery_date}
                    onChange={(e) =>
                      updateEditField("delivery_date", e.target.value)
                    }
                  />
                </label>

                <label>
                  Tax amount
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingOrder.tax_amount}
                    onChange={(e) =>
                      updateEditField("tax_amount", e.target.value)
                    }
                  />
                </label>
              </div>

              <div className="line-items-heading">
                <h3>Line items</h3>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={addEditLineItem}
                >
                  <Plus size={15} />
                  Add item
                </button>
              </div>

              {editingOrder.line_items.map((item, idx) => (
                <div className="line-item-row" key={idx}>
                  <input
                    placeholder="Description"
                    value={item.description}
                    onChange={(e) =>
                      updateEditLineItem(idx, "description", e.target.value)
                    }
                    required
                  />
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) =>
                      updateEditLineItem(idx, "quantity", e.target.value)
                    }
                    required
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Unit price"
                    value={item.unit_price}
                    onChange={(e) =>
                      updateEditLineItem(idx, "unit_price", e.target.value)
                    }
                    required
                  />
                  <button
                    type="button"
                    className="icon-button danger"
                    onClick={() => removeEditLineItem(idx)}
                    disabled={editingOrder.line_items.length <= 1}
                    title="Remove line item"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}

              <div className="form-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setEditingOrder(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={savingEdit}
                >
                  {savingEdit ? "Saving changes..." : "Save changes"}
                </button>
              </div>
            </form>
          </section>
        )}

        {inspectedOrder && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>
                  {inspectedOrder.po_number}{" "}
                  <StatusBadge status={inspectedOrder.status} />
                </h2>
                <p>Vendor: {inspectedOrder.vendor_name}</p>
              </div>

              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setInspectedOrder(null);
                  setActivePage("workflow");
                }}
              >
                Back to workflow
              </button>
            </div>

            {normalizeStatus(inspectedOrder.status) === "rejected" && (
              <div className="rejection-banner">
                <AlertCircle size={18} />
                <div>
                  <strong>Rejection details</strong>
                  <p>Reason: {inspectedOrder.rejection_reason || "—"}</p>
                  <small>
                    Rejected by:{" "}
                    {inspectedOrder.rejected_by_name ||
                      inspectedOrder.rejected_by_email ||
                      "—"}{" "}
                    · Date: {formatDateTime(inspectedOrder.rejected_at)}
                  </small>
                </div>
              </div>
            )}

            <div className="form-grid">
              <div>
                <strong>Vendor address</strong>
                <p>{inspectedOrder.vendor_address || "—"}</p>
              </div>
              <div>
                <strong>Buyer</strong>
                <p>{inspectedOrder.buyer_name || "—"}</p>
              </div>
              <div>
                <strong>Issue date</strong>
                <p>{formatDate(inspectedOrder.issue_date)}</p>
              </div>
              <div>
                <strong>Delivery date</strong>
                <p>{formatDate(inspectedOrder.delivery_date)}</p>
              </div>
            </div>

            <h3>Line items</h3>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Quantity</th>
                    <th>Unit price</th>
                    <th>Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {(inspectedOrder.line_items || []).map((item) => (
                    <tr key={item.id}>
                      <td>{item.description}</td>
                      <td>{Number(item.quantity)}</td>
                      <td>{money(item.unit_price, inspectedOrder.currency)}</td>
                      <td>{money(item.line_total, inspectedOrder.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p>
              Subtotal:{" "}
              {money(inspectedOrder.subtotal, inspectedOrder.currency)} · Tax:{" "}
              {money(inspectedOrder.tax_amount, inspectedOrder.currency)} ·{" "}
              <strong>
                Total:{" "}
                {money(inspectedOrder.total_amount, inspectedOrder.currency)}
              </strong>
            </p>

            <div className="history-box">
              <h3>Complete PO history</h3>
              {(inspectedOrder.history || []).length === 0 ? (
                <p className="muted">
                  No history events are available for this purchase order.
                </p>
              ) : (
                <ol className="history-list">
                  {inspectedOrder.history.map((entry) => (
                    <li key={entry.id}>
                      <strong>{entry.action_label || entry.action}</strong>
                      <div>
                        {entry.actor_name || entry.actor_email || "System"}
                        {entry.actor_email && entry.actor_name
                          ? ` (${entry.actor_email})`
                          : ""}
                      </div>
                      <small>{formatDateTime(entry.created_at)}</small>
                      {entry.comments && <p>{entry.comments}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        )}

        {activePage !== "details" && showUpload && (
          <section className="panel upload-panel">
            <div className="panel-heading">
              <div>
                <h2>Create purchase order</h2>
                <p>Upload a PDF to extract its details automatically.</p>
              </div>

              <button
                className="icon-button"
                onClick={() => {
                  setShowUpload(false);
                  setExtracted(null);
                  setSelectedFile(null);
                  setStoragePath("");
                }}
              >
                ×
              </button>
            </div>

            {!extracted && (
              <form onSubmit={uploadAndExtract}>
                <label className="upload-zone">
                  <Upload size={30} />

                  <strong>
                    {selectedFile
                      ? selectedFile.name
                      : "Choose a purchase-order PDF"}
                  </strong>

                  <span>PDF format · Maximum 5 MB</span>

                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(event) =>
                      setSelectedFile(event.target.files?.[0] || null)
                    }
                  />
                </label>

                <button
                  className="primary-button"
                  disabled={!selectedFile || processing}
                >
                  {processing ? (
                    <>
                      <RefreshCw className="spin" size={17} />
                      Extracting...
                    </>
                  ) : (
                    <>
                      <FileText size={17} />
                      Upload and extract
                    </>
                  )}
                </button>
              </form>
            )}

            {extracted && (
              <form onSubmit={saveDraft} className="review-form">
                <div className="review-notice">
                  <AlertCircle size={18} />
                  <span>
                    Review the extracted fields before saving as a draft.
                  </span>
                </div>

                <div className="form-grid">
                  <label>
                    PO number
                    <input
                      value={extracted.po_number || ""}
                      onChange={(e) =>
                        updateExtracted("po_number", e.target.value)
                      }
                      required
                    />
                  </label>

                  <label>
                    Vendor name
                    <input
                      value={extracted.vendor_name || ""}
                      onChange={(e) =>
                        updateExtracted("vendor_name", e.target.value)
                      }
                      required
                    />
                  </label>

                  <label>
                    Vendor address
                    <input
                      value={extracted.vendor_address || ""}
                      onChange={(e) =>
                        updateExtracted("vendor_address", e.target.value)
                      }
                    />
                  </label>

                  <label>
                    Buyer name
                    <input
                      value={extracted.buyer_name || ""}
                      onChange={(e) =>
                        updateExtracted("buyer_name", e.target.value)
                      }
                    />
                  </label>

                  <label>
                    Issue date
                    <input
                      type="date"
                      value={extracted.issue_date || ""}
                      onChange={(e) =>
                        updateExtracted("issue_date", e.target.value)
                      }
                    />
                  </label>

                  <label>
                    Delivery date
                    <input
                      type="date"
                      value={extracted.delivery_date || ""}
                      onChange={(e) =>
                        updateExtracted("delivery_date", e.target.value)
                      }
                    />
                  </label>

                  <label>
                    Currency
                    <input
                      value={extracted.currency || "INR"}
                      onChange={(e) =>
                        updateExtracted("currency", e.target.value)
                      }
                    />
                  </label>

                  <label>
                    Tax amount
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={extracted.tax_amount ?? 0}
                      onChange={(e) =>
                        updateExtracted("tax_amount", e.target.value)
                      }
                    />
                  </label>
                </div>

                <div className="line-items-heading">
                  <h3>Line items</h3>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={addLineItem}
                  >
                    <Plus size={15} />
                    Add item
                  </button>
                </div>

                {(extracted.line_items || []).map((item, idx) => (
                  <div className="line-item-row" key={idx}>
                    <input
                      placeholder="Description"
                      value={item.description || ""}
                      onChange={(e) =>
                        updateLineItem(idx, "description", e.target.value)
                      }
                      required
                    />
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      placeholder="Qty"
                      value={item.quantity ?? 1}
                      onChange={(e) =>
                        updateLineItem(idx, "quantity", e.target.value)
                      }
                      required
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Unit price"
                      value={item.unit_price ?? 0}
                      onChange={(e) =>
                        updateLineItem(idx, "unit_price", e.target.value)
                      }
                      required
                    />
                    <button
                      type="button"
                      className="icon-button danger"
                      onClick={() => removeLineItem(idx)}
                      disabled={(extracted.line_items || []).length <= 1}
                      title="Remove line item"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}

                <div className="form-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setExtracted(null)}
                  >
                    Re-upload PDF
                  </button>
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={saving}
                  >
                    {saving ? "Saving draft..." : "Save as draft"}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        {activePage !== "details" && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>
                  {activePage === "workflow"
                    ? "Your purchase orders and statuses"
                    : "Your purchase orders"}
                </h2>
                <p>
                  Your purchase orders, current statuses, and available actions.
                </p>
              </div>

              <button
                className="secondary-button"
                onClick={loadDashboard}
                disabled={loading}
              >
                <RefreshCw size={16} className={loading ? "spin" : ""} />
                Refresh
              </button>
            </div>

            {loading && orders.length === 0 ? (
              <div className="empty-state">
                <RefreshCw className="spin" size={24} />
                <p>Loading...</p>
              </div>
            ) : orders.length === 0 ? (
              <div className="empty-state">
                <ClipboardList size={36} />
                <h3>No purchase orders yet</h3>
                <p>Create a new purchase order to get started.</p>
              </div>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>PO number</th>
                      <th>Vendor</th>
                      <th>Issue date</th>
                      <th>Total amount</th>
                      <th>Status</th>
                      <th>Rejection details</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => {
                      const st = normalizeStatus(order.status);
                      const isDraft = st === "draft";
                      const isRejected = st === "rejected";
                      const isEditable = isDraft || isRejected;
                      const isLocked =
                        st === "pending_approval" || st === "approved";

                      return (
                        <tr key={order.id}>
                          <td className="po-number">{order.po_number}</td>
                          <td>{order.vendor_name}</td>
                          <td>{formatDate(order.issue_date)}</td>
                          <td>{money(order.total_amount, order.currency)}</td>
                          <td>
                            <StatusBadge status={order.status} />
                          </td>
                          <td>
                            {isRejected ? (
                              <div className="rejection-cell">
                                <strong>
                                  {order.rejection_reason || "Rejected"}
                                </strong>
                                <span>
                                  By{" "}
                                  {order.rejected_by_name ||
                                    order.rejected_by_email ||
                                    "—"}{" "}
                                  · {formatDate(order.rejected_at)}
                                </span>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>
                            <div className="table-actions">
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => inspectOrder(order.id)}
                                title="View details and approval history"
                              >
                                <History size={14} />
                                Details
                              </button>

                              {isEditable && (
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() => openEditOrder(order)}
                                  title="Edit purchase order"
                                >
                                  <Edit3 size={14} />
                                  Edit
                                </button>
                              )}

                              {isEditable && (
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() => submitOrder(order)}
                                  disabled={submittingId === order.id}
                                >
                                  <Send size={14} />
                                  {submittingId === order.id
                                    ? "Submitting..."
                                    : isRejected
                                      ? "Resubmit"
                                      : "Submit"}
                                </button>
                              )}

                              {isDraft && (
                                <button
                                  type="button"
                                  className="icon-button danger"
                                  onClick={() => deleteOrder(order.id)}
                                  title="Delete draft"
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}

                              {isLocked && (
                                <span
                                  className="locked-label"
                                  title="Locked while pending approval or approved"
                                >
                                  <Lock size={13} />
                                  Locked
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <footer className="footer">
          PO Approval System · Secure purchase-order workflow
        </footer>
      </main>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setInitializing(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session || null);
      setInitializing(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
  }

  if (initializing) {
    return (
      <div className="loading-screen">
        <RefreshCw className="spin" size={24} />
        Loading session...
      </div>
    );
  }

  if (!supabase) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Configuration error</h1>
          <p className="muted">
            Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  return <Dashboard onLogout={handleLogout} />;
}
