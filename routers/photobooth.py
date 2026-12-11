import os
import re
import uuid
import base64
import html
import socket
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, Field
from core.observability import capture_error

router = APIRouter(tags=["photobooth"])

# Sengaja `def`: decode base64 dan menulis file ber-MB ke disk sama-sama
# sinkron. FastAPI menjalankannya di threadpool; sebagai `async def` ia
# membekukan event loop seluruh proses (lihat routers/users.py).

UPLOAD_DIR = Path("frontend/uploads/photobooth")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

class PhotoboothUploadDto(BaseModel):
    image: str = Field(..., description="Base64 encoded JPEG data string of the Photo Strip")
    gif_image: Optional[str] = Field(default="", description="Base64 encoded GIF data string")
    frame: str = Field(default="3-strip", description="Selected layout identifier")
    caption: str = Field(default="", description="Custom strip caption")

def get_lan_ip() -> str:
    """Retrieve host local network IP for accurate mobile QR code resolution."""
    configured_url = os.getenv("PHOTOBOOTH_BASE_URL")
    if configured_url:
        return configured_url.rstrip("/")
    
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.1)
        s.connect(("8.8.8.8", 80))
        lan_ip = s.getsockname()[0]
        s.close()
        return f"http://{lan_ip}:8000"
    except Exception:
        return "http://localhost:8000"

@router.post("/api/photobooth/upload")
def upload_photobooth_strip(request: Request, payload: PhotoboothUploadDto):
    try:
        raw_data = payload.image
        if "," in raw_data:
            raw_data = raw_data.split(",", 1)[1]

        image_bytes = base64.b64decode(raw_data)
        
        if len(image_bytes) > 12 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Ukuran foto melebihi batas 12MB.")

        photo_id = uuid.uuid4().hex[:8]
        filename = f"{photo_id}.jpg"
        file_path = UPLOAD_DIR / filename

        with open(file_path, "wb") as f:
            f.write(image_bytes)

        # Save Animated GIF if provided
        gif_filename = None
        gif_download_url = None
        if payload.gif_image and len(payload.gif_image) > 50:
            try:
                raw_gif = payload.gif_image
                if "," in raw_gif:
                    raw_gif = raw_gif.split(",", 1)[1]
                gif_bytes = base64.b64decode(raw_gif)
                gif_filename = f"{photo_id}.gif"
                gif_file_path = UPLOAD_DIR / gif_filename
                with open(gif_file_path, "wb") as gf:
                    gf.write(gif_bytes)
                gif_download_url = f"/static/uploads/photobooth/{gif_filename}"
            except Exception as ge:
                # Strip JPEG tetap tersimpan, jadi ini bukan kegagalan fatal —
                # tapi pengguna kehilangan GIF-nya tanpa tahu kenapa.
                capture_error(ge, where="photobooth.save_gif", photo_id=photo_id)
                print(f"Warning: Failed to save GIF: {ge}")

        base_host = get_lan_ip()
        view_url = f"/p/{photo_id}"
        full_qr_url = f"{base_host}/p/{photo_id}"
        download_url = f"/static/uploads/photobooth/{filename}"

        return {
            "status": "success",
            "photo_id": photo_id,
            "view_url": view_url,
            "download_url": download_url,
            "gif_download_url": gif_download_url,
            "qr_url": full_qr_url,
            "created_at": datetime.now(timezone.utc).isoformat()
        }
    except HTTPException:
        raise
    except Exception as e:
        capture_error(e, where="photobooth.upload_strip", frame=payload.frame)
        return JSONResponse(status_code=500, content={"status": "error", "message": str(e)})

# Bentuk ID yang dibuat upload_strip: uuid4().hex[:8]. Apa pun selain itu tidak
# pernah ada, jadi ditolak sebelum dipakai menyusun path atau disisipkan ke HTML
# (CodeQL: py/path-injection, py/reflective-xss).
PHOTO_ID_RE = re.compile(r"[0-9a-f]{8}")


def _photo_file(photo_id: str, ext: str) -> Optional[Path]:
    """Path berkas foto, atau None bila ID tidak sah atau keluar dari UPLOAD_DIR.

    Regex saja sudah cukup secara logika, tapi pemeriksaan kedua — normalisasi
    path lalu memastikan hasilnya tetap di dalam folder upload — adalah pola
    yang dikenali CodeQL sebagai pembersih, dan menjaga dari perubahan regex di
    kemudian hari.
    """
    if not PHOTO_ID_RE.fullmatch(photo_id):
        return None
    base = os.path.realpath(UPLOAD_DIR)
    candidate = os.path.realpath(os.path.join(base, photo_id + ext))
    if not candidate.startswith(base + os.sep):
        return None
    return Path(candidate)


