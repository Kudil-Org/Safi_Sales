// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { AssistantRuntimeProvider, ComposerPrimitive, MessagePrimitive, ThreadPrimitive } from "@assistant-ui/react";
import { useAuiState } from "@assistant-ui/react";
import { AssistantChatTransport, useChatRuntime } from "@assistant-ui/ai-sdk";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import lotusPipeline from "../../../specs/lotus-pipeline.pipeline-template.json" with { type: "json" };
import harbourPipeline from "../../../specs/harbour-kettles.pipeline-template.json" with { type: "json" };

const ownerGuid = import.meta.env.VITE_LOCAL_OWNER_GUID ?? "019b0ef0-0000-7000-8000-000000000099";
const defaultLocalToken = `local:${ownerGuid}`;
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const hasConnectedAssistant = Boolean(import.meta.env.VITE_LITELLM_CONFIGURED);

type Pipeline = {
  guid: string; templateGuid: string; instanceGuid: string;
  template: { business: string; name: string; lead_fields: Array<{ id: string; label: string }> };
  stages: Array<{ id: string; name: string; enter_when: string; needs: string[]; leadCount: number }>;
};
type Lead = { guid: string; stageId: string; status: "open" | "closed"; fields: Record<string, unknown>; closedReason: string | null };
type QueuedMessage = { guid: string; leadGuid: string; body: string; createdAt: string; status: string };

function ChatPipelineSync({ onPipelineCreated, onChatTurnFinished }: { onPipelineCreated: (guid: string) => void; onChatTurnFinished: () => void }) {
  const lastMessage = useAuiState((state) => state.thread.messages.at(-1));
  const isRunning = useAuiState((state) => state.thread.isRunning);
  const wasRunning = useRef(false);
  useEffect(() => {
    if (!lastMessage || lastMessage.role !== "assistant") return;
    const content = JSON.stringify(lastMessage);
    const match = content.match(/Pipeline GUID: ([0-9a-f-]{36})/i);
    if (match) onPipelineCreated(match[1]!);
  }, [lastMessage, onPipelineCreated]);
  useEffect(() => {
    if (wasRunning.current && !isRunning) onChatTurnFinished();
    wasRunning.current = isRunning;
  }, [isRunning, onChatTurnFinished]);
  return null;
}

function uuidV7() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let time = BigInt(Date.now());
  for (let i = 5; i >= 0; i -= 1) { bytes[i] = Number(time & 255n); time >>= 8n; }
  bytes[6] = (bytes[6]! & 15) | 112;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function api<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.title ?? `Request failed (${response.status})`);
  return body as T;
}

function parseValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "true" || trimmed === "false" || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try { return JSON.parse(trimmed); } catch { /* Keep ordinary text if it is not JSON. */ }
  }
  return raw;
}

export function App() {
  const [token, setToken] = useState<string>(() => localStorage.getItem("safi-sales:auth-token") || defaultLocalToken);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  async function signInWithSupabase(event: React.FormEvent) {
    event.preventDefault();
    setAuthError("");
    if (!supabaseUrl || !supabaseAnonKey) {
      setAuthError("Supabase client settings (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are not configured.");
      return;
    }
    setSigningIn(true);
    try {
      const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: supabaseAnonKey, "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json().catch(() => null) as { access_token?: string; error_description?: string; msg?: string } | null;
      if (!response.ok || !data?.access_token) {
        throw new Error(data?.error_description ?? data?.msg ?? "Sign-in failed.");
      }
      localStorage.setItem("safi-sales:auth-token", data.access_token);
      localStorage.removeItem("safi-sales:last-pipeline");
      setToken(data.access_token);
      setPassword("");
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : "Sign-in failed.");
    } finally {
      setSigningIn(false);
    }
  }

  function signOut() {
    localStorage.removeItem("safi-sales:auth-token");
    localStorage.removeItem("safi-sales:last-pipeline");
    setToken(defaultLocalToken);
  }

  if (supabaseUrl && supabaseAnonKey && token.startsWith("local:")) {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={(event) => void signInWithSupabase(event)}>
          <div className="auth-head">
            <div className="brand-mark">S</div>
            <div><div className="brand-name">Safi Sales</div><div className="brand-caption">Pipeline workshop</div></div>
          </div>
          <h1>Sign in</h1>
          <p className="auth-sub">Sign in with your workspace account to create pipelines, work made-up leads, and book consultations.</p>
          {authError && <div className="error-banner" role="alert"><span>{authError}</span></div>}
          <label className="auth-field">Email
            <input type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label className="auth-field">Password
            <input type="password" autoComplete="current-password" placeholder="Enter password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </label>
          <button className="primary-button auth-submit" type="submit" disabled={signingIn}>{signingIn ? "Signing in…" : "Sign in"}</button>
          <div className="auth-foot"><span>Made-up lead data only</span><span>© 2026 Lotus AI Works LLC</span></div>
        </form>
      </div>
    );
  }

  return (
    <WorkshopSession
      key={token}
      token={token}
      isLocalToken={token.startsWith("local:")}
      onSignOut={signOut}
    />
  );
}

