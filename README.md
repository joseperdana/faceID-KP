# FaceID-KP — Biometric Attendance Kiosk

Face-recognition attendance kiosk for a youth congregation of 70–130 members at GKI Bromo, Malang
(the range this repo's own docs record).
Replaces a paper sign-in sheet that bottlenecked at the door every week.

Built and operated in production since 2025, in weekly use at the venue.

[![Python](https://img.shields.io/badge/Python-3.12-3670A0?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Screenshots:** not yet included. See [Known limitations](#known-limitations).

---

## What it does

A member walks up to a kiosk tablet. The camera detects a stable face, matches it against
enrolled members, and logs attendance. No sign-in sheet, and nobody checks in on someone else's behalf.

Beyond check-in, the same service runs the congregation's live Q&A screen, a photobooth
pipeline, and an admin analytics dashboard.

| Capability | How it works |
|---|---|
| **Face matching** | InsightFace (ArcFace `buffalo_l`) 512-dim embeddings, cosine similarity via the `match_faces` Postgres RPC over `pgvector` |
| **Kiosk auto-scan** | MediaPipe runs in the browser only (framing and stability gating). The kiosk waits for a stable face across consecutive frames before firing, to stop duplicate and accidental triggers. The backend uses InsightFace only |
| **Geofencing** | Optional 200 m venue boundary behind the `ENABLE_GEOFENCE` feature flag; when the flag is off, the check-in is still logged with `outside_radius_allowed` |
| **Live Q&A** | Server-sent events feed an admin console and a projector display, with upvoting and text-to-speech |
| **Analytics** | Attendance date heatmap, hourly arrival histogram, and at-risk / lapsed-member detection (flags members whose `days_absent` exceeds `at_risk_days`) |
| **Rate limiting** | SlowAPI: 5/min on auth, 30/min and 60/min on kiosk routes, 20/min and 60/min on observability routes |
| **Observability** | Sentry telemetry with env-driven sampling, request-logging middleware, a `client_perf` table, per-stage `CheckinTrace` timings, feature flags with RLS |

## My role

Sole backend and computer-vision engineer. I built the FastAPI service, the matching
pipeline, the database schema and migrations, the kiosk and Q&A front-ends, the test
suite, and the VPS deployment scripts.

---

## Architecture

```
Kiosk tablet (browser)
        │  frame capture
        ▼
FastAPI  ──────────────┐
  routers/kiosk.py     │  face_service.py
  routers/qna.py       │    └─ InsightFace / ONNXRuntime  (thread pool)
  routers/analytics.py │
        │              │
        ▼              ▼
Supabase (PostgreSQL + pgvector)
  users · attendance_logs · feature_flags · client_perf · lark_directory
  RPC: match_faces, qna_*
```

Interactive diagrams (open the HTML files locally):
[architecture](docs/diagrams/faceid-kp.architecture.html) ·
[kiosk detection lifecycle](docs/diagrams/kiosk-detection.lifecycle.html) ·
[photobooth pipeline](docs/diagrams/photobooth-pipeline.workflow.html)

---

## Decisions and trade-offs

**`pgvector` instead of FAISS or a dedicated vector DB.**
The member set is 70–130 people. At that scale an ANN index buys nothing measurable,
while a separate vector store would add a second system to deploy, back up and keep in sync
with the member table. Keeping vectors in the same Postgres row as the member record means
a match and its metadata come back in one ACID transaction with no extra network hop, and one RLS policy set covers both tables on the client path.
This decision would need revisiting at a much larger member count.
(Caveat: the committed migrations contain no `vector(512)` DDL; that column was created outside them.)

**ONNXRuntime inference isolated from the async event loop.**
InsightFace inference is CPU-bound and blocking. Called directly from an `async def` route
it stalls every other in-flight request — on a single-core VPS that means the Q&A display
freezes whenever someone checks in. Inference runs in worker threads instead, and
`tests/test_no_blocking_io.py` exists specifically to keep blocking calls from creeping
back into async paths.

**Latency: a design budget, not a measurement.**
Each check-in carries a `CheckinTrace` that times every stage with `time.perf_counter()` and
writes `stage_ms` into structured logs. The target is a **150 ms P95 design budget**. No latency
measurement or aggregate exists in this repo, so there is no measured P95 to report. The
instrumentation is there so that one can be produced.

**Server-sent events, not WebSockets, for the Q&A display.**
The data flows one way (server → display) and SSE reconnects on its own. WebSockets would
have meant handling reconnection and heartbeats by hand for no gain.

**Geofencing is opt-in, default off.**
GPS inside a concrete building is unreliable enough to lock out legitimate members. The 200 m
check ships disabled and gets switched on per-event when the venue is known to have a clean fix.

**Rate limits per route group.**
SlowAPI limits login and auth routes to 5/min, kiosk routes to 30/min and 60/min, and
observability routes to 20/min and 60/min.

**Face embeddings, not photos, are the stored artifact.**
The matching path persists 512-dim vectors rather than images. A leaked embedding is worth less to an attacker
than a leaked face photo, though inversion attacks mean it is not harmless, and the system never needs the original image again after
enrollment.

**Security caveat: RLS protects clients, not the server path.**
Row-level security is enabled and the Supabase function search paths are hardened. But the
backend acts as a privileged client, so RLS does not constrain requests that come through the
server. Access control on that path has to be enforced in application code.

---

## Running it

### Prerequisites
- Python 3.12 (see `.python-version`)
- A Supabase project with the `vector` extension enabled

### Setup

```bash
git clone https://github.com/joseperdana/faceID-KP.git
cd faceID-KP

python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

pip install -r requirements.txt

cp .env.example .env            # then fill in SUPABASE_URL, SUPABASE_KEY,
                                # ADMIN_PASSWORD and SECRET_KEY
```

### Database

**The base schema is not in this repo yet** — see [Known limitations](#known-limitations).
Once the core tables exist, apply the dated migrations in `scripts/` in filename order
through the Supabase SQL editor:

```
scripts/2026-09-17_add_identity_columns.sql
scripts/2026-09-17_feature_flags.sql
scripts/2026-09-17_lark_directory.sql
scripts/2026-09-18_feature_flags_rls.sql
scripts/2026-09-26_client_perf.sql
scripts/2026-09-27_attendance_method_registration.sql
scripts/2026-11-04_qna.sql
scripts/2026-11-13_qna_intro.sql
```

### Run

```bash
python main.py                  # http://localhost:8000
```

First launch downloads the InsightFace model weights into `~/.insightface`.

| Route | Purpose |
|---|---|
| `/login` | Admin dashboard |
| `/kiosk` | Auto-scan check-in screen |
| `/register` | Member face enrollment |

### Tests

```bash
pytest                          # 105 test functions across 9 test modules

playwright install              # once, before the end-to-end suite
pytest tests/test_e2e_playwright.py
```

### Deployment

`scripts/deploy_vps.sh` provisions an Ubuntu 24.04 VPS; `scripts/remote_update.sh`
ships subsequent releases.

---

## Known limitations

Listed honestly, because a reviewer will hit these:

1. **A fresh clone cannot provision its own database.** `scripts/` holds only incremental
   migrations from September 2026 onward. The DDL for the core tables (`users`,
   `attendance_logs`), for the `vector(512)` column and for the `match_faces` RPC was applied by hand in the Supabase
   console early in the project and never captured as a file. Reconstructing a baseline
   migration is the next piece of work on this repo.

2. **No latency measurement.** The 150 ms P95 figure is a design budget. The per-stage
   timing instrumentation exists, but no aggregate has been collected or published.

3. **No screenshots or demo video.** The kiosk runs on hardware at a venue, and published
   frames would show members' faces. A mock-data walkthrough is the right fix and has not
   been recorded yet.

4. **Accuracy is not formally benchmarked.** The matching threshold was tuned against the
   live member set by observation, not measured as FAR/FRR on a held-out set. "High accuracy"
   in an earlier version of this README was an unverified claim and has been removed.

5. **RLS does not cover the server path.** The backend is a privileged client (see
   [Decisions](#decisions-and-trade-offs)).

6. **Single-instance only.** The Q&A event bus keeps subscriber state in process memory, so
   running two workers splits the audience. Fine for one venue, wrong for horizontal scaling.

7. **Indonesian and English are mixed** across commit messages, code comments and migration
   files. Comments are Indonesian because the maintainers are; the API surface is English.

---

## License

MIT — see [LICENSE](LICENSE).