# Halaman tujuan QR, bergaya tema Solace (album foto keluarga lama): dinding krem,
# foto sebagai cetakan berbingkai, huruf mengikuti poster (Urbanist, Coming Soon).
# Bukan f-string supaya CSS/JS tidak perlu kurung ganda; nilai yang disisipkan
# (__IMG__, __GIF__, __ID__) berasal dari nama berkas yang sudah tervalidasi.
_PHOTO_PAGE = """<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#2A1A10">
<title>Solace — Foto Natal Pemuda 2026</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@500;700;800&family=Coming+Soon&display=swap" rel="stylesheet">
<style>
  :root { --cream:#F3EAD6; --paper:#E9DCC0; --wood:#4A2E1C; --velvet:#6B1E24; --gold:#B8913F; --ink:#2A1A10; }
  * { box-sizing:border-box; margin:0; }
  html, body { min-height:100%; }
  body {
    font-family:"Urbanist","Century Gothic",system-ui,sans-serif; color:var(--wood);
    background:#d9c9a8 url(/static/assets/photobooth/themes/solace/img/wallpaper.webp) center/420px repeat;
    min-height:100dvh; display:flex; flex-direction:column; align-items:center;
    padding:max(18px, env(safe-area-inset-top)) 18px max(18px, env(safe-area-inset-bottom));
    -webkit-font-smoothing:antialiased;
  }
  body::before { content:""; position:fixed; inset:0; pointer-events:none;
    background:radial-gradient(120% 90% at 50% 40%, rgb(42 26 16 / 0) 40%, rgb(42 26 16 / .45) 100%); }
  .wrap { position:relative; width:100%; max-width:420px; display:flex; flex-direction:column; flex:1; gap:16px; }
  header { text-align:center; padding-top:6px; }
  .mark { font-weight:800; font-size:34px; letter-spacing:.05em; line-height:1; color:var(--wood); }
  .sub { font-family:"Coming Soon","Comic Neue",system-ui,sans-serif; text-transform:uppercase;
    letter-spacing:.16em; font-size:12px; margin-top:8px; color:rgb(74 46 28 / .85); }
  .tabs { display:flex; justify-content:center; gap:6px; }
  .tabs.hidden { display:none; }
  .tab { font:700 13px/1 inherit; font-family:inherit; padding:9px 18px; border-radius:999px; cursor:pointer;
    border:1px solid rgb(74 46 28 / .35); background:rgb(243 234 214 / .7); color:var(--wood); }
  .tab[aria-pressed="true"] { background:var(--wood); color:var(--cream); border-color:var(--wood); }
  main { flex:1; display:flex; align-items:center; justify-content:center; }
  .print { background:var(--cream); padding:10px 10px 14px; transform:rotate(-1.2deg);
    box-shadow:0 1px 0 rgb(255 255 255 / .6) inset, 0 14px 28px rgb(42 26 16 / .35), 0 3px 6px rgb(42 26 16 / .25); }
  .print img { display:block; max-width:100%; max-height:62dvh; width:auto; height:auto; }
  .print img.hidden { display:none; }
  .actions { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  .btn { display:flex; align-items:center; justify-content:center; gap:8px; min-height:50px; border-radius:14px;
    font:700 15px/1 inherit; font-family:inherit; text-decoration:none; cursor:pointer; }
  .btn svg { width:18px; height:18px; flex:none; }
  .btn-primary { background:var(--velvet); color:var(--cream); border:1px solid var(--gold);
    box-shadow:inset 0 0 0 2px rgb(184 145 63 / .25), 0 6px 14px rgb(107 30 36 / .35); }
  .btn-ghost { background:rgb(243 234 214 / .85); color:var(--wood); border:1px solid rgb(74 46 28 / .35); }
  .btn:active { transform:translateY(1px); }
  .hint { text-align:center; font-size:12px; font-weight:500; color:rgb(74 46 28 / .8); }
  footer { text-align:center; font-family:"Coming Soon","Comic Neue",system-ui,sans-serif; font-size:11px;
    letter-spacing:.14em; text-transform:uppercase; color:rgb(74 46 28 / .7); padding-bottom:4px; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="mark">SOLACE</div>
    <p class="sub">Natal Pemuda 2026</p>
  </header>

  <div class="tabs__TABS__" role="group" aria-label="Pilih foto atau GIF">
    <button type="button" class="tab" id="tab-strip" aria-pressed="true">Foto</button>
    <button type="button" class="tab" id="tab-gif" aria-pressed="false">GIF</button>
  </div>

  <main>
    <div class="print">
      <img id="img-strip" src="__IMG__" alt="Foto album Solace">
      <img id="img-gif" class="hidden" src="__GIF__" alt="GIF album Solace" loading="lazy">
    </div>
  </main>

  <div class="actions">
    <a id="btn-download" class="btn btn-primary" href="__IMG__" download="Solace_NatalPemuda2026___ID__.jpg">
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
      <span id="btn-download-label">Download foto</span>
    </a>
    <button type="button" id="btn-share" class="btn btn-ghost">
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/></svg>
      <span>Bagikan</span>
    </button>
  </div>
  <p class="hint">Kalau download tidak jalan, tekan dan tahan fotonya.</p>
  <footer>Komisi Pemuda GKI Bromo Malang</footer>
</div>
<script>
(function () {
  var tabStrip = document.getElementById('tab-strip');
  var tabGif = document.getElementById('tab-gif');
  var imgStrip = document.getElementById('img-strip');
  var imgGif = document.getElementById('img-gif');
  var btn = document.getElementById('btn-download');
  var label = document.getElementById('btn-download-label');
  function show(gif) {
    imgStrip.classList.toggle('hidden', gif);
    imgGif.classList.toggle('hidden', !gif);
    tabStrip.setAttribute('aria-pressed', String(!gif));
    tabGif.setAttribute('aria-pressed', String(gif));
    btn.href = gif ? '__GIF__' : '__IMG__';
    btn.download = gif ? 'Solace_NatalPemuda2026___ID__.gif' : 'Solace_NatalPemuda2026___ID__.jpg';
    label.textContent = gif ? 'Download GIF' : 'Download foto';
  }
  tabStrip.addEventListener('click', function () { show(false); });
  tabGif.addEventListener('click', function () { show(true); });
  document.getElementById('btn-share').addEventListener('click', function () {
    var url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: 'Solace — Natal Pemuda 2026', text: 'Foto album Solace, Natal Pemuda 2026 GKI Bromo Malang', url: url }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { alert('Tautan foto sudah disalin.'); });
    }
  });
})();
</script>
</body>
</html>
"""


