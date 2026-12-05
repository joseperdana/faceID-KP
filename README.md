# FaceID-KP — Biometric Attendance Kiosk

Face-recognition attendance kiosk for a youth congregation of 100+ members at GKI Bromo, Malang.
Replaces a paper sign-in sheet that bottlenecked at the door every week.

Built and operated in production since 2025 — this is not a demo.

[![Python](https://img.shields.io/badge/Python-3.12-3670A0?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Screenshots:** not yet included. See [Known limitations](#known-limitations).

---

## What it does

A member walks up to a kiosk tablet. The camera detects a stable face, matches it against
enrolled members, and logs attendance — no queue, no sign-in sheet, no proxy check-ins.

Beyond check-in, the same service runs the congregation's live Q&A screen, a photobooth
pipeline, and an admin analytics dashboard.

| Capability | How it works |
|---|---|
| **Face matching** | InsightFace (ArcFace) 512-dim embeddings, cosine similarity via the `match_faces` Postgres RPC over `pgvector` |
| **Kiosk auto-scan** | Stability check across consecutive frames before firing, to stop duplicate and accidental triggers |
| **Geofencing** | Optional venue-coordinate boundary (`ENABLE_GEOFENCE`) so check-ins can't happen off-site |
| **Live Q&A** | Server-sent events feed an admin console and a projector display, with upvoting and text-to-speech |
| **Analytics** | Attendance heatmaps, peak-arrival curves, retention metrics |
| **Observability** | Sentry telemetry, request-logging middleware, a `client_perf` table, feature flags with RLS |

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
The member set is ~100–130 embeddings. At that scale an ANN index buys nothing measurable,
while a separate vector store would add a second system to deploy, back up and keep in sync
with the member table. Keeping vectors in the same Postgres row as the member record means
a match and its metadata come back in one query, and Supabase RLS covers both at once.
This decision inverts above roughly 10⁵ embeddings.

**ONNXRuntime inference isolated from the async event loop.**
InsightFace inference is CPU-bound and blocking. Called directly from an `async def` route
it stalls every other in-flight request — on a single-core VPS that means the Q&A display
freezes whenever someone checks in. Inference runs off the event loop instead, and
`tests/test_no_blocking_io.py` exists specifically to keep blocking calls from creeping
back into async paths.

**Server-sent events, not WebSockets, for the Q&A display.**
The data flows one way (server → display) and SSE reconnects on its own. WebSockets would
have meant handling reconnection and heartbeats by hand for no gain.

**Geofencing is opt-in, default off.**
GPS inside a concrete building is unreliable enough to lock out legitimate members. It ships
disabled and gets switched on per-event when the venue is known to have a clean fix.

**Face embeddings, not photos, are the stored artifact.**
The matching path persists 512-dim vectors rather than images. A leaked embedding is far less
damaging than a leaked face photo, and the system never needs the original image again after
enrollment.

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
pytest                          # 17 test modules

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
   `attendance_logs`) and for the `match_faces` RPC was applied by hand in the Supabase
   console early in the project and never captured as a file. Reconstructing a baseline
   migration is the next piece of work on this repo.

2. **No screenshots or demo video.** The kiosk runs on hardware at a venue, and published
   frames would show members' faces. A mock-data walkthrough is the right fix and has not
   been recorded yet.

3. **Accuracy is not formally benchmarked.** The matching threshold was tuned against the
   live member set by observation, not measured as FAR/FRR on a held-out set. "High accuracy"
   in an earlier version of this README was an unverified claim and has been removed.

4. **Single-instance only.** The Q&A event bus keeps subscriber state in process memory, so
   running two workers splits the audience. Fine for one venue, wrong for horizontal scaling.

5. **Indonesian and English are mixed** across commit messages, code comments and migration
   files. Comments are Indonesian because the maintainers are; the API surface is English.

---

## License

MIT — see [LICENSE](LICENSE).
