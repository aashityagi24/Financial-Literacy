"""Admin routes - User management, stats, content administration"""
from zoneinfo import ZoneInfo
from fastapi import APIRouter, HTTPException, Request, UploadFile, File
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from datetime import datetime, timezone, timedelta
from pathlib import Path
import uuid
import hashlib

_db = None
UPLOADS_DIR = Path("/app/backend/uploads")

def init_db(database):
    global _db
    _db = database

def get_db():
    if _db is None:
        raise RuntimeError("Database not initialized")
    return _db

IST = ZoneInfo("Asia/Kolkata")

router = APIRouter(prefix="/admin", tags=["admin"])

class UserCreateAdmin(BaseModel):
    name: str
    email: Optional[str] = None
    username: Optional[str] = None
    password: str
    role: str
    grade: Optional[int] = None

class TestUserCreate(BaseModel):
    name: str
    email: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    grade: int = 0

class TopicCreate(BaseModel):
    title: str
    description: str
    parent_id: Optional[str] = None
    thumbnail: Optional[str] = None
    order: int = 0
    min_grade: int = 0
    max_grade: int = 5

class LessonCreate(BaseModel):
    topic_id: str
    title: str
    content: str
    lesson_type: str
    media_url: Optional[str] = None
    duration_minutes: int = 5
    order: int = 0
    min_grade: int = 0
    max_grade: int = 5
    reward_coins: int = 5