@router.get("/p/{photo_id}", response_class=HTMLResponse)
def view_photobooth_photo(photo_id: str):
    file_path = _photo_file(photo_id, ".jpg")
    if file_path is None or not file_path.exists():
        return _photo_not_found()

    # Dari sini ID diambil dari nama berkas yang sudah tervalidasi, bukan lagi
    # dari URL.
    photo_id = file_path.stem
    filename = file_path.name
    gif_path = _photo_file(photo_id, ".gif")
    gif_filename = f"{photo_id}.gif"

    image_src = f"/static/uploads/photobooth/{filename}"
    has_gif = gif_path is not None and gif_path.exists()
    gif_src = f"/static/uploads/photobooth/{gif_filename}" if has_gif else ""

    return HTMLResponse(
        # html.escape tidak mengubah apa pun untuk ID heksadesimal yang sah, tapi
        # membuat penyisipan ke HTML aman tanpa bergantung pada regex di atas.
        content=_PHOTO_PAGE.replace("__IMG__", html.escape(image_src))
        .replace("__GIF__", html.escape(gif_src))
        .replace("__ID__", html.escape(photo_id))
        .replace("__TABS__", "" if has_gif else " hidden")
    )


def _photo_not_found() -> HTMLResponse:
    return HTMLResponse(
        status_code=404,
        content="""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Foto tidak ditemukan — Solace</title>
<link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@500;800&display=swap" rel="stylesheet">
<style>
  body { margin:0; min-height:100dvh; display:flex; align-items:center; justify-content:center; padding:24px;
    font-family:"Urbanist","Century Gothic",system-ui,sans-serif; color:#4A2E1C;
    background:#d9c9a8 url(/static/assets/photobooth/themes/solace/img/wallpaper.webp) center/420px repeat; }
  .card { max-width:360px; text-align:center; background:#F3EAD6; padding:28px 24px; transform:rotate(-1deg);
    box-shadow:0 14px 28px rgb(42 26 16 / .35); }
  h1 { font-size:22px; font-weight:800; margin:0 0 8px; }
  p { font-size:14px; font-weight:500; margin:0; line-height:1.5; }
</style>
</head>
<body>
  <div class="card">
    <h1>Foto tidak ditemukan</h1>
    <p>Tautannya mungkin salah atau fotonya sudah dihapus. Coba scan ulang kode QR di photobooth.</p>
  </div>
</body>
</html>
"""
    )
