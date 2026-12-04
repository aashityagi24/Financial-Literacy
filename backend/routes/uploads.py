"""Upload routes - File uploads for various content types"""
from fastapi import APIRouter, HTTPException, UploadFile, File
from pathlib import Path
import uuid
import os
import shutil
import zipfile
import threading
from services.object_storage import put_object, get_object, StorageQuotaError

# In-memory store for background assembly jobs.
# key: job_id (str), value: {"status": "pending"|"done"|"error", "url": str|None, "error": str|None}
# Single-pod deployment → plain dict is safe and lightweight.
_upload_jobs: dict = {}

# Upload directories
ROOT_DIR = Path(__file__).parent.parent
UPLOADS_DIR = ROOT_DIR / "uploads"
THUMBNAILS_DIR = UPLOADS_DIR / "thumbnails"
PDFS_DIR = UPLOADS_DIR / "pdfs"
ACTIVITIES_DIR = UPLOADS_DIR / "activities"
VIDEOS_DIR = UPLOADS_DIR / "videos"
STORE_IMAGES_DIR = UPLOADS_DIR / "store"
INVESTMENT_IMAGES_DIR = UPLOADS_DIR / "investments"
BADGES_DIR = UPLOADS_DIR / "badges"
GLOSSARY_IMAGES_DIR = UPLOADS_DIR / "glossary"

# Ensure directories exist (still used for zip-extracted activity bundles, which
# stay on local disk since object storage has no concept of a directory tree)
for dir_path in [THUMBNAILS_DIR, PDFS_DIR, ACTIVITIES_DIR, VIDEOS_DIR, STORE_IMAGES_DIR, INVESTMENT_IMAGES_DIR, BADGES_DIR, GLOSSARY_IMAGES_DIR]:
    dir_path.mkdir(parents=True, exist_ok=True)

router = APIRouter(prefix="/upload", tags=["uploads"])

def _put(relative_path: str, data: bytes, content_type: str):
    """Thin wrapper that converts StorageQuotaError → HTTP 402."""
    try:
        put_object(relative_path, data, content_type)
    except StorageQuotaError as e:
        raise HTTPException(status_code=402, detail=str(e))

@router.post("/image")
async def upload_general_image(file: UploadFile = File(...)):
    """Upload a general image (for glossary, etc.) - Max recommended size: 500KB, 400x400px. Supports WebP for lighter files."""
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image (JPG, PNG, WebP, GIF)")
    
    # Check file size (max 2MB)
    file.file.seek(0, 2)  # Seek to end
    size = file.file.tell()
    file.file.seek(0)  # Reset to start
    
    if size > 2 * 1024 * 1024:  # 2MB limit
        raise HTTPException(status_code=400, detail="Image must be smaller than 2MB")
    
    file_ext = file.filename.split(".")[-1].lower() if "." in file.filename else "png"
    if file_ext not in ["jpg", "jpeg", "png", "gif", "webp"]:
        file_ext = "png"
    
    filename = f"img_{uuid.uuid4().hex[:12]}.{file_ext}"
    content = await file.read()
    _put(f"glossary/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/glossary/{filename}"}