# User Management
@router.get("/users")
async def get_users(request: Request):
    """Get all users with school info and subscription status"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    users = await db.users.find({}, {"_id": 0}).to_list(length=None)
    
    # Get all schools for lookup
    schools = await db.schools.find({}, {"_id": 0, "school_id": 1, "name": 1}).to_list(length=None)
    school_map = {s["school_id"]: s["name"] for s in schools}
    
    # Get all completed subscriptions for lookup
    now = datetime.now(timezone.utc).isoformat()
    all_subs = await db.subscriptions.find({
        "payment_status": "completed",
        "is_active": True,
    }, {"_id": 0, "parent_emails": 1, "child_user_ids": 1, "end_date": 1, "plan_type": 1, "duration": 1, "granted_by_admin": 1, "batch_name": 1, "grade": 1}).to_list(length=None)
    
    # Build lookup maps for both parent_emails (adult accounts) and
    # child_user_ids (used for email-less children granted a subscription).
    # Each key maps to a LIST because a user may hold more than one active
    # plan at once (e.g. the base Financial Literacy plan plus a standalone
    # Money Masters batch subscription).
    subs_by_email = {}
    subs_by_child = {}

    def _entry(sub, is_active):
        return {
            "subscription_status": "active" if is_active else "expired",
            "end_date": sub["end_date"],
            "plan_type": sub.get("plan_type", ""),
            "duration": sub.get("duration", ""),
            "granted_by_admin": sub.get("granted_by_admin", False),
            "batch_name": sub.get("batch_name"),
            "grade": sub.get("grade"),
        }

    for sub in all_subs:
        entry = _entry(sub, sub["end_date"] > now)
        for email in sub.get("parent_emails", []) or []:
            subs_by_email.setdefault(email, []).append(entry)
        for uid in sub.get("child_user_ids", []) or []:
            subs_by_child.setdefault(uid, []).append(entry)

    # Base-plan subscriptions are keyed only by the buying parent's email
    # (never child_user_ids), so a child row would otherwise show no plan at
    # all even though their linked parent is actively subscribed. Resolve
    # each child's linked parent(s) so their inherited base plan also shows.
    child_ids = [u["user_id"] for u in users if u.get("role") == "child"]
    child_to_parent_emails = {}
    if child_ids:
        links = await db.parent_child_links.find(
            {"child_id": {"$in": child_ids}, "status": "active"}, {"_id": 0, "parent_id": 1, "child_id": 1}
        ).to_list(length=None)
        parent_ids = list({l["parent_id"] for l in links})
        parent_users = await db.users.find(
            {"user_id": {"$in": parent_ids}}, {"_id": 0, "user_id": 1, "email": 1}
        ).to_list(length=None)
        parent_email_map = {p["user_id"]: (p.get("email") or "").lower() for p in parent_users}
        for l in links:
            pe = parent_email_map.get(l["parent_id"])
            if pe:
                child_to_parent_emails.setdefault(l["child_id"], []).append(pe)
    
    # Add school_name and subscription plan info to each user
    for user in users:
        school_id = user.get("school_id")
        user["school_name"] = school_map.get(school_id) if school_id else None
        # `user.get("email", "")` returns None if the field is stored as null
        # (children created without email have `email: None`). Guard with `or ""`
        # so `.lower()` never crashes and we simply treat them as email-less.
        email = (user.get("email") or "").lower()
        entries = (subs_by_email.get(email, []) if email else []) + subs_by_child.get(user.get("user_id"), [])
        if user.get("role") == "child":
            # Only inherit the parent's BASE plan (money_masters is always
            # purchased per-child and already captured via child_user_ids).
            for pe in child_to_parent_emails.get(user.get("user_id"), []):
                entries += [e for e in subs_by_email.get(pe, []) if e["plan_type"] != "money_masters"]
        if entries:
            active_entries = [e for e in entries if e["subscription_status"] == "active"]
            relevant = active_entries or entries
            user["subscription_status"] = "active" if active_entries else "expired"
            base = next((e for e in relevant if e["plan_type"] != "money_masters"), None)
            money_masters = next((e for e in relevant if e["plan_type"] == "money_masters"), None)
            if base:
                user["subscription_end_date"] = base["end_date"]
                user["subscription_granted_by_admin"] = base.get("granted_by_admin", False)
            if money_masters:
                user["money_masters_batch"] = {
                    "batch_name": money_masters.get("batch_name"),
                    "grade": money_masters.get("grade"),
                    "end_date": money_masters["end_date"],
                }
            user["active_plans"] = [
                {
                    "plan_type": e["plan_type"],
                    "label": f"Money Masters — {e.get('batch_name') or 'Batch'}" if e["plan_type"] == "money_masters" else "Financial Literacy — Full Plan",
                    "end_date": e["end_date"],
                }
                for e in relevant
            ]
        else:
            user["subscription_status"] = "inactive"
            user["active_plans"] = []
    
    return users

@router.post("/users")
async def create_user(data: UserCreateAdmin, request: Request):
    """Create a new user with password. Either an email or a username is
    required. Children may be created with username + password only."""
    from services.auth import require_admin
    from services.user_provisioning import create_child_user, resolve_username
    db = get_db()
    await require_admin(request)
    
    if data.role not in ("child", "parent", "teacher", "admin"):
        raise HTTPException(status_code=400, detail="Invalid role")
    
    if not data.email and not data.username:
        raise HTTPException(status_code=400, detail="Either email or username is required")
    
    if data.email:
        existing = await db.users.find_one({"email": data.email.lower()})
        if existing:
            raise HTTPException(status_code=400, detail="A user with this email already exists")
    
    if not data.password or len(data.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    
    try:
        # Children use the shared provisioning helper so wallet accounts and
        # username uniqueness are handled consistently.
        if data.role == "child":
            created = await create_child_user(
                db,
                name=data.name,
                grade=data.grade or 0,
                email=data.email,
                username=data.username,
                password=data.password,
            )
            return {"message": f"User {data.name} created successfully", "user_id": created["user_id"], "username": created["username"]}
        
        # Non-child accounts (parent/teacher/admin) still require email today.
        if not data.email:
            raise HTTPException(status_code=400, detail="Email is required for non-child accounts")
        username = await resolve_username(db, data.username, data.name, data.email)
        password_hash = hashlib.sha256(data.password.encode()).hexdigest()
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user_doc = {
            "user_id": user_id,
            "name": data.name.strip(),
            "username": username,
            "email": data.email.lower().strip(),
            "password_hash": password_hash,
            "role": data.role,
            "grade": data.grade if data.role == "child" else None,
            "balance": 0,
            "streak_count": 0,
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.users.insert_one(user_doc)
        return {"message": f"User {data.name} created successfully", "user_id": user_id, "username": username}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create user: {str(e)}")


@router.post("/users/test-user")
async def create_test_user(data: TestUserCreate, request: Request):
    """Create a child account flagged as a test user. Test users bypass
    progressive unlocking — every topic/subtopic/content item is visible and
    unlocked from day one. Supports both email and username+password modes."""
    from services.auth import require_admin
    from services.user_provisioning import create_child_user
    db = get_db()
    await require_admin(request)
    
    if not data.email and not data.username:
        raise HTTPException(status_code=400, detail="Either email or username is required")
    
    try:
        created = await create_child_user(
            db,
            name=data.name,
            grade=data.grade or 0,
            email=data.email,
            username=data.username,
            password=data.password,
            extra={"is_test_user": True},
        )
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    return {
        "message": f"Test user {data.name} created",
        "user_id": created["user_id"],
        "username": created["username"],
        "auto_generated_password": created["password"] if created["auto_generated_password"] else None,
    }


@router.put("/users/{user_id}/test-mode")
async def toggle_test_mode(user_id: str, request: Request):
    """Toggle the is_test_user flag for an existing user. Body: {is_test_user: bool}.
    When true, the user sees every piece of content unlocked regardless of
    progressive unlock state."""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    flag = bool(body.get("is_test_user", False))
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0, "name": 1})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    await db.users.update_one({"user_id": user_id}, {"$set": {"is_test_user": flag}})
    return {"message": f"Test mode {'enabled' if flag else 'disabled'} for {user['name']}", "is_test_user": flag}

@router.put("/users/{user_id}/role")
async def update_user_role(user_id: str, request: Request):
    """Update user role"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    body = await request.json()
    new_role = body.get("role")
    
    result = await db.users.update_one(
        {"user_id": user_id},
        {"$set": {"role": new_role}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    
    return {"message": "Role updated"}

@router.put("/users/{user_id}/grade")
async def update_user_grade(user_id: str, request: Request):
    """Update user grade (K=0, 1-9)"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    body = await request.json()
    new_grade = body.get("grade")
    
    if new_grade is not None and (not isinstance(new_grade, int) or new_grade < 0 or new_grade > 9):
        raise HTTPException(status_code=400, detail="Grade must be 0 (K) through 9")
    
    result = await db.users.update_one(
        {"user_id": user_id},
        {"$set": {"grade": new_grade}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    
    return {"message": f"Grade updated to {new_grade if new_grade else 'none'}"}


ADMIN_SUB_DURATION_MAP = {
    "1_day": {"days": 1, "label": "1 Day"},
    "1_week": {"days": 7, "label": "1 Week"},
    "1_month": {"days": 30, "label": "1 Month"},
}

@router.put("/users/{user_id}/subscription")
async def update_user_subscription(user_id: str, request: Request):
    """Admin grants or revokes subscription access for a user"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    body = await request.json()
    status = body.get("status")  # "active" or "inactive"
    duration = body.get("duration")  # "1_day", "1_week", "1_month"
    
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    email = (user.get("email") or "").lower()
    # Legacy behaviour: subscriptions are keyed by parent email. Children
    # created without email are keyed by their `user_id` so admin can still
    # activate a subscription for them.
    sub_query_key = "parent_emails" if email else "child_user_ids"
    sub_query_val = email if email else user_id

    if status == "active":
        if not duration or duration not in ADMIN_SUB_DURATION_MAP:
            raise HTTPException(status_code=400, detail="Valid duration required: 1_day, 1_week, 1_month")
        
        dur = ADMIN_SUB_DURATION_MAP[duration]
        now = datetime.now(timezone.utc)
        end_date = now + timedelta(days=dur["days"])
        
        # Check if user already has an active admin-granted subscription
        existing = await db.subscriptions.find_one({
            sub_query_key: sub_query_val,
            "granted_by_admin": True,
            "is_active": True
        })
        
        if existing:
            # Update existing
            await db.subscriptions.update_one(
                {"subscription_id": existing["subscription_id"]},
                {"$set": {
                    "start_date": now.isoformat(),
                    "end_date": end_date.isoformat(),
                    "duration": duration,
                    "duration_label": dur["label"],
                    "is_active": True,
                    "payment_status": "completed",
                }}
            )
        else:
            # Create new admin-granted subscription
            sub_id = f"sub_{uuid.uuid4().hex[:12]}"
            await db.subscriptions.insert_one({
                "subscription_id": sub_id,
                "plan_type": "admin_granted",
                "duration": duration,
                "duration_label": dur["label"],
                "num_parents": 1 if email else 0,
                "num_children": 5,
                "amount": 0,
                "razorpay_order_id": None,
                "razorpay_payment_id": None,
                "payment_status": "completed",
                "subscriber_name": user.get("name", ""),
                "subscriber_email": email,
                "subscriber_phone": "",
                "parent_emails": [email] if email else [],
                # For email-less children we key by user_id so the login-time
                # subscription check (which supports both keys) still works.
                "child_user_ids": [user_id] if not email else [],
                "start_date": now.isoformat(),
                "end_date": end_date.isoformat(),
                "is_active": True,
                "granted_by_admin": True,
                "created_at": now.isoformat(),
            })
        
        return {"message": f"Subscription activated for {dur['label']}", "end_date": end_date.isoformat()}
    
    elif status == "inactive":
        # Deactivate all admin-granted subscriptions for this user
        result = await db.subscriptions.update_many(
            {sub_query_key: sub_query_val, "granted_by_admin": True},
            {"$set": {"is_active": False}}
        )
        return {"message": "Subscription deactivated", "modified": result.modified_count}
    
    raise HTTPException(status_code=400, detail="Status must be 'active' or 'inactive'")


@router.post("/school-enquiry")
async def submit_school_enquiry(request: Request):
    """Submit a school subscription enquiry - public endpoint"""
    db = get_db()
    body = await request.json()
    
    school_name = (body.get("school_name") or "").strip()
    person_name = (body.get("person_name") or "").strip()
    contact_number = (body.get("contact_number") or "").strip()
    email = (body.get("email") or "").strip().lower()
    city = (body.get("city") or "").strip()
    designation = (body.get("designation") or "").strip()
    grades = body.get("grades", [])
    
    if not school_name:
        raise HTTPException(status_code=400, detail="School name is required")
    if not person_name:
        raise HTTPException(status_code=400, detail="Contact person name is required")
    if not contact_number or len(contact_number.replace(" ", "").replace("+", "")) < 10:
        raise HTTPException(status_code=400, detail="Valid contact number is required")
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Valid email is required")
    
    enquiry = {
        "enquiry_id": f"enq_{uuid.uuid4().hex[:12]}",
        "school_name": school_name,
        "person_name": person_name,
        "contact_number": contact_number,
        "email": email,
        "city": city,
        "designation": designation,
        "grades": grades,
        "status": "new",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    
    await db.school_enquiries.insert_one(enquiry)
    
    # Notify admins of new school enquiry
    try:
        from routes.notifications import notify_admins
        await notify_admins(
            "new_school_enquiry",
            "New School Enquiry",
            f"{school_name} ({person_name}, {city or 'N/A'}) submitted a school enquiry",
            related_id=enquiry["enquiry_id"]
        )
    except Exception:
        pass
    
    return {"message": "Enquiry submitted successfully", "enquiry_id": enquiry["enquiry_id"]}


@router.get("/school-enquiries")
async def get_school_enquiries(request: Request):
    """Get all school enquiries - admin only"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    enquiries = await db.school_enquiries.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return enquiries


@router.put("/school-enquiries/{enquiry_id}/status")
async def update_enquiry_status(enquiry_id: str, request: Request):
    """Update enquiry status - admin only"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    status = body.get("status", "").strip()
    if status not in ["new", "contacted", "converted", "closed"]:
        raise HTTPException(status_code=400, detail="Invalid status")
    result = await db.school_enquiries.update_one(
        {"enquiry_id": enquiry_id},
        {"$set": {"status": status, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Enquiry not found")
    return {"message": "Status updated"}


@router.delete("/school-enquiries/{enquiry_id}")
async def delete_enquiry(enquiry_id: str, request: Request):
    """Permanently delete a school enquiry"""
    from services.auth import require_admin
    await require_admin(request)
    db = get_db()
    result = await db.school_enquiries.delete_one({"enquiry_id": enquiry_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Enquiry not found")
    return {"message": "Enquiry deleted"}

@router.delete("/school-enquiries-bulk")
async def bulk_delete_enquiries(request: Request):
    """Permanently delete multiple enquiries"""
    from services.auth import require_admin
    await require_admin(request)
    db = get_db()
    body = await request.json()
    ids = body.get("enquiry_ids", [])
    if not ids:
        raise HTTPException(status_code=400, detail="No IDs provided")
    result = await db.school_enquiries.delete_many({"enquiry_id": {"$in": ids}})
    return {"message": f"Deleted {result.deleted_count} enquiries"}


@router.put("/users/{user_id}/reset-password")
async def admin_reset_password(user_id: str, request: Request):
    """Admin resets a user's password directly — no old password needed."""
    from services.auth import require_admin
    import hashlib
    db = get_db()
    await require_admin(request)

    body = await request.json()
    new_password = (body.get("new_password") or "").strip()
    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    user = await db.users.find_one({"user_id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    new_hash = hashlib.sha256(new_password.encode()).hexdigest()
    await db.users.update_one(
        {"user_id": user_id},
        {"$set": {"password_hash": new_hash, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    # Invalidate all existing sessions so user must log in with the new password
    await db.user_sessions.delete_many({"user_id": user_id})

    return {"success": True, "message": f"Password reset for {user.get('name', user_id)}"}


@router.delete("/users/{user_id}")
async def delete_user(user_id: str, request: Request):
    """Delete a user and all related data completely"""
    from services.auth import require_admin
    db = get_db()
    admin = await require_admin(request)
    
    # Don't allow deleting yourself
    if user_id == admin["user_id"]:
        raise HTTPException(status_code=400, detail="Cannot delete your own account")
    
    user = await db.users.find_one({"user_id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if user.get("role") == "admin":
        raise HTTPException(status_code=403, detail="Cannot delete admin users")
    
    # Cascading delete - remove ALL user data
    await db.users.delete_one({"user_id": user_id})
    await db.wallet_accounts.delete_many({"user_id": user_id})
    await db.transactions.delete_many({"user_id": user_id})
    await db.transactions.delete_many({"from_user_id": user_id})
    await db.transactions.delete_many({"to_user_id": user_id})
    await db.notifications.delete_many({"user_id": user_id})
    await db.quest_completions.delete_many({"user_id": user_id})
    await db.user_content_progress.delete_many({"user_id": user_id})
    await db.user_achievements.delete_many({"user_id": user_id})
    await db.farms.delete_many({"user_id": user_id})
    await db.stock_portfolios.delete_many({"user_id": user_id})
    await db.savings_goals.delete_many({"child_id": user_id})
    await db.parent_child_links.delete_many({"$or": [{"parent_id": user_id}, {"child_id": user_id}]})
    await db.classroom_students.delete_many({"student_id": user_id})
    await db.user_sessions.delete_many({"user_id": user_id})
    await db.gift_requests.delete_many({"$or": [{"from_user_id": user_id}, {"to_user_id": user_id}]})
    await db.charitable_donations.delete_many({"user_id": user_id})
    await db.daily_rewards.delete_many({"user_id": user_id})
    await db.avatars.delete_many({"user_id": user_id})
    await db.store_purchases.delete_many({"user_id": user_id})
    
    # If teacher, delete their classrooms and related data
    if user.get("role") == "teacher":
        classrooms = await db.classrooms.find({"teacher_id": user_id}).to_list(100)
        for classroom in classrooms:
            await db.classroom_students.delete_many({"classroom_id": classroom["classroom_id"]})
            await db.announcements.delete_many({"classroom_id": classroom["classroom_id"]})
        await db.classrooms.delete_many({"teacher_id": user_id})
        await db.new_quests.delete_many({"creator_id": user_id, "creator_type": "teacher"})
    
    # If parent, delete their chores/allowances
    if user.get("role") == "parent":
        await db.parent_chores.delete_many({"parent_id": user_id})
        await db.new_quests.delete_many({"creator_id": user_id, "creator_type": "parent"})
        await db.allowances.delete_many({"parent_id": user_id})
        await db.reward_penalties.delete_many({"parent_id": user_id})
        await db.chore_submissions.delete_many({"parent_id": user_id})
    
    # Delete lending/borrowing data
    await db.loans.delete_many({"$or": [{"borrower_id": user_id}, {"lender_id": user_id}]})
    await db.loan_requests.delete_many({"$or": [{"borrower_id": user_id}, {"lender_id": user_id}]})
    await db.credit_scores.delete_many({"user_id": user_id})
    
    # Delete stock holdings
    await db.stock_holdings.delete_many({"user_id": user_id})
    
    # If child, also remove from parent's children array and update parent_id references
    if user.get("role") == "child":
        parent_id = user.get("parent_id")
        if parent_id:
            await db.users.update_one(
                {"user_id": parent_id},
                {"$pull": {"children": {"user_id": user_id}}}
            )
    
    return {"message": f"User {user.get('name', user_id)} and all related data deleted successfully"}

# Stats
@router.get("/stats")
async def get_admin_stats(request: Request):
    """Get platform statistics (admin only)"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    stats = {
        "users": {
            "total": await db.users.count_documents({}),
            "children": await db.users.count_documents({"role": "child"}),
            "parents": await db.users.count_documents({"role": "parent"}),
            "teachers": await db.users.count_documents({"role": "teacher"}),
            "admins": await db.users.count_documents({"role": "admin"}),
            "schools": await db.schools.count_documents({})
        },
        "content": {
            "topics": await db.content_topics.count_documents({"parent_id": None}),
            "subtopics": await db.content_topics.count_documents({"parent_id": {"$ne": None}}),
            "total_content": await db.content_items.count_documents({})
        },
        "legacy_content": {
            "topics": await db.learning_topics.count_documents({}),
            "lessons": await db.learning_lessons.count_documents({}),
            "books": await db.books.count_documents({}),
            "activities": await db.activities.count_documents({}),
            "quizzes": await db.quizzes.count_documents({})
        },
        "store": {
            "items": await db.admin_store_items.count_documents({}),
            "purchases": await db.purchases.count_documents({})
        },
        "investments": {
            "plants": await db.investment_plants.count_documents({}),
            "stocks": await db.investment_stocks.count_documents({}),
            "farms": len(await db.farm_plots.distinct("user_id"))
        },
        "engagement": {
            "content_completed": await db.user_content_progress.count_documents({"completed": True})
        },
        "quests": await db.new_quests.count_documents({"creator_type": "admin"}),
        "classrooms": await db.classrooms.count_documents({})
    }
    
    return stats

# Topics Management
@router.post("/topics")
async def create_topic(data: TopicCreate, request: Request):
    """Create a learning topic"""
    from services.auth import require_admin
    db = get_db()
    user = await require_admin(request)
    
    topic_doc = {
        "topic_id": f"topic_{uuid.uuid4().hex[:12]}",
        "title": data.title,
        "description": data.description,
        "parent_id": data.parent_id,
        "thumbnail": data.thumbnail,
        "order": data.order,
        "min_grade": data.min_grade,
        "max_grade": data.max_grade,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": user["user_id"]
    }
    await db.content_topics.insert_one(topic_doc)
    return {"topic_id": topic_doc["topic_id"], "message": "Topic created"}

@router.put("/topics/{topic_id}")
async def update_topic(topic_id: str, data: TopicCreate, request: Request):
    """Update a topic"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    await db.content_topics.update_one(
        {"topic_id": topic_id},
        {"$set": {
            "title": data.title,
            "description": data.description,
            "thumbnail": data.thumbnail,
            "min_grade": data.min_grade,
            "max_grade": data.max_grade
        }}
    )
    return {"message": "Topic updated"}

@router.delete("/topics/{topic_id}")
async def delete_topic(topic_id: str, request: Request):
    """Delete a topic"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.content_topics.delete_one({"topic_id": topic_id})
    return {"message": "Topic deleted"}

# Lessons Management
@router.post("/lessons")
async def create_lesson(data: LessonCreate, request: Request):
    """Create a lesson"""
    from services.auth import require_admin
    db = get_db()
    user = await require_admin(request)
    
    lesson_doc = {
        "lesson_id": f"lesson_{uuid.uuid4().hex[:12]}",
        "topic_id": data.topic_id,
        "title": data.title,
        "content": data.content,
        "lesson_type": data.lesson_type,
        "media_url": data.media_url,
        "duration_minutes": data.duration_minutes,
        "order": data.order,
        "min_grade": data.min_grade,
        "max_grade": data.max_grade,
        "reward_coins": data.reward_coins,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": user["user_id"]
    }
    await db.learning_lessons.insert_one(lesson_doc)
    return {"lesson_id": lesson_doc["lesson_id"], "message": "Lesson created"}

@router.put("/lessons/{lesson_id}")
async def update_lesson(lesson_id: str, data: LessonCreate, request: Request):
    """Update a lesson"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    await db.learning_lessons.update_one(
        {"lesson_id": lesson_id},
        {"$set": {
            "title": data.title,
            "content": data.content,
            "lesson_type": data.lesson_type,
            "media_url": data.media_url,
            "duration_minutes": data.duration_minutes,
            "min_grade": data.min_grade,
            "max_grade": data.max_grade,
            "reward_coins": data.reward_coins
        }}
    )
    return {"message": "Lesson updated"}

@router.delete("/lessons/{lesson_id}")
async def delete_lesson(lesson_id: str, request: Request):
    """Delete a lesson"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.learning_lessons.delete_one({"lesson_id": lesson_id})
    return {"message": "Lesson deleted"}

# Trigger allowances manually
@router.post("/trigger-allowances")
async def trigger_allowances(request: Request):
    """Manually trigger allowance processing"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    allowances = await db.allowances.find({"active": True}).to_list(1000)
    
    processed = 0
    for allowance in allowances:
        last_paid = allowance.get("last_paid_on")
        if last_paid == today:
            continue
        
        await db.wallet_accounts.update_one(
            {"user_id": allowance["child_id"], "account_type": "spending"},
            {"$inc": {"balance": allowance["amount"]}}
        )
        
        await db.transactions.insert_one({
            "transaction_id": f"trans_{uuid.uuid4().hex[:12]}",
            "user_id": allowance["child_id"],
            "to_account": "spending",
            "amount": allowance["amount"],
            "transaction_type": "allowance",
            "description": "Recurring allowance",
            "created_at": datetime.now(timezone.utc).isoformat()
        })
        
        await db.allowances.update_one(
            {"allowance_id": allowance["allowance_id"]},
            {"$set": {"last_paid_on": today}}
        )
        processed += 1
    
    return {"message": f"Processed {processed} allowances"}


# ============== ADMIN STORE MANAGEMENT ==============

@router.get("/store/categories")
async def admin_get_store_categories(request: Request):
    """Get all store categories"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    return await db.admin_store_categories.find({}, {"_id": 0}).sort("order", 1).to_list(100)

@router.post("/store/categories")
async def admin_create_store_category(request: Request):
    """Create a store category"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    category_id = f"cat_{uuid.uuid4().hex[:12]}"
    max_order = await db.admin_store_categories.find_one(sort=[("order", -1)])
    new_order = (max_order["order"] + 1) if max_order else 0
    
    await db.admin_store_categories.insert_one({
        "category_id": category_id,
        "name": body.get("name", "New Category"),
        "icon": body.get("icon", "🏷️"),
        "order": new_order
    })
    return {"message": "Category created", "category_id": category_id}

@router.put("/store/categories/{category_id}")
async def admin_update_store_category(category_id: str, request: Request):
    """Update a store category"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    update = {k: v for k, v in body.items() if k in ["name", "icon", "order", "is_active", "image_url", "color"]}
    await db.admin_store_categories.update_one({"category_id": category_id}, {"$set": update})
    return {"message": "Category updated"}

@router.delete("/store/categories/{category_id}")
async def admin_delete_store_category(category_id: str, request: Request):
    """Delete a store category"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.admin_store_categories.delete_one({"category_id": category_id})
    return {"message": "Category deleted"}

@router.get("/store/items")
async def admin_get_store_items(request: Request):
    """Get all store items"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    items = await db.admin_store_items.find({}, {"_id": 0}).to_list(500)
    return items

@router.post("/store/items")
async def admin_create_store_item(request: Request):
    """Create a store item"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    item_id = f"item_{uuid.uuid4().hex[:12]}"
    await db.admin_store_items.insert_one({
        "item_id": item_id,
        "name": body.get("name", "New Item"),
        "description": body.get("description", ""),
        "price": body.get("price", 10),
        "category_id": body.get("category_id"),
        "image_url": body.get("image_url"),
        "stock": body.get("stock", -1),
        "is_active": body.get("is_active", True),
        "min_grade": body.get("min_grade", 0),
        "max_grade": body.get("max_grade", 5),
        "unit": body.get("unit", "piece"),
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    return {"message": "Item created", "item_id": item_id}

@router.put("/store/items/{item_id}")
async def admin_update_store_item(item_id: str, request: Request):
    """Update a store item"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    fields = ["name", "description", "price", "category_id", "image_url", "stock", "is_active", "min_grade", "max_grade", "unit"]
    update = {k: v for k, v in body.items() if k in fields}
    await db.admin_store_items.update_one({"item_id": item_id}, {"$set": update})
    return {"message": "Item updated"}

@router.delete("/store/items/{item_id}")
async def admin_delete_store_item(item_id: str, request: Request):
    """Delete a store item"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.admin_store_items.delete_one({"item_id": item_id})
    return {"message": "Item deleted"}

# ============== ADMIN GARDEN MANAGEMENT ==============

@router.get("/garden/plants")
async def admin_get_garden_plants(request: Request):
    """Get all garden plants"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    return await db.investment_plants.find({}, {"_id": 0}).to_list(100)

@router.post("/garden/plants")
async def admin_create_garden_plant(request: Request):
    """Create a garden plant type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    plant_id = f"plant_{uuid.uuid4().hex[:12]}"
    await db.investment_plants.insert_one({
        "plant_id": plant_id,
        "name": body.get("name", "New Plant"),
        "emoji": body.get("emoji", "🌱"),
        "description": body.get("description", ""),
        "seed_cost": int(body.get("seed_cost", 10)),
        "growth_days": int(body.get("growth_days", 7)),
        "harvest_yield": int(body.get("harvest_yield", 10)),
        "yield_unit": body.get("yield_unit", "pieces"),
        "base_sell_price": int(body.get("base_sell_price", 5)),
        "price_fluctuation_percent": int(body.get("price_fluctuation_percent", 10)),
        "water_frequency_hours": int(body.get("water_frequency_hours", 24)),
        "min_grade": int(body.get("min_grade", 1)),
        "max_grade": int(body.get("max_grade", 2)),
        "is_active": body.get("is_active", True)
    })
    return {"message": "Plant created", "plant_id": plant_id}

@router.put("/garden/plants/{plant_id}")
async def admin_update_garden_plant(plant_id: str, request: Request):
    """Update a garden plant type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    fields = ["name", "emoji", "description", "seed_cost", "growth_days", "harvest_yield", 
              "yield_unit", "base_sell_price", "price_fluctuation_percent", "water_frequency_hours",
              "min_grade", "max_grade", "is_active"]
    update = {}
    for k, v in body.items():
        if k in fields:
            # Ensure numeric fields are integers
            if k in ["seed_cost", "growth_days", "harvest_yield", "base_sell_price", 
                     "price_fluctuation_percent", "water_frequency_hours", "min_grade", "max_grade"]:
                update[k] = int(v) if v is not None else v
            else:
                update[k] = v
    await db.investment_plants.update_one({"plant_id": plant_id}, {"$set": update})
    return {"message": "Plant updated"}

@router.delete("/garden/plants/{plant_id}")
async def admin_delete_garden_plant(plant_id: str, request: Request):
    """Delete a garden plant type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.investment_plants.delete_one({"plant_id": plant_id})
    return {"message": "Plant deleted"}

# ============== ADMIN INVESTMENT MANAGEMENT ==============

@router.get("/investments/plants")
async def admin_get_investment_plants(request: Request):
    """Get all investment plant types"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    return await db.investment_plants.find({}, {"_id": 0}).to_list(100)

@router.post("/investments/plants")
async def admin_create_investment_plant(request: Request):
    """Create an investment plant type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    plant_id = f"plant_{uuid.uuid4().hex[:12]}"
    await db.investment_plants.insert_one({
        "plant_id": plant_id,
        "name": body.get("name"),
        "description": body.get("description", ""),
        "seed_cost": body.get("seed_cost", 10),
        "growth_days": body.get("growth_days", 7),
        "harvest_min": body.get("harvest_min", 15),
        "harvest_max": body.get("harvest_max", 25),
        "image_url": body.get("image_url"),
        "growth_stages": body.get("growth_stages", 4),
        "min_grade": body.get("min_grade", 0),
        "max_grade": body.get("max_grade", 2)
    })
    return {"message": "Plant type created", "plant_id": plant_id}

@router.put("/investments/plants/{plant_id}")
async def admin_update_investment_plant(plant_id: str, request: Request):
    """Update an investment plant type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    fields = ["name", "description", "seed_cost", "growth_days", "harvest_min", "harvest_max", "image_url", "growth_stages", "min_grade", "max_grade"]
    update = {k: v for k, v in body.items() if k in fields}
    await db.investment_plants.update_one({"plant_id": plant_id}, {"$set": update})
    return {"message": "Plant type updated"}

@router.delete("/investments/plants/{plant_id}")
async def admin_delete_investment_plant(plant_id: str, request: Request):
    """Delete an investment plant type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.investment_plants.delete_one({"plant_id": plant_id})
    return {"message": "Plant type deleted"}

@router.get("/investments/stocks")
async def admin_get_investment_stocks(request: Request):
    """Get all investment stocks"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    return await db.investment_stocks.find({}, {"_id": 0}).to_list(100)

@router.post("/investments/stocks")
async def admin_create_investment_stock(request: Request):
    """Create an investment stock"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    stock_id = f"stock_{uuid.uuid4().hex[:12]}"
    await db.investment_stocks.insert_one({
        "stock_id": stock_id,
        "name": body.get("name"),
        "ticker": body.get("ticker"),
        "description": body.get("description", ""),
        "category_id": body.get("category_id"),
        "base_price": body.get("base_price", 100),
        "current_price": body.get("current_price", body.get("base_price", 100)),
        "min_price": body.get("min_price", 1),
        "max_price": body.get("max_price", 1000),
        "volatility": body.get("volatility", 0.1),
        "min_lot_size": body.get("min_lot_size", 1),
        "what_they_do": body.get("what_they_do", ""),
        "why_price_changes": body.get("why_price_changes", ""),
        "risk_level": body.get("risk_level", "medium"),
        "dividend_yield": body.get("dividend_yield", 0),
        "trend": body.get("trend", 0),
        "logo_url": body.get("logo_url"),
        "min_grade": body.get("min_grade", 6),
        "max_grade": body.get("max_grade", 9),
        "is_active": True,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    return {"message": "Stock created", "stock_id": stock_id}

@router.put("/investments/stocks/{stock_id}")
async def admin_update_investment_stock(stock_id: str, request: Request):
    """Update an investment stock"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    fields = ["name", "ticker", "description", "category_id", "base_price", "current_price", "min_price", "max_price",
              "min_lot_size", "what_they_do", "why_price_changes", "risk_level", "dividend_yield",
              "volatility", "trend", "logo_url", "min_grade", "max_grade", "is_active"]
    update = {k: v for k, v in body.items() if k in fields}
    if update.get("base_price"):
        # Stocks saved before base_price was stored were stuck at a default price of 100
        broken = await db.investment_stocks.find_one({"stock_id": stock_id, "base_price": None}, {"_id": 1})
        if broken:
            update.update(current_price=update["base_price"], min_price=1, max_price=1000)
    await db.investment_stocks.update_one({"stock_id": stock_id}, {"$set": update})
    return {"message": "Stock updated"}

@router.delete("/investments/stocks/{stock_id}")
async def admin_delete_investment_stock(stock_id: str, request: Request):
    """Delete an investment stock"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.investment_stocks.delete_one({"stock_id": stock_id})
    return {"message": "Stock deleted"}

# ============== ADMIN STOCK CATEGORIES & NEWS ==============

@router.get("/stock-categories")
async def admin_get_stock_categories(request: Request):
    """Get all stock categories"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    return await db.stock_categories.find({}, {"_id": 0}).to_list(100)

@router.post("/stock-categories")
async def admin_create_stock_category(request: Request):
    """Create a stock category"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    category_id = f"scat_{uuid.uuid4().hex[:12]}"
    await db.stock_categories.insert_one({
        "category_id": category_id,
        "name": body.get("name"),
        "description": body.get("description", ""),
        "icon": body.get("icon", "📈"),
        "color": body.get("color", "#3B82F6")
    })
    return {"message": "Stock category created", "category_id": category_id}

@router.put("/stock-categories/{category_id}")
async def admin_update_stock_category(category_id: str, request: Request):
    """Update a stock category"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    update = {k: v for k, v in body.items() if k in ["name", "description", "icon", "color"]}
    await db.stock_categories.update_one({"category_id": category_id}, {"$set": update})
    return {"message": "Stock category updated"}

@router.delete("/stock-categories/{category_id}")
async def admin_delete_stock_category(category_id: str, request: Request):
    """Delete a stock category"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.stock_categories.delete_one({"category_id": category_id})
    return {"message": "Stock category deleted"}

@router.get("/stock-news")
async def admin_get_stock_news(request: Request):
    """Get all stock news"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    return await db.stock_news.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)

# Every field the news form sends, with the value used when it is left out
STOCK_NEWS_FIELDS = {
    "title": "", "description": "", "category_id": None, "stock_id": None,
    "impact_type": "neutral", "impact_percent": 0, "effective_date": None,
    "is_prediction": False, "prediction_accuracy": None,
    "prediction_target_price": None, "prediction_target_date": None,
    "is_active": True,
}

@router.post("/stock-news")
async def admin_create_stock_news(request: Request):
    """Create stock news"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    news_id = f"news_{uuid.uuid4().hex[:12]}"
    news = {k: body.get(k, default) for k, default in STOCK_NEWS_FIELDS.items()}
    news["effective_date"] = news["effective_date"] or datetime.now(IST).strftime("%Y-%m-%d")
    await db.stock_news.insert_one({
        **news,
        "news_id": news_id,
        "is_applied": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    return {"message": "News created", "news_id": news_id}

@router.put("/stock-news/{news_id}")
async def admin_update_stock_news(news_id: str, request: Request):
    """Update stock news"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    update = {k: v for k, v in body.items() if k in STOCK_NEWS_FIELDS}
    await db.stock_news.update_one({"news_id": news_id}, {"$set": update})
    return {"message": "News updated"}

@router.delete("/stock-news/{news_id}")
async def admin_delete_stock_news(news_id: str, request: Request):
    """Delete stock news"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.stock_news.delete_one({"news_id": news_id})
    return {"message": "News deleted"}


@router.post("/stock-news/{news_id}/apply")
async def admin_apply_stock_news(news_id: str, request: Request):
    """Apply news impact to stock price"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    news = await db.stock_news.find_one({"news_id": news_id})
    if not news:
        raise HTTPException(status_code=404, detail="News not found")
    
    if news.get("is_applied"):
        raise HTTPException(status_code=400, detail="This news has already been applied")
    
    percent = abs(news.get("impact_percent") or 0)
    direction = {"positive": 1, "negative": -1}.get(news.get("impact_type"), 0)
    if not percent or not direction:
        raise HTTPException(status_code=400, detail="This news has no positive or negative impact to apply")
    
    # One stock, else one industry, else every stock
    query = {"is_active": {"$ne": False}}
    if news.get("stock_id"):
        query["stock_id"] = news["stock_id"]
    elif news.get("category_id"):
        query["category_id"] = news["category_id"]
    
    now = datetime.now(timezone.utc).isoformat()
    stocks = await db.investment_stocks.find(query, {"_id": 0, "stock_id": 1, "current_price": 1}).to_list(None)
    for stock in stocks:
        price = round(max(1, stock["current_price"] * (1 + direction * percent / 100)), 2)
        entry = {"date": datetime.now(IST).strftime("%Y-%m-%d"), "price": price, "close_price": price, "timestamp": now}
        await db.investment_stocks.update_one(
            {"stock_id": stock["stock_id"]},
            {
                "$set": {"current_price": price, "last_price_update": now},
                "$push": {"price_history": {"$each": [entry], "$slice": -30}}
            }
        )
    
    await db.stock_news.update_one(
        {"news_id": news_id},
        {"$set": {"is_applied": True, "applied_at": now}}
    )
    
    return {"message": f"News applied to {len(stocks)} stock{'' if len(stocks) == 1 else 's'}"}

# ============== ADMIN QUIZ, BOOK, ACTIVITY MANAGEMENT ==============

@router.post("/quizzes")
async def admin_create_quiz(request: Request):
    """Create a quiz for a lesson"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    quiz_id = f"quiz_{uuid.uuid4().hex[:12]}"
    await db.quizzes.insert_one({
        "quiz_id": quiz_id,
        "lesson_id": body.get("lesson_id"),
        "title": body.get("title", "Quiz"),
        "questions": body.get("questions", []),
        "passing_score": body.get("passing_score", 70),
        "reward_coins": body.get("reward_coins", 10),
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    return {"message": "Quiz created", "quiz_id": quiz_id}

@router.post("/books")
async def admin_create_book(request: Request):
    """Create a learning book"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    book_id = f"book_{uuid.uuid4().hex[:12]}"
    await db.books.insert_one({
        "book_id": book_id,
        "title": body.get("title"),
        "description": body.get("description", ""),
        "cover_image": body.get("cover_image"),
        "content_url": body.get("content_url"),
        "min_grade": body.get("min_grade", 0),
        "max_grade": body.get("max_grade", 5),
        "reward_coins": body.get("reward_coins", 5),
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    return {"message": "Book created", "book_id": book_id}

@router.delete("/books/{book_id}")
async def admin_delete_book(book_id: str, request: Request):
    """Delete a book"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.books.delete_one({"book_id": book_id})
    return {"message": "Book deleted"}

@router.post("/activities")
async def admin_create_activity(request: Request):
    """Create a learning activity"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    activity_id = f"act_{uuid.uuid4().hex[:12]}"
    await db.activities.insert_one({
        "activity_id": activity_id,
        "title": body.get("title"),
        "description": body.get("description", ""),
        "activity_type": body.get("activity_type", "interactive"),
        "activity_url": body.get("activity_url"),
        "thumbnail": body.get("thumbnail"),
        "min_grade": body.get("min_grade", 0),
        "max_grade": body.get("max_grade", 5),
        "reward_coins": body.get("reward_coins", 10),
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    return {"message": "Activity created", "activity_id": activity_id}

@router.delete("/activities/{activity_id}")
async def admin_delete_activity(activity_id: str, request: Request):
    """Delete an activity"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    await db.activities.delete_one({"activity_id": activity_id})
    return {"message": "Activity deleted"}

# ============== ADMIN INVESTMENT SIMULATION ==============

@router.get("/investments/stocks/{stock_id}/history")
async def admin_get_stock_history(stock_id: str, request: Request, days: int = 30):
    """Get stock price history"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    history = await db.stock_price_history.find(
        {"stock_id": stock_id},
        {"_id": 0}
    ).sort("date", -1).limit(days).to_list(days)
    
    return list(reversed(history))

@router.post("/investments/simulate-fluctuation")
async def admin_simulate_fluctuation(request: Request):
    """Manually trigger stock price fluctuation"""
    from services.auth import require_admin
    from datetime import datetime, timezone
    db = get_db()
    await require_admin(request)
    
    import random
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    stocks = await db.investment_stocks.find({"is_active": True}).to_list(100)
    if not stocks:
        stocks = await db.admin_stocks.find({"is_active": True}).to_list(100)
    
    for stock in stocks:
        volatility = stock.get("volatility", 0.1)
        trend = stock.get("trend", 0)
        change_pct = random.gauss(trend, volatility)
        current_price = stock.get("current_price", 10)
        new_price = current_price * (1 + change_pct)
        new_price = max(stock.get("min_price", 1), min(new_price, stock.get("max_price", 1000)))
        new_price = round(new_price, 2)
        
        # Create price history entry
        price_entry = {
            "date": today,
            "price": new_price,
            "close_price": new_price,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        
        # Update investment_stocks
        await db.investment_stocks.update_one(
            {"stock_id": stock["stock_id"]},
            {
                "$set": {
                    "current_price": new_price,
                    "last_price_update": datetime.now(timezone.utc).isoformat()
                },
                "$push": {
                    "price_history": {
                        "$each": [price_entry],
                        "$slice": -30
                    }
                }
            }
        )
        
        # Also update admin_stocks
        await db.admin_stocks.update_one(
            {"stock_id": stock["stock_id"]},
            {
                "$set": {
                    "current_price": new_price,
                    "last_price_update": datetime.now(timezone.utc).isoformat()
                },
                "$push": {
                    "price_history": {
                        "$each": [price_entry],
                        "$slice": -30
                    }
                }
            }
        )
    
    return {"message": f"Simulated fluctuation for {len(stocks)} stocks"}

@router.post("/investments/simulate-day")
async def admin_simulate_day(request: Request):
    """Simulate a full trading day"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    import random
    from datetime import date
    
    stocks = await db.investment_stocks.find({"is_active": True}).to_list(100)
    today = date.today().isoformat()
    
    for stock in stocks:
        # Record today's price in history
        await db.stock_price_history.update_one(
            {"stock_id": stock["stock_id"], "date": today},
            {"$set": {
                "stock_id": stock["stock_id"],
                "date": today,
                "open": stock["current_price"],
                "close": stock["current_price"],
                "high": stock["current_price"],
                "low": stock["current_price"]
            }},
            upsert=True
        )
    
    return {"message": f"Simulated day for {len(stocks)} stocks"}

@router.get("/investments/scheduler-logs")
async def admin_get_scheduler_logs(request: Request):
    """Get scheduler logs"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    logs = await db.scheduler_logs.find(
        {},
        {"_id": 0}
    ).sort("timestamp", -1).limit(50).to_list(50)
    return logs

@router.get("/investments/scheduler-status")
async def admin_get_scheduler_status(request: Request):
    """Get scheduler status"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    last_run = await db.scheduler_logs.find_one(
        {},
        sort=[("timestamp", -1)]
    )
    
    return {
        "status": "active",
        "last_run": last_run.get("timestamp") if last_run else None,
        "last_job": last_run.get("job_name") if last_run else None
    }

# ============== SITE SETTINGS (Walkthrough Video, etc.) ==============

@router.get("/settings/walkthrough-video")
async def get_walkthrough_video(request: Request):
    """Get all walkthrough videos (public endpoint)"""
    db = get_db()
    # Get all walkthrough videos for different user types
    videos = {}
    for user_type in ['child', 'parent', 'teacher']:
        setting = await db.site_settings.find_one({"key": f"walkthrough_video_{user_type}"}, {"_id": 0})
        if setting:
            videos[user_type] = {
                "url": setting.get("value"),
                "title": setting.get("title", ""),
                "description": setting.get("description", ""),
                "poster": setting.get("poster", None)
            }
        else:
            videos[user_type] = {"url": None, "title": "", "description": "", "poster": None}
    
    # Also return global title/description for the section
    global_setting = await db.site_settings.find_one({"key": "walkthrough_video_global"}, {"_id": 0})
    videos["global"] = {
        "title": global_setting.get("title", "See CoinQuest in Action") if global_setting else "See CoinQuest in Action",
        "description": global_setting.get("description", "Watch how kids learn financial literacy through fun games and activities") if global_setting else "Watch how kids learn financial literacy through fun games and activities"
    }
    
    return videos

@router.put("/settings/walkthrough-video")
async def update_walkthrough_video(request: Request):
    """Update a walkthrough video for a specific user type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    body = await request.json()
    
    user_type = body.get("user_type", "child")  # child, parent, teacher, or global
    
    if user_type == "global":
        # Update global settings (title/description for the section)
        await db.site_settings.update_one(
            {"key": "walkthrough_video_global"},
            {"$set": {
                "key": "walkthrough_video_global",
                "title": body.get("title", "See CoinQuest in Action"),
                "description": body.get("description", "Watch how kids learn financial literacy through fun games and activities"),
                "updated_at": datetime.now(timezone.utc).isoformat()
            }},
            upsert=True
        )
    else:
        # Update video for specific user type
        update_fields = {
            "key": f"walkthrough_video_{user_type}",
            "value": body.get("url"),
            "title": body.get("title", ""),
            "description": body.get("description", ""),
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        if "poster" in body:
            update_fields["poster"] = body.get("poster")
        await db.site_settings.update_one(
            {"key": f"walkthrough_video_{user_type}"},
            {"$set": update_fields},
            upsert=True
        )
    return {"message": f"Walkthrough video for {user_type} updated"}

@router.delete("/settings/walkthrough-video")
async def delete_walkthrough_video(request: Request):
    """Delete a walkthrough video for a specific user type"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    # Get user_type from query params
    from urllib.parse import parse_qs
    query_string = str(request.url.query)
    params = parse_qs(query_string)
    user_type = params.get("user_type", ["child"])[0]
    
    # Get current video URL to delete the file
    setting = await db.site_settings.find_one({"key": f"walkthrough_video_{user_type}"})
    if setting and setting.get("value"):
        video_path = UPLOADS_DIR / "videos" / setting["value"].split("/")[-1]
        if video_path.exists():
            video_path.unlink()
    
    await db.site_settings.delete_one({"key": f"walkthrough_video_{user_type}"})
    return {"message": f"Walkthrough video for {user_type} deleted"}