interface WorkshopSessionProps {
  token: string;
  isLocalToken: boolean;
  onSignOut: () => void;
}

function WorkshopSession({ token, isLocalToken, onSignOut }: WorkshopSessionProps) {
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [messages, setMessages] = useState<QueuedMessage[]>([]);
  const [selectedLead, setSelectedLead] = useState<string>("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [templateChoice, setTemplateChoice] = useState<"lotus" | "harbour">("lotus");
  const [fieldId, setFieldId] = useState("who");
  const [fieldValue, setFieldValue] = useState("");
  const [newFields, setNewFields] = useState<Record<string, string>>({ who: "", "wants-handled": "" });
  const [bookingAt, setBookingAt] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
  const [bookingNote, setBookingNote] = useState("");
  const [hiddenPipelines, setHiddenPipelines] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("safi-sales:hidden-pipelines") ?? "[]") as string[]; } catch { return []; }
  });
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const pipelineGuidRef = useRef<string | undefined>(undefined);
  pipelineGuidRef.current = pipeline?.guid;
  const templateInputRef = useRef<HTMLInputElement | null>(null);

  const runtime = useChatRuntime({
    transport: new AssistantChatTransport({
      api: "/api/chat",
      headers: { authorization: `Bearer ${token}` },
      body: () => (pipelineGuidRef.current ? { pipelineGuid: pipelineGuidRef.current } : {}),
    }),
  });
  const activeLead = useMemo(() => leads.find((lead) => lead.guid === selectedLead) ?? null, [leads, selectedLead]);

  const refreshPipelines = useCallback(async () => {
    const list = await api<Pipeline[]>(tokenRef.current, "/pipelines");
    setPipelines(list);
    return list;
  }, []);

  const refresh = useCallback(async (pipelineGuid = pipeline?.guid) => {
    if (!pipelineGuid) return;
    const [nextPipeline, nextLeads, nextMessages] = await Promise.all([
      api<Pipeline>(tokenRef.current, `/pipelines/${pipelineGuid}`),
      api<Lead[]>(tokenRef.current, `/pipelines/${pipelineGuid}/leads`),
      api<QueuedMessage[]>(tokenRef.current, `/pipelines/${pipelineGuid}/messages`),
    ]);
    setPipeline(nextPipeline); setLeads(nextLeads); setMessages(nextMessages);
    setSelectedLead((current) => nextLeads.some((lead) => lead.guid === current) ? current : nextLeads[0]?.guid ?? "");
  }, [pipeline?.guid]);

  const loadPipeline = useCallback(async (pipelineGuid: string) => {
    localStorage.setItem("safi-sales:last-pipeline", pipelineGuid);
    const detail = await api<Pipeline>(tokenRef.current, `/pipelines/${pipelineGuid}`);
    setPipeline(detail);
    setTemplateChoice(detail.template.business === "harbour-kettles" ? "harbour" : "lotus");
    setFieldId(detail.template.lead_fields[0]?.id ?? "");
    setNewFields({});
    await Promise.all([refresh(detail.guid), refreshPipelines()]);
  }, [refresh, refreshPipelines]);
  const syncChatPipeline = useCallback((guid: string) => {
    void loadPipeline(guid).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load the created pipeline."));
  }, [loadPipeline]);
  const syncChatTurn = useCallback(() => {
    if (pipelineGuidRef.current) void refresh(pipelineGuidRef.current);
    void refreshPipelines();
  }, [refresh, refreshPipelines]);

  useEffect(() => {
    let alive = true;
    void refreshPipelines().then((list) => {
      if (!alive) return;
      const lastPipelineGuid = localStorage.getItem("safi-sales:last-pipeline");
      const target = (lastPipelineGuid && list.some((item) => item.guid === lastPipelineGuid) ? lastPipelineGuid : list[0]?.guid);
      if (target) return loadPipeline(target);
    }).catch((reason: unknown) => {
      if (alive) {
        localStorage.removeItem("safi-sales:last-pipeline");
        setError(reason instanceof Error ? reason.message : "Could not load pipelines.");
      }
    });
    return () => { alive = false; };
  }, [loadPipeline, refreshPipelines]);

  async function createPipeline(customTemplate?: unknown) {
    setBusy(true); setError("");
    try {
      const selectedTemplate = customTemplate ?? (templateChoice === "lotus" ? lotusPipeline : harbourPipeline);
      const created = await api<{ guid: string }>(token, "/pipelines", { method: "POST", headers: { "Idempotency-Key": uuidV7() }, body: JSON.stringify({ template: selectedTemplate }) });
      await loadPipeline(created.guid);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Pipeline creation failed."); }
    finally { setBusy(false); }
  }

  async function uploadTemplateFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      await createPipeline(parsed);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not parse Template JSON.");
    }
  }

  async function addLead() {
    if (!pipeline) return;
    setBusy(true); setError("");
    try {
      const fields = Object.fromEntries(Object.entries(newFields).filter(([, value]) => value.trim()).map(([key, value]) => [key, parseValue(value)]));
      const lead = await api<Lead>(token, `/pipelines/${pipeline.guid}/leads`, { method: "POST", body: JSON.stringify({ fields }) });
      await refresh(pipeline.guid); setSelectedLead(lead.guid); setNewFields({});
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Lead could not be added."); }
    finally { setBusy(false); }
  }

  async function updateField() {
    if (!pipeline || !activeLead || !fieldId) return;
    setBusy(true); setError("");
    try {
      await api(token, `/pipelines/${pipeline.guid}/leads/${activeLead.guid}/fields`, { method: "PATCH", body: JSON.stringify({ fields: { [fieldId]: parseValue(fieldValue) } }) });
      setFieldValue(""); await refresh(pipeline.guid);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Field could not be saved."); }
    finally { setBusy(false); }
  }

  async function performLeadAction(action: "move" | "close") {
    if (!pipeline || !activeLead) return;
    setBusy(true); setError(""); setBookingNote("");
    try {
      await api(token, `/pipelines/${pipeline.guid}/leads/${activeLead.guid}/${action}`, {
        method: "POST", ...(action === "close" ? { body: JSON.stringify({ reason: "other" }) } : {}),
      });
      await refresh(pipeline.guid);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Lead action failed."); }
    finally { setBusy(false); }
  }

  async function bookCall() {
    if (!pipeline || !activeLead || !bookingAt) return;
    setBusy(true); setError(""); setBookingNote("");
    try {
      const startsAt = new Date(bookingAt).toISOString();
      const result = await api<{ bookingId: string; startsAt: string }>(token, `/pipelines/${pipeline.guid}/leads/${activeLead.guid}/book-call`, {
        method: "POST",
        body: JSON.stringify({ starts_at: startsAt }),
      });
      setBookingNote(`Booked consultation (${result.bookingId}) for ${new Date(result.startsAt).toLocaleString()}.`);
      await refresh(pipeline.guid);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Call booking failed."); }
    finally { setBusy(false); }
  }

  const visiblePipelines = useMemo(() => pipelines.filter((item) => !hiddenPipelines.includes(item.guid)), [pipelines, hiddenPipelines]);

  function hidePipeline(guid: string) {
    const next = [...new Set([...hiddenPipelines, guid])];
    setHiddenPipelines(next);
    localStorage.setItem("safi-sales:hidden-pipelines", JSON.stringify(next));
    if (pipeline?.guid === guid) {
      const remaining = pipelines.find((item) => !next.includes(item.guid));
      if (remaining) void loadPipeline(remaining.guid);
      else {
        localStorage.removeItem("safi-sales:last-pipeline");
        setPipeline(null); setLeads([]); setMessages([]);
      }
    }
  }

  function restoreHiddenPipelines() {
    setHiddenPipelines([]);
    localStorage.removeItem("safi-sales:hidden-pipelines");
  }

  const currentStage = pipeline?.stages.find((stage) => stage.id === activeLead?.stageId);
  const firstStage = pipeline?.stages[0];
  const leadLabels = new Map(pipeline?.template.lead_fields.map((field) => [field.id, field.label]) ?? []);
  const titleField = pipeline?.template.lead_fields[0]?.id;
  const tokenValues = Object.values(activeLead?.fields ?? {}).map((value) => typeof value === "string" ? value : JSON.stringify(value)).filter(Boolean);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ChatPipelineSync onPipelineCreated={syncChatPipeline} onChatTurnFinished={syncChatTurn} />
      <div className="workshop-shell">
        <header className="topbar">
          <div className="brand-mark">S</div>
          <div><div className="brand-name">Safi Sales</div><div className="brand-caption">Pipeline workshop</div></div>
          <div className="topbar-spacer" />
          <div className="demo-tag"><span /> Made-up lead data only</div>
          {!isLocalToken && (
            <button className="quiet-button" type="button" onClick={onSignOut}>Sign out</button>
          )}
          <div className="profile-dot">{isLocalToken ? "LA" : "SU"}</div>
        </header>

        <aside className="sidebar">
          <div className="sidebar-heading">Workspace <span className="workspace-pill">{isLocalToken ? "LOCAL" : "CONNECTED"}</span></div>
          <div className="business-card"><div className="business-logo">L</div><div><strong>Lotus AI Works</strong><small>Sales pipeline</small></div><span className="chevron">⌄</span></div>
          <div className="section-row"><span>YOUR PIPELINES</span><span className="count-pill">{visiblePipelines.length}</span></div>
          <div className="pipeline-list">
            {visiblePipelines.length > 0 ? visiblePipelines.map((item) => (
              <div key={item.guid} className="pipeline-item">
                <button className={`pipeline-nav ${item.guid === pipeline?.guid ? "active" : ""}`} onClick={() => void loadPipeline(item.guid)}>
                  <span className="pipeline-icon">▥</span>
                  <span className="pipeline-nav-text">{item.template.name}</span>
                </button>
                <button className="pipeline-remove" type="button" title="Hide pipeline from sidebar" aria-label={`Hide ${item.template.name}`} onClick={() => hidePipeline(item.guid)}>×</button>
              </div>
            )) : <div className="empty-pipelines">No pipeline yet</div>}
          </div>
          {hiddenPipelines.length > 0 && <button className="restore-hidden" type="button" onClick={restoreHiddenPipelines}>Show {hiddenPipelines.length} hidden</button>}
          <label className="template-select-label">Start from a Template<select value={templateChoice} onChange={(event) => setTemplateChoice(event.target.value as "lotus" | "harbour")}><option value="lotus">Lotus AI Works sales</option><option value="harbour">Harbour Kettles support</option></select></label>
          <button className="new-pipeline" disabled={busy} onClick={() => void createPipeline()}><span>＋</span> New pipeline</button>
          <input ref={templateInputRef} type="file" accept=".json,application/json" style={{ display: "none" }} onChange={(event) => void uploadTemplateFile(event)} />
          <button className="new-pipeline" disabled={busy} onClick={() => templateInputRef.current?.click()}><span>↑</span> Upload Template JSON</button>
          <div className="sidebar-bottom"><div className="help-icon">?</div><div><strong>Workshop help</strong><small>Working with your pipeline</small></div></div>
        </aside>

        <main className="main-area">
          <div className="page-heading">
            <div><div className="eyebrow">WORKSHOP <span>/</span> {pipeline ? "PIPELINE" : "GETTING STARTED"}</div><h1>{pipeline?.template.name ?? "Build your sales pipeline"}</h1><p>{pipeline ? "Create, qualify, and move made-up leads through the stages in your Template." : "Start with the Lotus AI Works pipeline Template, then work a made-up enquiry."}</p></div>
            <button className="primary-button" onClick={pipeline ? () => void refresh() : () => void createPipeline()} disabled={busy}>{pipeline ? "↻ Refresh" : "Create pipeline"}</button>
          </div>
          {error && <div className="error-banner" role="alert"><strong>Action needs attention</strong><span>{error}</span><button onClick={() => setError("")}>Dismiss</button></div>}
          {!pipeline ? <section className="welcome-card"><div className="welcome-kicker">YOUR SALES, IN ONE PLACE</div><h2>A clear path from enquiry to running.</h2><p>The Template defines every stage, the information needed to move forward, and when follow-ups are due.</p><button className="primary-button" onClick={() => void createPipeline()} disabled={busy}>Create the Lotus AI Works pipeline <span>→</span></button></section> : (
            <div className="content-grid">
              <section className="left-column">
                <div className="card stages-card">
                  <div className="card-heading"><div><div className="card-kicker">PIPELINE FLOW</div><h2>Stages</h2></div><span className="muted-count">{pipeline.stages.length} stages</span></div>
                  <div className="stage-list">{pipeline.stages.map((stage, index) => <div key={stage.id} className={`stage-row ${stage.id === activeLead?.stageId ? "current" : ""}`}><span className="stage-number">{String(index + 1).padStart(2, "0")}</span><div className="stage-copy"><strong>{stage.name}</strong><small>{stage.enter_when}</small></div><span className="stage-count">{stage.leadCount}</span></div>)}</div>
                  <div className="stage-footnote"><span className="lock-icon">⌑</span> Stage order and follow-ups come from the registered Template.</div>
                </div>

                <div className="card leads-card">
                  <div className="card-heading"><div><div className="card-kicker">LEAD WORKSPACE</div><h2>Made-up leads <span className="inline-count">{leads.length}</span></h2></div><span className="muted-count">Details stored in Supabase</span></div>
                  {leads.length > 0 ? <div className="lead-list">{leads.map((lead) => { const leadTitle = lead.fields[titleField ?? ""] ?? "Unnamed lead"; const leadSubtitle = Object.entries(lead.fields).find(([key]) => key !== titleField)?.[1] ?? "No request recorded"; return <button key={lead.guid} className={`lead-row ${lead.guid === selectedLead ? "selected" : ""}`} onClick={() => setSelectedLead(lead.guid)}><span className="lead-avatar">{String(leadTitle).slice(0, 1).toUpperCase()}</span><span className="lead-main"><strong>{String(leadTitle)}</strong><small>{String(leadSubtitle)}</small></span><span className={`status-chip ${lead.status}`}>{lead.status === "open" ? pipeline.stages.find((item) => item.id === lead.stageId)?.name : `Closed · ${lead.closedReason}`}</span><span className="row-arrow">›</span></button>; })}</div> : <div className="empty-leads">No leads yet. Add a made-up enquiry below.</div>}
                  <div className="add-lead-form"><div className="form-title">Add a made-up lead</div><div className="form-grid">{(firstStage?.needs ?? []).map((key) => <label key={key}>{leadLabels.get(key) ?? key}<input value={newFields[key] ?? ""} onChange={(event) => setNewFields({ ...newFields, [key]: event.target.value })} placeholder={`Enter ${leadLabels.get(key)?.toLowerCase() ?? key}`} /></label>)}</div><button className="secondary-button" onClick={addLead} disabled={busy}>＋ Add lead</button></div>
                </div>
              </section>

              <section className="right-column">
                <div className="card chat-card">
                  <div className="chat-card-heading"><div className="assistant-avatar">✳</div><div><strong>Workshop assistant</strong><small>{hasConnectedAssistant ? "AI connected · Works with your pipeline" : "Local setup assistant"}</small></div><span className={`online-dot ${hasConnectedAssistant ? "connected" : "local"}`} title={hasConnectedAssistant ? "AI assistant connected" : "Local assistant ready"} /></div>
                  {!hasConnectedAssistant && <div className="local-ai-note"><strong>Local mode</strong><span>Create pipelines by chat, or use the controls to manage leads. Natural-language lead actions are available when LiteLLM is connected.</span></div>}
                  <ThreadPrimitive.Root className="chat-thread">
                    <ThreadPrimitive.Viewport className="chat-viewport">
                      <ThreadPrimitive.Messages>{({ message }) => <MessagePrimitive.Root className={`chat-message ${message.role}`}><MessagePrimitive.Content /></MessagePrimitive.Root>}</ThreadPrimitive.Messages>
                      <ThreadPrimitive.ViewportFooter className="composer-footer"><ComposerPrimitive.Root className="composer"><ComposerPrimitive.Input placeholder="Ask about your pipeline…" aria-label="Message the Workshop assistant" /><ComposerPrimitive.Send className="send-button" aria-label="Send message">↑</ComposerPrimitive.Send></ComposerPrimitive.Root><div className="composer-caption">Assistant actions follow your Template’s rules.</div></ThreadPrimitive.ViewportFooter>
                    </ThreadPrimitive.Viewport>
                  </ThreadPrimitive.Root>
                </div>

                {activeLead && <div className="card detail-card"><div className="card-heading"><div><div className="card-kicker">SELECTED LEAD</div><h2>{String(activeLead.fields[titleField ?? ""] ?? "Lead details")}</h2></div><span className={`status-chip ${activeLead.status}`}>{activeLead.status}</span></div><p className="detail-stage">{currentStage?.name ?? activeLead.stageId} <span>·</span> {currentStage?.enter_when}</p><div className="field-list">{Object.entries(activeLead.fields).map(([key, value]) => <div className="field-line" key={key}><span>{leadLabels.get(key) ?? key}</span><strong>{typeof value === "string" ? value : JSON.stringify(value)}</strong></div>)}</div>{activeLead.status === "open" && <><div className="field-update"><select value={fieldId} onChange={(event) => setFieldId(event.target.value)}>{pipeline.template.lead_fields.map((field) => <option key={field.id} value={field.id}>{field.label}</option>)}</select><input value={fieldValue} onChange={(event) => setFieldValue(event.target.value)} placeholder="Newly known value" /><button className="icon-action" onClick={updateField} disabled={!fieldValue || busy} aria-label="Save field">↵</button></div><div className="field-update"><input type="datetime-local" value={bookingAt} onChange={(event) => setBookingAt(event.target.value)} aria-label="Consultation date and time" /><button className="secondary-button" style={{ marginTop: "5px" }} onClick={bookCall} disabled={!bookingAt || busy}>Book call</button></div>{bookingNote && <div className="privacy-hint">{bookingNote}</div>}<div className="lead-actions"><button className="secondary-button" onClick={() => performLeadAction("move")} disabled={busy}>Move to next stage <span>→</span></button><button className="quiet-button" onClick={() => performLeadAction("close")} disabled={busy}>Close as lost</button></div></>}
                  {tokenValues.length > 0 && <div className="privacy-hint"><span>◈</span> Lead details stay in the private data store and are excluded from Gateway records, events, and logs.</div>}
                </div>}

                <div className="card messages-card"><div className="card-heading"><div><div className="card-kicker">FOLLOW-UP QUEUE</div><h2>Messages waiting to go <span className="inline-count">{messages.length}</span></h2></div><span className="queue-indicator">● Queued</span></div>{messages.length ? messages.map((message) => <div className="queued-message" key={message.guid}><span className="message-icon">↗</span><div><strong>{message.body}</strong><small>Lead {message.leadGuid.slice(0, 8)} · {new Date(message.createdAt).toLocaleDateString()}</small></div></div>) : <div className="empty-queue">No follow-up messages waiting.</div>}<div className="queue-note">Nothing is sent until Safi Chat is connected.</div></div>
              </section>
            </div>
          )}
          <footer className="page-footer"><span>© 2026 Lotus AI Works LLC</span><span>Service status <b>●</b> {isLocalToken ? "Local Workshop" : "Connected Workshop"}</span></footer>
        </main>
      </div>
    </AssistantRuntimeProvider>
  );
}

