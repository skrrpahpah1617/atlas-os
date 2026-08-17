# ATLAS OS

**Autonomous Outcome Execution System**

ATLAS is an internal, cloud-oriented autonomous work system being built to turn legitimate business opportunities and client briefs into verified, useful deliverables.

The goal is not to build a generic chatbot or sell ATLAS itself. ATLAS is the execution engine behind a service business: it should discover suitable opportunities, understand what a client needs, research the subject, analyze evidence, produce natural humanized work, verify the result, and prepare a client-ready delivery.

## Core outcome pipeline

```text
Prospect discovery
      ↓
Qualification
      ↓
Client / project intake
      ↓
Brief validation
      ↓
Research
      ↓
Evidence collection
      ↓
Analysis / synthesis
      ↓
Humanized writing
      ↓
Verification
      ↓
Delivery artifact
      ↓
Mission completion / recovery
```

A stage is not considered successful merely because an agent returned a result. Verification gates are used to prevent false success, unsupported claims, missing evidence, malformed deliverables, and incomplete missions.

## What ATLAS currently contains

### Mission and task execution

- Structured missions and tasks
- Agent/task routing
- Priorities and task dependencies
- Task lifecycle and result verification
- Retry and failure handling
- Mission completion and failure states
- Execution safeguards for unattended operation

### Prospecting and qualification

- Web-based prospect discovery
- Search-provider fallback handling
- Prospect qualification
- Qualification evidence requirements
- Duplicate/quality safeguards
- Client/project intake from qualified opportunities

### Research and evidence

- Structured project briefs
- Research from supplied references or discovered sources
- Source fetching and evidence collection
- Evidence provenance and source validation
- Research verification before downstream work

### Analysis and writing

- Evidence-backed analysis/synthesis
- Analysis verification
- Writer handoff from verified research/analysis
- Human-oriented, client-ready writing workflow
- Guards against unsupported claims and weak false-success outputs

### Delivery

- Delivery-ready Markdown artifacts
- Stable/sanitized filenames
- MIME type and byte-length metadata
- Delivery verification
- Mission completion gated on successful artifact creation

## Reliability and security principles

ATLAS is being developed around a simple rule:

> **Inspect → test → fix → regression-test → verify → integrate.**

Important reliability boundaries include:

- Never treat unverified agent output as a completed business outcome.
- Research and analysis must be evidence-backed.
- Qualification must contain source-backed evidence.
- Failed missions must reach a terminal failure state rather than remain indefinitely `running`.
- Autonomous task execution must be safe against duplicate/stale work.
- External web content must be handled defensively.
- Delivery artifacts must remain within their intended boundaries.
- Tests must be strengthened when a real failure is discovered; tests must not be weakened just to make a build green.
- Unverified changes should not be treated as production-ready.

## Development workflow

ATLAS is currently developed and tested through GitHub and Codespaces. The cloud production runtime is a later deployment step; the repository itself is the source of truth during development.

Install dependencies:

```bash
npm install
```

Run the development UI:

```bash
npm run dev
```

Run linting:

```bash
npm run lint
```

Run the full verification chain:

```bash
npm run verify
```

`npm run verify` runs:

```text
lint → TypeScript → tests → production build
```

Run the test suite directly:

```bash
npm test
```

Create a production build:

```bash
npm run build
```

## Test coverage

The repository currently includes regression coverage for core execution, discovery, outcome workflows, brief research, end-to-end brief outcomes, qualification verification, search-provider behavior, client intake, delivery artifacts, and analysis.

When a new autonomous failure is found, the preferred process is:

1. Reproduce it.
2. Identify the root cause.
3. Fix the underlying behavior.
4. Add a regression/adversarial test.
5. Run the complete verification chain.
6. Only then integrate the change.

## Architecture direction

ATLAS is intentionally being kept simpler than a general-purpose distributed AI platform.

The important architectural boundaries are:

```text
Mission
  └── Tasks
       ├── Discovery / Qualification
       ├── Client Intake / Brief
       ├── Research
       ├── Analysis
       ├── Writing
       ├── Verification
       └── Delivery
```

Agents perform bounded work. Core verification and mission state remain authoritative. This separation is important because an agent response should never be able to declare an outcome valid by itself.

## Autonomy model

ATLAS is intended to become autonomous in execution while remaining controlled around consequential external actions.

### Suitable for automation

- Prospect discovery
- Deduplication and qualification
- Web research
- Evidence collection
- Analysis and synthesis
- Drafting and humanized writing
- Quality checks
- Artifact generation
- Internal task scheduling and recovery

### Controlled actions

Actions such as sending external outreach, accepting contracts, spending money, making binding commitments, or other consequential side effects should have explicit authorization boundaries unless a safe, authorized integration is deliberately introduced.

The objective is **controlled autonomy**, not uncontrolled activity.

## Commercial objective

ATLAS is being built to produce outcomes for businesses rather than to be sold as the primary product.

The intended commercial loop is:

```text
Find a legitimate business opportunity
        ↓
Qualify it using evidence
        ↓
Understand the project
        ↓
Research and analyze
        ↓
Produce a useful client-ready result
        ↓
Verify quality
        ↓
Deliver the result
        ↓
Get paid for the outcome
```

The commercial target is international work and USD-denominated revenue. Payment infrastructure such as PayPal is a business-operation concern and should not unnecessarily complicate ATLAS's core execution architecture.

## Cloud target

The completed system is intended to run as a persistent cloud service rather than requiring a phone, browser, or Codespace to remain open.

Cloud-readiness work will focus on:

- Persistent mission/task state
- Safe configuration and secrets
- Scheduled execution
- Failure recovery
- Health checks
- Logging and observability
- Search-provider resilience
- Restart recovery
- Controlled external side effects

ATLAS should not introduce distributed infrastructure merely for the sake of complexity. Cloud architecture should be added when it directly improves reliability or the ability to operate real client work.

## Current development status

ATLAS is in **active development** and is not yet declared production-ready.

The core outcome path is substantially implemented, including prospecting, qualification, client intake, research, evidence-backed analysis, writing, verification, and delivery artifacts. The remaining work is focused on making the entire chain reliably autonomous, hardening failure/recovery behavior, completing clean integration of verified improvements, validating it against real business briefs, and preparing the cloud runtime.

Completion is **not measured by code volume**. ATLAS is considered ready for real pilot work only when it can repeatedly execute a real business outcome from opportunity/brief through verified delivery without manual repair of the pipeline.

## Roadmap to ATLAS v1

1. Keep `main` stable and integrate only verified improvements.
2. Finish reliability and adversarial testing of unattended mission execution.
3. Connect prospect discovery, qualification, intake, and outcome execution into one dependable flow.
4. Validate research, analysis, writing, verification, and delivery against realistic business briefs.
5. Establish safe external-action/approval boundaries.
6. Prepare the persistent cloud runtime.
7. Run real pilot outcomes.
8. Measure quality, cost, turnaround time, failure rate, and client usefulness.
9. Iterate toward reliable paid operation.

## Repository commands

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the development server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript without emitting files |
| `npm test` | Run the ATLAS regression suite |
| `npm run verify` | Lint + typecheck + tests + production build |
| `npm run build` | Create a production build |

## Project status philosophy

A green build is necessary but not sufficient.

ATLAS progress is judged by whether the system can produce a **real, verified business outcome** reliably. Every new feature should either improve that outcome path or strengthen the reliability/security required to operate it.

---

**ATLAS OS — build the worker, verify the work, deliver the outcome.**