@router.post("/glossary-video")
async def upload_glossary_video(file: UploadFile = File(...)):
    """Upload a video for glossary terms - Max 50MB. Supports MP4, WebM."""
    allowed_types = ["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="File must be a video (MP4, WebM)")
    
    # Check file size (max 50MB)
    file.file.seek(0, 2)
    size = file.file.tell()
    file.file.seek(0)
    
    if size > 50 * 1024 * 1024:  # 50MB limit
        raise HTTPException(status_code=400, detail="Video must be smaller than 50MB")
    
    file_ext = file.filename.split(".")[-1].lower() if "." in file.filename else "mp4"
    if file_ext not in ["mp4", "webm", "m4v", "mov"]:
        file_ext = "mp4"
    
    filename = f"vid_{uuid.uuid4().hex[:12]}.{file_ext}"
    content = await file.read()
    _put(f"glossary/{filename}", content, file.content_type)  # Store in same category
    
    return {"url": f"/api/uploads/glossary/{filename}"}

@router.post("/badge")
async def upload_badge_image(file: UploadFile = File(...)):
    """Upload a badge image"""
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    
    file_ext = file.filename.split(".")[-1] if "." in file.filename else "png"
    filename = f"badge_{uuid.uuid4().hex[:12]}.{file_ext}"
    content = await file.read()
    _put(f"badges/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/badges/{filename}"}

@router.post("/thumbnail")
async def upload_thumbnail(file: UploadFile = File(...)):
    """Upload a thumbnail image"""
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    
    file_ext = file.filename.split(".")[-1] if "." in file.filename else "png"
    filename = f"{uuid.uuid4().hex[:16]}.{file_ext}"
    content = await file.read()
    _put(f"thumbnails/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/thumbnails/{filename}"}

@router.post("/pdf")
async def upload_pdf(file: UploadFile = File(...)):
    """Upload a PDF worksheet"""
    if not file.content_type == "application/pdf":
        raise HTTPException(status_code=400, detail="File must be a PDF")
    
    filename = f"{uuid.uuid4().hex[:16]}.pdf"
    content = await file.read()
    _put(f"pdfs/{filename}", content, "application/pdf")
    
    return {"url": f"/api/uploads/pdfs/{filename}"}

@router.post("/activity")
async def upload_activity_html(file: UploadFile = File(...)):
    """Upload an HTML activity (zip file with HTML and assets). Stays on local disk -
    it extracts into a multi-file bundle (HTML + assets referenced by relative path),
    which object storage (a flat key-value store) can't serve as a directory tree."""
    if not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="File must be a ZIP archive")
    
    folder_name = uuid.uuid4().hex[:16]
    activity_folder = ACTIVITIES_DIR / folder_name
    activity_folder.mkdir(parents=True, exist_ok=True)
    
    # Save the zip file temporarily
    zip_path = activity_folder / "temp.zip"
    with open(zip_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    
    # Extract the zip file
    try:
        with zipfile.ZipFile(zip_path, "r") as zip_ref:
            # Filter out __MACOSX metadata files
            for member in zip_ref.namelist():
                if "__MACOSX" in member or member.startswith("._") or "/._" in member:
                    continue
                zip_ref.extract(member, activity_folder)
        zip_path.unlink()  # Remove the zip file after extraction
        
        # Find any HTML file (not just index.html)
        html_file = None
        
        # First check for index.html
        if (activity_folder / "index.html").exists():
            html_file = "index.html"
        else:
            # Look for any .html or .htm file
            for item in activity_folder.iterdir():
                if item.is_file() and (item.suffix.lower() == '.html' or item.suffix.lower() == '.htm'):
                    html_file = item.name
                    break
                elif item.is_dir():
                    # Check subdirectory
                    for sub_item in item.iterdir():
                        if sub_item.is_file() and (sub_item.suffix.lower() == '.html' or sub_item.suffix.lower() == '.htm'):
                            # Move contents up from subdirectory
                            for move_item in item.iterdir():
                                shutil.move(str(move_item), str(activity_folder / move_item.name))
                            item.rmdir()
                            html_file = sub_item.name
                            break
                    if html_file:
                        break
        
        if not html_file:
            shutil.rmtree(activity_folder)
            raise HTTPException(status_code=400, detail="ZIP must contain an HTML file (.html or .htm)")
            
    except zipfile.BadZipFile:
        shutil.rmtree(activity_folder)
        raise HTTPException(status_code=400, detail="Invalid ZIP file")
    
    return {"url": f"/api/uploads/activities/{folder_name}/{html_file}", "folder": folder_name}

@router.post("/html")
async def upload_html_file(file: UploadFile = File(...)):
    """Upload a standalone HTML file (not zipped)"""
    if not file.filename.endswith(".html") and not file.filename.endswith(".htm"):
        raise HTTPException(status_code=400, detail="File must be an HTML file (.html or .htm)")
    
    folder_name = uuid.uuid4().hex[:16]
    content = await file.read()
    _put(f"activities/{folder_name}/index.html", content, "text/html")
    
    return {"url": f"/api/uploads/activities/{folder_name}/index.html", "folder": folder_name}

@router.post("/video")
async def upload_video_file(file: UploadFile = File(...)):
    """Upload an MP4 video file"""
    allowed_extensions = [".mp4", ".webm", ".mov"]
    file_ext = os.path.splitext(file.filename)[1].lower()
    
    if file_ext not in allowed_extensions:
        raise HTTPException(status_code=400, detail=f"File must be a video ({', '.join(allowed_extensions)})")
    
    # Generate unique filename
    filename = f"{uuid.uuid4().hex[:16]}{file_ext}"
    content = await file.read()
    _put(f"videos/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/videos/{filename}"}

@router.post("/walkthrough-video")
async def upload_walkthrough_video(file: UploadFile = File(...), user_type: str = "child"):
    """Upload a walkthrough video for a specific user type (child, parent, teacher)"""
    allowed_extensions = [".mp4", ".webm", ".mov"]
    file_ext = os.path.splitext(file.filename)[1].lower()
    
    if file_ext not in allowed_extensions:
        raise HTTPException(status_code=400, detail=f"File must be a video ({', '.join(allowed_extensions)})")
    
    if user_type not in ["child", "parent", "teacher"]:
        raise HTTPException(status_code=400, detail="user_type must be child, parent, or teacher")
    
    # Use user_type in filename for walkthrough video (overwrites any previous one for that type)
    filename = f"walkthrough_{user_type}{file_ext}"
    content = await file.read()
    _put(f"videos/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/videos/{filename}"}

@router.post("/walkthrough-poster")
async def upload_walkthrough_poster(file: UploadFile = File(...), user_type: str = "child"):
    """Upload a poster/thumbnail image for a walkthrough video"""
    # Allow image/* OR octet-stream (some browsers omit the MIME type for images)
    ct = file.content_type or ""
    if ct and not ct.startswith("image/") and ct != "application/octet-stream":
        raise HTTPException(status_code=400, detail=f"File must be an image, got: {ct}")

    if user_type not in ["child", "parent", "teacher"]:
        raise HTTPException(status_code=400, detail="user_type must be child, parent, or teacher")

    file_ext = os.path.splitext(file.filename or "")[1].lower() or ".jpg"
    filename = f"walkthrough_poster_{user_type}{file_ext}"
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty file received")
    _put(f"thumbnails/{filename}", content, ct or "image/jpeg")

    return {"url": f"/api/uploads/thumbnails/{filename}"}


@router.post("/goal-image")
async def upload_goal_image(file: UploadFile = File(...)):
    """Upload an image for a savings goal"""
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    
    # Generate unique filename
    file_ext = os.path.splitext(file.filename)[1].lower() or ".jpg"
    filename = f"goal_{uuid.uuid4().hex[:16]}{file_ext}"
    content = await file.read()
    _put(f"thumbnails/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/thumbnails/{filename}"}

@router.post("/store-image")
async def upload_store_image(file: UploadFile = File(...)):
    """Upload an image for store items"""
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    
    file_ext = file.filename.split(".")[-1] if "." in file.filename else "png"
    filename = f"{uuid.uuid4().hex[:16]}.{file_ext}"
    content = await file.read()
    _put(f"store/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/store/{filename}"}

@router.post("/investment-image")
async def upload_investment_image(file: UploadFile = File(...)):
    """Upload an image for investments (plant images or stock logos)"""
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    
    file_ext = file.filename.split(".")[-1] if "." in file.filename else "png"
    filename = f"{uuid.uuid4().hex[:16]}.{file_ext}"
    content = await file.read()
    _put(f"investments/{filename}", content, file.content_type)
    
    return {"url": f"/api/uploads/investments/{filename}"}


# ============== CHUNKED UPLOAD ==============
# Chunks are transient scratch data for one upload session, so each part is
# staged in object storage under chunks/{upload_id}/... and removed once the
# session's final file is assembled (see chunked_upload_complete below).
CHUNKS_DIR = UPLOADS_DIR / "chunks"
CHUNKS_DIR.mkdir(parents=True, exist_ok=True)

# Map destination types to public URL category
URL_PREFIX_MAP = {
    "video": "videos",
    "image": "glossary",
    "thumbnail": "thumbnails",
    "pdf": "pdfs",
    "badge": "badges",
    "quest": "quests",
    "repository": "repository",
    "store": "store",
    "glossary": "glossary",
    "investment": "investments",
    "goal": "thumbnails",
    "audio": "audio",
    "activity": "activities",
}

from fastapi import Form

@router.post("/chunked/init")
async def chunked_upload_init(filename: str = Form(...), dest_type: str = Form("video"), total_chunks: int = Form(1)):
    """Initialize a chunked upload session"""
    upload_id = uuid.uuid4().hex[:16]
    return {"upload_id": upload_id, "filename": filename, "dest_type": dest_type}

@router.post("/chunked/part")
async def chunked_upload_part(
    upload_id: str = Form(...),
    chunk_index: int = Form(...),
    file: UploadFile = File(...)
):
    """Upload a single chunk"""
    content = await file.read()
    try:
        put_object(f"chunks/{upload_id}/chunk_{chunk_index:04d}", content, "application/octet-stream")
    except StorageQuotaError as e:
        raise HTTPException(status_code=402, detail=str(e))
    return {"chunk_index": chunk_index, "received": len(content)}

@router.post("/chunked/complete")
async def chunked_upload_complete(
    upload_id: str = Form(...),
    filename: str = Form(...),
    dest_type: str = Form("video"),
    total_chunks: int = Form(1)
):
    """
    Start background assembly of chunks and return a job_id immediately.
    For activity/zip uploads the extraction is local and fast, so we still
    do it synchronously here to preserve the existing response shape.
    """
    def _read_chunk(i):
        try:
            data, _ = get_object(f"chunks/{upload_id}/chunk_{i:04d}")
            return data
        except Exception:
            raise RuntimeError(f"Missing chunk {i}")

    file_ext = os.path.splitext(filename)[1].lower()

    # ── Activity zip: local extraction, no object-storage round-trip on the
    # assembly step, so it completes quickly — keep it synchronous. ──────────
    if dest_type == "activity" and file_ext == ".zip":
        upload_dir = CHUNKS_DIR / upload_id
        upload_dir.mkdir(parents=True, exist_ok=True)
        temp_path = upload_dir / f"temp{file_ext}"
        try:
            with open(temp_path, "wb") as outfile:
                for i in range(total_chunks):
                    outfile.write(_read_chunk(i))
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        folder_name = uuid.uuid4().hex[:12]
        extract_dir = ACTIVITIES_DIR / folder_name
        extract_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(temp_path, 'r') as zip_ref:
            for member in zip_ref.namelist():
                if "__MACOSX" in member or member.startswith("._") or "/._" in member:
                    continue
                zip_ref.extract(member, extract_dir)

        html_file = None
        for f in extract_dir.rglob("*.html"):
            html_file = f.name
            break

        shutil.rmtree(upload_dir, ignore_errors=True)

        if html_file:
            return {"url": f"/api/uploads/activities/{folder_name}/{html_file}", "folder": folder_name}
        return {"url": f"/api/uploads/activities/{folder_name}/index.html", "folder": folder_name}

    # ── All other types (video, pdf, image, …): assemble in a background
    # thread so the HTTP request returns immediately and does not hit the
    # proxy timeout while fetching/uploading potentially large files. ─────────
    job_id = uuid.uuid4().hex[:16]
    _upload_jobs[job_id] = {"status": "pending", "url": None, "error": None}

    def _worker():
        try:
            from concurrent.futures import ThreadPoolExecutor, as_completed
            final_filename = f"{uuid.uuid4().hex[:16]}{file_ext}"

            # Fetch all chunks in parallel (up to 10 concurrent) to minimise
            # object-storage round-trip time.
            chunks: dict[int, bytes] = {}
            def _fetch(i):
                data, _ = get_object(f"chunks/{upload_id}/chunk_{i:04d}")
                return i, data

            with ThreadPoolExecutor(max_workers=10) as pool:
                futures = [pool.submit(_fetch, i) for i in range(total_chunks)]
                for fut in as_completed(futures):
                    i, data = fut.result()
                    chunks[i] = data

            assembled = b"".join(chunks[i] for i in range(total_chunks))

            url_prefix = URL_PREFIX_MAP.get(dest_type, "videos")
            content_type_guess = {
                ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
                ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
            }.get(file_ext, "application/octet-stream")
            try:
                put_object(f"{url_prefix}/{final_filename}", assembled, content_type_guess)
            except StorageQuotaError as e:
                _upload_jobs[job_id] = {"status": "error", "url": None, "error": str(e)}
                return

            # Clean up chunks in background so we don't hold the job result
            def _cleanup():
                for i in range(total_chunks):
                    try:
                        from services.object_storage import init_storage, STORAGE_URL, APP_NAME
                        import requests as _req
                        key = init_storage()
                        _req.delete(
                            f"{STORAGE_URL}/objects/{APP_NAME}/uploads/chunks/{upload_id}/chunk_{i:04d}",
                            headers={"X-Storage-Key": key}, timeout=10
                        )
                    except Exception:
                        pass
            threading.Thread(target=_cleanup, daemon=True).start()

            _upload_jobs[job_id] = {
                "status": "done",
                "url": f"/api/uploads/{url_prefix}/{final_filename}",
                "error": None,
            }
        except Exception as exc:
            _upload_jobs[job_id] = {"status": "error", "url": None, "error": str(exc)}

    threading.Thread(target=_worker, daemon=True).start()
    return {"job_id": job_id, "status": "pending"}


@router.get("/chunked/status/{job_id}")
async def chunked_upload_status(job_id: str):
    """Poll for the result of a background assembly job."""
    job = _upload_jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job
