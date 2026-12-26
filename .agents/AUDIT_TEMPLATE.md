# Bookarium Read-Only Audit Template (`*_audit.md`)

> Lightweight "Spine-Only" structure for read-only diagnostic audits (`RequestFeedback: false`). Never hardcode live repo counts, versions, or file totals here.

## Guardrails
- **Read-only (`Rule 0`)**: Zero workspace edits, dependency installs, or destructive actions during an audit.
- **Anti-tunnel-vision**: Sections 1–2 and 4–5 standardize *decision framing*, never *what to inspect*. Follow real risks, smells, and live evidence wherever they lead.
- **Anti-filler**: Omit empty severity tiers or write `0`. Never manufacture findings to fill a table.
- **Evidence & Format**: Cite exact `file:line` references, live command outputs, or clearly marked `[UNVERIFIED / ASSUMPTION]` notes. Default to Markdown (`.md`) for fast `Audit -> Plan` handoff; optionally pair a companion interactive HTML visual/dashboard only when auditing UI/UX layouts, `Light`/`Dark`/`Sepia` theme contrast, or interactive quota simulations.

---

## 1. Scope, Live Baseline & Verified-Clean Controls
- **Inspected Scope**: _Exact files, routes, tables, scripts, or subsystems audited._
- **Git Baseline**: _Committed `HEAD` vs. dirty working tree (`git status --short` summary)._
- **Verified-Clean Controls**: _Safeguards/invariants already confirmed healthy so they are not broken or re-proposed._
- **Hard Data / Architecture Constraints**: _Missing fields, caps, tier limits, or invariants that bound valid recommendations._

---

## 2. Executive Verdict & Decision-Ready Triage Table
_2–4 sentence verdict summarizing the overall health and highest-leverage takeaway._

| ID | Area | Finding | Priority / Severity | 100% Non-Breaking? | Feature / Gate Loss? | Quota / Perf Impact | Effort | Batch |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| _e.g. F-1_ | _Subsystem_ | _Concise issue summary_ | _P0 / Critical_ | _Yes / No_ | _None / Note_ | _Saves / Neutral / Increases_ | _Small_ | _Batch A / Opt-out_ |

---

## 3. Detailed Findings _(100% Free-Form by Domain)_
_Intentionally un-templated. Group findings naturally by whatever fits the domain (e.g., UX/layout, quotas/egress, security/RLS, legal/copyright, governance drift). Cite exact `file:line` evidence, impact, and concrete fix options._

---

## 4. Breaking, Risky & Opt-Out Candidates
_Separate behavioral changes, high-risk trade-offs, infra cost increases, or low-ROI deferrals from safe wins._

| ID / Candidate | Why Deferred / Risk | Trigger to Revisit |
| :--- | :--- | :--- |
| _e.g. Opt-out item_ | _Trade-off, cost, or breaking impact_ | _Condition that justifies doing it later_ |

---

## 5. Recommended Execution Batches & `PLAN_TEMPLATE.md` Handoff Map
_Pre-map approved batches to [`.agents/PLAN_TEMPLATE.md`](PLAN_TEMPLATE.md) without drafting premature `Stage 1–5` diffs._

| Batch | Included IDs | Opt-Outs Excluded | `PLAN_TEMPLATE.md` Triggers (`T1`–`T6`) | SQL Rollout Label (if `T6`) | Stage `0c` ADR Choice |
| :--- | :--- | :--- | :--- | :--- | :--- |
| _Batch A_ | _F-1, F-2_ | _F-3_ | _None / T1..T6_ | _N/A or label_ | _No ADR / Refine ADR-XXX / Mint ADR-NNN_ |
