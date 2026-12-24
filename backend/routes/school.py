"""School-related routes - Admin management and School dashboard"""
from fastapi import APIRouter, HTTPException, Request, Response
from datetime import datetime, timezone, timedelta
import uuid
import hashlib
from services.curricula import normalize_curricula, DEFAULT_CURRICULUM, CURRICULA

# Database injection
_db = None

def init_db(database):
    """Initialize database reference"""
    global _db
    _db = database

def get_db():
    """Get database instance"""
    if _db is None:
        raise RuntimeError("Database not initialized")
    return _db

CSV_DURATION_MAP = {
    "1_day": {"days": 1, "label": "1 Day"},
    "1_week": {"days": 7, "label": "1 Week"},
    "1_month": {"days": 30, "label": "1 Month"},
}

async def _grant_subscription(db, email, name, duration):
    """Create an admin-granted subscription for a user"""
    if duration not in CSV_DURATION_MAP:
        return False
    dur = CSV_DURATION_MAP[duration]
    now = datetime.now(timezone.utc)
    end_date = now + timedelta(days=dur["days"])
    
    # Check if already has active admin sub
    existing = await db.subscriptions.find_one({
        "parent_emails": email,
        "granted_by_admin": True,
        "is_active": True
    })
    if existing:
        await db.subscriptions.update_one(
            {"subscription_id": existing["subscription_id"]},
            {"$set": {"start_date": now.isoformat(), "end_date": end_date.isoformat(), "duration": duration, "duration_label": dur["label"], "is_active": True, "payment_status": "completed"}}
        )
    else:
        await db.subscriptions.insert_one({
            "subscription_id": f"sub_{uuid.uuid4().hex[:12]}",
            "plan_type": "admin_granted",
            "duration": duration,
            "duration_label": dur["label"],
            "num_parents": 1,
            "num_children": 5,
            "amount": 0,
            "razorpay_order_id": None,
            "razorpay_payment_id": None,
            "payment_status": "completed",
            "subscriber_name": name,
            "subscriber_email": email,
            "subscriber_phone": "",
            "parent_emails": [email],
            "child_user_ids": [],
            "start_date": now.isoformat(),
            "end_date": end_date.isoformat(),
            "is_active": True,
            "granted_by_admin": True,
            "created_at": now.isoformat(),
        })
    return True

router = APIRouter(tags=["school"])

# ============== ADMIN SCHOOL MANAGEMENT ==============

@router.post("/admin/schools")
async def admin_create_school(request: Request):
    """Create a new school (admin only)"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    data = await request.json()
    name = data.get("name")
    username = data.get("username")
    password = data.get("password")
    address = data.get("address")
    contact_email = data.get("contact_email")
    
    if not name or not username or not password:
        raise HTTPException(status_code=400, detail="Name, username, and password are required")
    
    existing = await db.schools.find_one({"username": username})
    if existing:
        raise HTTPException(status_code=400, detail="Username already taken")
    
    school_id = f"school_{uuid.uuid4().hex[:12]}"
    password_hash = hashlib.sha256(password.encode()).hexdigest()
    
    school_doc = {
        "school_id": school_id,
        "name": name,
        "username": username,
        "password_hash": password_hash,
        "address": address,
        "contact_email": contact_email,
        "curricula": normalize_curricula(data.get("curricula")),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.schools.insert_one(school_doc)
    
    return {
        "school_id": school_id,
        "message": f"School '{name}' created successfully"
    }

@router.put("/admin/schools/{school_id}/curricula")
async def admin_set_school_curricula(school_id: str, request: Request):
    """Set which curricula are enabled for a school (admin only)."""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    data = await request.json()
    curricula = normalize_curricula(data.get("curricula"))
    result = await db.schools.update_one(
        {"school_id": school_id}, {"$set": {"curricula": curricula}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="School not found")
    return {"message": "Curricula updated", "curricula": curricula}

@router.get("/admin/schools")
async def admin_get_schools(request: Request):
    """Get all schools (admin only)"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    schools = await db.schools.find({}, {"_id": 0, "password_hash": 0}).to_list(100)
    
    for school in schools:
        school.setdefault("curricula", [DEFAULT_CURRICULUM])
        school["teacher_count"] = await db.users.count_documents({
            "school_id": school["school_id"],
            "role": "teacher"
        })
        school["student_count"] = await db.users.count_documents({
            "school_id": school["school_id"],
            "role": "child"
        })
    
    return schools

@router.delete("/admin/schools/{school_id}")
async def admin_delete_school(school_id: str, request: Request):
    """Delete a school (admin only)"""
    from services.auth import require_admin
    db = get_db()
    await require_admin(request)
    
    school = await db.schools.find_one({"school_id": school_id})
    if not school:
        raise HTTPException(status_code=404, detail="School not found")
    
    await db.users.update_many(
        {"school_id": school_id},
        {"$unset": {"school_id": ""}}
    )
    
    await db.schools.delete_one({"school_id": school_id})
    
    return {"message": f"School '{school['name']}' deleted"}

# ============== SCHOOL DASHBOARD ==============

@router.get("/school/dashboard")
async def get_school_dashboard(request: Request):
    """Get school dashboard overview"""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    teachers = await db.users.find(
        {"school_id": school_id, "role": "teacher"},
        {"_id": 0, "password": 0}
    ).to_list(500)
    
    students = await db.users.find(
        {"school_id": school_id, "role": "child"},
        {"_id": 0, "password": 0}
    ).to_list(1000)
    
    teacher_ids = [t["user_id"] for t in teachers]
    classrooms = await db.classrooms.find(
        {"teacher_id": {"$in": teacher_ids}},
        {"_id": 0}
    ).to_list(500)
    
    # Enrich teachers with their classroom info (name, grade, class code)
    for teacher in teachers:
        teacher_classrooms = [c for c in classrooms if c.get("teacher_id") == teacher["user_id"]]
        teacher["classrooms"] = [
            {"classroom_id": c["classroom_id"], "name": c.get("name", "-"),
             "grade": c.get("grade", "-"), "join_code": c.get("join_code")}
            for c in teacher_classrooms
        ]
        if teacher_classrooms:
            teacher["classroom_name"] = teacher_classrooms[0].get("name", "-")
            teacher["classroom_grade"] = teacher_classrooms[0].get("grade", "-")
            teacher["join_code"] = teacher_classrooms[0].get("join_code")
        else:
            teacher["classroom_name"] = "-"
            teacher["classroom_grade"] = "-"
            teacher["join_code"] = None
    
    for student in students:
        student["in_class"] = False
        for classroom in classrooms:
            classroom_students = await db.classroom_students.find(
                {"classroom_id": classroom["classroom_id"]},
                {"_id": 0}
            ).to_list(length=None)
            if student["user_id"] in [s.get("student_id") for s in classroom_students]:
                student["teacher_name"] = next(
                    (t["name"] for t in teachers if t["user_id"] == classroom["teacher_id"]),
                    "Unknown"
                )
                student["classroom_name"] = classroom["name"]
                student["classroom_id"] = classroom["classroom_id"]
                student["join_code"] = classroom.get("join_code")
                student["in_class"] = True
                break
    
    parents = await db.users.find(
        {"school_id": school_id, "role": "parent"},
        {"_id": 0, "password": 0, "password_hash": 0}
    ).to_list(length=None)
    # Enrich parents with their linked children names
    for parent in parents:
        links = await db.parent_child_links.find(
            {"parent_id": parent["user_id"]}, {"_id": 0, "child_id": 1}
        ).to_list(length=None)
        child_ids = [l["child_id"] for l in links]
        parent["children"] = [s.get("name") for s in students if s["user_id"] in child_ids]
    
    # Classrooms available for assigning classless students
    available_classrooms = [
        {"classroom_id": c["classroom_id"], "name": c.get("name", "-"),
         "grade": c.get("grade"), "join_code": c.get("join_code"),
         "teacher_name": next((t["name"] for t in teachers if t["user_id"] == c.get("teacher_id")), "Unknown")}
        for c in classrooms
    ]
    
    return {
        "school": {
            "school_id": school["school_id"],
            "name": school["name"]
        },
        "stats": {
            "total_teachers": len(teachers),
            "total_students": len(students),
            "total_classrooms": len(classrooms)
        },
        "teachers": teachers,
        "students": students,
        "parents": parents,
        "classrooms": available_classrooms
    }

@router.get("/school/students/comparison")
async def get_school_students_comparison(request: Request):
    """Get comparison data for all students in the school"""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    students = await db.users.find(
        {"school_id": school_id, "role": "child"},
        {"_id": 0}
    ).to_list(1000)
    
    if not students:
        return {"students": [], "count": 0}
    
    teachers = await db.users.find(
        {"school_id": school_id, "role": "teacher"},
        {"_id": 0, "user_id": 1, "name": 1}
    ).to_list(500)
    teacher_map = {t["user_id"]: t["name"] for t in teachers}
    
    classrooms = await db.classrooms.find(
        {"teacher_id": {"$in": list(teacher_map.keys())}},
        {"_id": 0}
    ).to_list(500)
    
    student_teacher_map = {}
    for classroom in classrooms:
        links = await db.classroom_students.find(
            {"classroom_id": classroom["classroom_id"]},
            {"_id": 0}
        ).to_list(100)
        for link in links:
            student_teacher_map[link["student_id"]] = {
                "teacher_name": teacher_map.get(classroom["teacher_id"], "Unknown"),
                "classroom_name": classroom["name"]
            }
    
    comparison_data = []
    
    for student in students:
        student_id = student["user_id"]
        
        wallets = await db.wallet_accounts.find(
            {"user_id": student_id},
            {"_id": 0}
        ).to_list(10)
        # Schools don't see the child's My Wallet (real-world parent earnings) — only CoinQuest.
        total_balance = sum(w.get("balance", 0) for w in wallets if w.get("account_type") != "my_wallet")
        
        lessons = await db.user_content_progress.count_documents({
            "user_id": student_id,
            "completed": True
        })
        
        quests = await db.quest_completions.count_documents({
            "user_id": student_id,
            "is_completed": True
        })
        
        teacher_info = student_teacher_map.get(
            student_id,
            {"teacher_name": "Unassigned", "classroom_name": "-"}
        )
        
        comparison_data.append({
            "student_id": student_id,
            "name": student.get("name", "Unknown"),
            "email": student.get("email"),
            "grade": student.get("grade"),
            "streak": student.get("streak_count", 0),
            "total_balance": round(total_balance, 2),
            "lessons_completed": lessons,
            "quests_completed": quests,
            "teacher_name": teacher_info["teacher_name"],
            "classroom_name": teacher_info["classroom_name"]
        })
    
    comparison_data.sort(key=lambda x: x["lessons_completed"], reverse=True)
    
    return {
        "students": comparison_data,
        "count": len(comparison_data)
    }

# ============== SCHOOL INDIVIDUAL USER CREATION ==============

@router.post("/school/users/teacher")
async def school_create_teacher(request: Request):
    """Create or add a teacher to the school"""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    body = await request.json()
    name = body.get("name", "").strip()
    email = body.get("email", "").strip().lower()
    grade = body.get("grade")
    class_name = body.get("class_name", "").strip()
    
    if not name or not email:
        raise HTTPException(status_code=400, detail="Name and email are required")
    
    existing = await db.users.find_one({"email": email})
    if existing:
        # If user exists but has no school, add them to this school
        if not existing.get("school_id"):
            await db.users.update_one(
                {"email": email},
                {"$set": {"school_id": school_id, "role": "teacher"}}
            )
            updated_user = await db.users.find_one({"email": email}, {"_id": 0})
            
            # Create classroom if class_name provided
            if class_name:
                await _create_classroom_for_teacher(db, updated_user["user_id"], class_name, grade)
            
            mapping = await _map_teacher_students_to_school(db, updated_user["user_id"], school_id)
            return {
                "message": "Existing user added to school as teacher",
                "user_id": updated_user["user_id"],
                "user": updated_user,
                "students_mapped": mapping["mapped"],
                "students_skipped": mapping["skipped"],
            }
        elif existing.get("school_id") == school_id:
            return {"message": "User already belongs to this school", "user_id": existing["user_id"]}
        else:
            raise HTTPException(status_code=400, detail="User already belongs to another school")
    
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    
    user_doc = {
        "user_id": user_id,
        "email": email,
        "name": name,
        "role": "teacher",
        "school_id": school_id,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.users.insert_one(user_doc)
    
    # Create classroom if class_name provided
    if class_name:
        await _create_classroom_for_teacher(db, user_id, class_name, grade)
    
    mapping = await _map_teacher_students_to_school(db, user_id, school_id)
    # Fetch the clean user without _id
    created_user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return {
        "message": "Teacher created successfully",
        "user_id": user_id,
        "user": created_user,
        "students_mapped": mapping["mapped"],
        "students_skipped": mapping["skipped"],
    }


async def _create_classroom_for_teacher(db, teacher_id: str, class_name: str, grade: int = None):
    """Helper to create a classroom for a teacher"""
    import random
    import string
    
    join_code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))
    classroom_doc = {
        "classroom_id": f"class_{uuid.uuid4().hex[:12]}",
        "teacher_id": teacher_id,
        "name": class_name,
        "grade_level": grade,
        "grade": grade,
        "join_code": join_code,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.classrooms.insert_one(classroom_doc)
    return classroom_doc["classroom_id"], join_code


async def _map_teacher_students_to_school(db, teacher_id: str, school_id: str):
    """When a teacher is added to a school, map every child enrolled in that
    teacher's classroom(s) to the same school so they appear in the School
    Dashboard. Children already belonging to a DIFFERENT school are skipped
    and reported back to the caller."""
    classrooms = await db.classrooms.find(
        {"teacher_id": teacher_id}, {"_id": 0, "classroom_id": 1}
    ).to_list(length=None)
    classroom_ids = [c["classroom_id"] for c in classrooms]
    if not classroom_ids:
        return {"mapped": 0, "skipped": []}

    links = await db.classroom_students.find(
        {"classroom_id": {"$in": classroom_ids}, "status": {"$ne": "removed"}},
        {"_id": 0, "student_id": 1}
    ).to_list(length=None)
    student_ids = list({l["student_id"] for l in links})

    mapped = 0
    skipped = []
    for sid in student_ids:
        child = await db.users.find_one({"user_id": sid, "role": "child"})
        if not child:
            continue
        existing_school = child.get("school_id")
        if existing_school == school_id:
            continue
        if existing_school:
            other = await db.schools.find_one({"school_id": existing_school}, {"_id": 0, "name": 1})
            skipped.append({
                "student_id": sid,
                "name": child.get("name") or child.get("username") or child.get("email"),
                "other_school": (other or {}).get("name", "another school"),
            })
            continue
        await db.users.update_one({"user_id": sid}, {"$set": {"school_id": school_id}})
        mapped += 1
    return {"mapped": mapped, "skipped": skipped}


@router.post("/school/users/parent")
async def school_create_parent(request: Request):
    """Create or add a parent to the school"""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    body = await request.json()
    name = body.get("name", "").strip()
    email = body.get("email", "").strip().lower()
    child_email = body.get("child_email", "").strip().lower()
    
    if not name or not email:
        raise HTTPException(status_code=400, detail="Name and email are required")
    
    existing = await db.users.find_one({"email": email})
    if existing:
        # If user exists but has no school, add them to this school
        if not existing.get("school_id"):
            await db.users.update_one(
                {"email": email},
                {"$set": {"school_id": school_id, "role": "parent"}}
            )
            updated_user = await db.users.find_one({"email": email}, {"_id": 0})
            
            # Link to child if provided
            if child_email:
                await _link_parent_to_child(db, updated_user["user_id"], child_email)
            
            return {"message": "Existing user added to school as parent", "user_id": updated_user["user_id"], "user": updated_user}
        elif existing.get("school_id") == school_id:
            # Already in school, just link to child if provided
            if child_email:
                await _link_parent_to_child(db, existing["user_id"], child_email)
            return {"message": "User already belongs to this school", "user_id": existing["user_id"]}
        else:
            raise HTTPException(status_code=400, detail="User already belongs to another school")
    
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    
    user_doc = {
        "user_id": user_id,
        "email": email,
        "name": name,
        "role": "parent",
        "school_id": school_id,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.users.insert_one(user_doc)
    
    # Link to child if provided
    if child_email:
        await _link_parent_to_child(db, user_id, child_email)
    
    # Fetch the clean user without _id
    created_user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return {"message": "Parent created successfully", "user_id": user_id, "user": created_user}


async def _link_parent_to_child(db, parent_id: str, child_email: str):
    """Helper to link a parent to a child by email"""
    child = await db.users.find_one({"email": child_email, "role": "child"})
    if child:
        existing_link = await db.parent_child_links.find_one({
            "parent_id": parent_id,
            "child_id": child["user_id"]
        })
        if not existing_link:
            await db.parent_child_links.insert_one({
                "link_id": f"link_{uuid.uuid4().hex[:12]}",
                "parent_id": parent_id,
                "child_id": child["user_id"],
                "status": "active",
                "created_at": datetime.now(timezone.utc).isoformat()
            })

@router.post("/school/users/child")
async def school_create_child(request: Request):
    """Create or add a child/student to the school"""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    body = await request.json()
    name = body.get("name", "").strip()
    email = body.get("email", "").strip().lower()
    grade = body.get("grade", 3)
    parent_email = body.get("parent_email", "").strip().lower()
    classroom_code = body.get("classroom_code", "").strip().upper()
    teacher_email = body.get("teacher_email", "").strip().lower()
    
    if not name or not email:
        raise HTTPException(status_code=400, detail="Name and email are required")
    
    existing = await db.users.find_one({"email": email})
    if existing:
        # If user exists but has no school, add them to this school
        if not existing.get("school_id"):
            await db.users.update_one(
                {"email": email},
                {"$set": {"school_id": school_id, "role": "child", "grade": grade}}
            )
            updated_user = await db.users.find_one({"email": email}, {"_id": 0})
            
            # Link to parent and classroom
            await _link_child_to_relationships(db, updated_user["user_id"], parent_email, classroom_code, teacher_email)
            
            return {"message": "Existing user added to school as child", "user_id": updated_user["user_id"], "user": updated_user}
        elif existing.get("school_id") == school_id:
            return {"message": "User already belongs to this school", "user_id": existing["user_id"]}
        else:
            raise HTTPException(status_code=400, detail="User already belongs to another school")
    
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    
    user_doc = {
        "user_id": user_id,
        "email": email,
        "name": name,
        "role": "child",
        "grade": grade,
        "school_id": school_id,
        "streak_count": 0,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.users.insert_one(user_doc)
    
    # Create wallet accounts
    for account_type in ["spending", "savings", "gifting", "investing"]:
        await db.wallet_accounts.insert_one({
            "account_id": f"acc_{uuid.uuid4().hex[:12]}",
            "user_id": user_id,
            "account_type": account_type,
            "balance": 100 if account_type == "spending" else 0,
            "created_at": datetime.now(timezone.utc).isoformat()
        })
    
    # Link to parent and classroom
    await _link_child_to_relationships(db, user_id, parent_email, classroom_code, teacher_email)
    
    # Fetch the clean user without _id
    created_user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return {"message": "Child created successfully", "user_id": user_id, "user": created_user}


async def _link_child_to_relationships(db, child_id: str, parent_email: str, classroom_code: str, teacher_email: str):
    """Helper to link a child to parent and classroom"""
    # Link to parent if provided
    if parent_email:
        parent = await db.users.find_one({"email": parent_email, "role": "parent"})
        if parent:
            existing_link = await db.parent_child_links.find_one({
                "parent_id": parent["user_id"],
                "child_id": child_id
            })
            if not existing_link:
                await db.parent_child_links.insert_one({
                    "link_id": f"link_{uuid.uuid4().hex[:12]}",
                    "parent_id": parent["user_id"],
                    "child_id": child_id,
                    "status": "active",
                    "created_at": datetime.now(timezone.utc).isoformat()
                })
    
    # Join classroom by code
    if classroom_code:
        classroom = await db.classrooms.find_one({"join_code": classroom_code})
        if classroom:
            existing_enrollment = await db.classroom_students.find_one({
                "classroom_id": classroom["classroom_id"],
                "student_id": child_id
            })
            if not existing_enrollment:
                await db.classroom_students.insert_one({
                    "enrollment_id": f"enroll_{uuid.uuid4().hex[:12]}",
                    "classroom_id": classroom["classroom_id"],
                    "student_id": child_id,
                    "status": "active",
                    "enrolled_at": datetime.now(timezone.utc).isoformat()
                })
    # Or join classroom by teacher email
    elif teacher_email:
        teacher = await db.users.find_one({"email": teacher_email, "role": "teacher"})
        if teacher:
            # Find teacher's first classroom
            classroom = await db.classrooms.find_one({"teacher_id": teacher["user_id"]})
            if classroom:
                existing_enrollment = await db.classroom_students.find_one({
                    "classroom_id": classroom["classroom_id"],
                    "student_id": child_id
                })
                if not existing_enrollment:
                    await db.classroom_students.insert_one({
                        "enrollment_id": f"enroll_{uuid.uuid4().hex[:12]}",
                        "classroom_id": classroom["classroom_id"],
                        "student_id": child_id,
                        "status": "active",
                        "enrolled_at": datetime.now(timezone.utc).isoformat()
                    })

@router.post("/school/users/link-existing")
async def school_link_existing_user(request: Request):
    """Map an already-existing account (by email OR username) to the school."""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]

    body = await request.json()
    identifier = (body.get("identifier") or "").strip()
    user_type = (body.get("user_type") or "").strip().lower()  # teacher | child | parent

    if not identifier:
        raise HTTPException(status_code=400, detail="Email or username is required")
    if user_type not in ("teacher", "child", "parent"):
        raise HTTPException(status_code=400, detail="Invalid user type")

    # Look up by email (case-insensitive) or exact username
    user = await db.users.find_one({
        "$or": [
            {"email": identifier.lower()},
            {"username": identifier}
        ]
    })
    if not user:
        raise HTTPException(status_code=404, detail="No account found with that email or username")

    # Role compatibility check
    current_role = user.get("role")
    if current_role and current_role != user_type:
        raise HTTPException(
            status_code=400,
            detail=f"This account is registered as a {current_role}, not a {user_type}"
        )

    # School membership check
    if user.get("school_id") == school_id:
        raise HTTPException(status_code=400, detail="This account already belongs to your school")
    if user.get("school_id") and user["school_id"] != school_id:
        raise HTTPException(status_code=400, detail="This account already belongs to another school")

    update_fields = {"school_id": school_id, "role": user_type}
    if user_type == "child":
        grade = body.get("grade")
        if grade is not None:
            update_fields["grade"] = int(grade)

    await db.users.update_one({"user_id": user["user_id"]}, {"$set": update_fields})

    # For a child, honor optional relationship links
    if user_type == "child":
        parent_email = (body.get("parent_email") or "").strip().lower()
        classroom_code = (body.get("classroom_code") or "").strip().upper()
        teacher_email = (body.get("teacher_email") or "").strip().lower()
        await _link_child_to_relationships(db, user["user_id"], parent_email, classroom_code, teacher_email)

    # For a teacher, map their existing classroom students to this school
    mapping = {"mapped": 0, "skipped": []}
    if user_type == "teacher":
        mapping = await _map_teacher_students_to_school(db, user["user_id"], school_id)

    updated_user = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    label = "student" if user_type == "child" else user_type
    return {
        "message": f"Existing {label} added to your school",
        "user_id": user["user_id"],
        "user": updated_user,
        "students_mapped": mapping["mapped"],
        "students_skipped": mapping["skipped"],
    }



@router.get("/school/users")
async def school_get_users(request: Request):
    """Get all users associated with the school"""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    users = await db.users.find(
        {"school_id": school_id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(1000)
    
    return {
        "users": users,
        "count": len(users),
        "by_role": {
            "teachers": sum(1 for u in users if u.get("role") == "teacher"),
            "parents": sum(1 for u in users if u.get("role") == "parent"),
            "children": sum(1 for u in users if u.get("role") == "child")
        }
    }

@router.get("/school/credentials")
async def school_get_credentials(request: Request, response: Response):
    """One entry per student with class, login and linked parent logins, for the school to share.

    Passwords are only stored hashed, so one is returned only while it still
    matches the standard default (or the earlier name-based one).
    """
    from services.auth import require_school
    from services.user_provisioning import SCHOOL_DEFAULT_PASSWORD, name_based_password
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    response.headers["Cache-Control"] = "no-store"

    fields = {"_id": 0, "user_id": 1, "name": 1, "email": 1, "username": 1,
              "grade": 1, "role": 1, "password_hash": 1}
    users = await db.users.find({"school_id": school_id}, fields).to_list(length=None)
    students = [u for u in users if u.get("role") == "child"]
    parents = {u["user_id"]: u for u in users if u.get("role") == "parent"}
    teachers = {u["user_id"]: u for u in users if u.get("role") == "teacher"}
    student_ids = [s["user_id"] for s in students]

    classrooms = {c["classroom_id"]: c for c in await db.classrooms.find(
        {"teacher_id": {"$in": list(teachers)}},
        {"_id": 0, "classroom_id": 1, "name": 1, "teacher_id": 1},
    ).to_list(length=None)}
    enrollments = await db.classroom_students.find(
        {"classroom_id": {"$in": list(classrooms)}, "student_id": {"$in": student_ids}},
        {"_id": 0, "classroom_id": 1, "student_id": 1},
    ).to_list(length=None)
    links = await db.parent_child_links.find(
        {"parent_id": {"$in": list(parents)}, "child_id": {"$in": student_ids}},
        {"_id": 0, "parent_id": 1, "child_id": 1},
    ).to_list(length=None)

    classes_by_student, parents_by_student = {}, {}
    for e in enrollments:
        classes_by_student.setdefault(e["student_id"], {})[e["classroom_id"]] = classrooms[e["classroom_id"]]
    for link in links:
        parents_by_student.setdefault(link["child_id"], {})[link["parent_id"]] = parents[link["parent_id"]]

    def account(u):
        stored = u.get("password_hash")
        password = next((
            p for p in (SCHOOL_DEFAULT_PASSWORD, name_based_password(u.get("name") or ""))
            if hashlib.sha256(p.encode()).hexdigest() == stored
        ), None)
        return {
            "user_id": u["user_id"],
            "name": u.get("name") or "",
            "login": u.get("username") or u.get("email") or "",
            "email": u.get("email") or "",
            "password": password,
            "password_status": "default" if password else ("custom" if stored else "not_set"),
        }

    rows = []
    for s in students:
        classes = list(classes_by_student.get(s["user_id"], {}).values())
        rows.append({
            **account(s),
            "grade": s.get("grade"),
            "class_name": "; ".join(c.get("name") or "" for c in classes),
            "teacher_name": "; ".join(dict.fromkeys(teachers[c["teacher_id"]].get("name") or "" for c in classes)),
            "parents": [account(p) for p in parents_by_student.get(s["user_id"], {}).values()],
        })
    rows.sort(key=lambda r: (not r["class_name"], r["class_name"].lower(), r["name"].lower()))
    return {"school_name": school["name"], "students": rows}


# ============== SCHOOL BULK UPLOAD ==============

@router.post("/school/upload/teachers")
async def school_upload_teachers(request: Request):
    """Bulk upload teachers via CSV data with classroom creation
    CSV columns: name, email, grade, class_name
    """
    from services.auth import require_school
    import random
    import string
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    body = await request.json()
    csv_data = body.get("data", [])
    
    created = 0
    classrooms_created = 0
    errors = []
    students_mapped = 0
    students_skipped = []
    
    for row in csv_data:
        name = row.get("name", "").strip()
        email = row.get("email", "").strip().lower()
        grade = row.get("grade")
        class_name = row.get("class_name", "").strip()
        
        if isinstance(grade, str):
            try:
                grade = int(grade)
            except ValueError:
                grade = None
        
        if not name or not email:
            errors.append(f"Missing name or email: {row}")
            continue
        
        existing = await db.users.find_one({"email": email})
        user_id = None
        
        if existing:
            if not existing.get("school_id"):
                await db.users.update_one(
                    {"email": email},
                    {"$set": {"school_id": school_id, "role": "teacher"}}
                )
                user_id = existing["user_id"]
                created += 1
            elif existing.get("school_id") == school_id:
                user_id = existing["user_id"]  # Already in school, just create classroom
            else:
                errors.append(f"User {email} already belongs to another school")
                continue
        else:
            user_id = f"user_{uuid.uuid4().hex[:12]}"
            user_doc = {
                "user_id": user_id,
                "email": email,
                "name": name,
                "role": "teacher",
                "school_id": school_id,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "created_by_school": True
            }
            await db.users.insert_one(user_doc)
            created += 1
        
        # Create classroom if class_name provided
        if class_name and user_id:
            # Check if classroom already exists
            existing_classroom = await db.classrooms.find_one({
                "teacher_id": user_id,
                "name": class_name
            })
            if not existing_classroom:
                join_code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))
                classroom_doc = {
                    "classroom_id": f"class_{uuid.uuid4().hex[:12]}",
                    "teacher_id": user_id,
                    "name": class_name,
                    "grade_level": grade,
                    "grade": grade,
                    "join_code": join_code,
                    "created_at": datetime.now(timezone.utc).isoformat()
                }
                await db.classrooms.insert_one(classroom_doc)
                classrooms_created += 1
        
        # Map any children already enrolled in this teacher's classroom(s)
        if user_id:
            mapping = await _map_teacher_students_to_school(db, user_id, school_id)
            students_mapped += mapping["mapped"]
            students_skipped.extend(mapping["skipped"])
    
    return {
        "created": created,
        "classrooms_created": classrooms_created,
        "errors": errors,
        "students_mapped": students_mapped,
        "students_skipped": students_skipped,
    }

@router.post("/school/upload/students")
async def school_upload_students(request: Request):
    """Bulk upload students via CSV data with teacher/classroom linking
    CSV columns: name, email (optional), username (optional), password (optional),
    grade, teacher_email, subscription (active/inactive), subscription_duration
    
    If both email and username are blank, a username + password are
    auto-generated so children without email IDs can still be onboarded.
    """
    from services.auth import require_school
    from services.user_provisioning import SCHOOL_DEFAULT_PASSWORD, resolve_username
    import hashlib
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    body = await request.json()
    csv_data = body.get("data", [])
    
    created = 0
    linked_to_classroom = 0
    subscribed = 0
    credentials = []  # auto-generated creds we surface back so the school can share with families
    errors = []
    
    for row in csv_data:
        name = row.get("name", "").strip()
        email = row.get("email", "").strip().lower()
        username_in = row.get("username", "").strip()
        password_in = row.get("password", "").strip()
        grade = row.get("grade", 0)
        teacher_email = row.get("teacher_email", "").strip().lower()
        subscription = row.get("subscription", "").strip().lower()
        subscription_duration = row.get("subscription_duration", "1_month").strip().lower()
        
        if isinstance(grade, str):
            try:
                grade = int(grade)
            except ValueError:
                grade = 0
        
        if not name:
            errors.append(f"Missing name: {row}")
            continue
        pw_was_blank = not password_in
        if not email and not username_in:
            # Auto-generate username + password so email-less children can be onboarded.
            try:
                username_in = await resolve_username(db, None, name, None, prefer_name=True)
            except ValueError as ve:
                errors.append(f"{name}: {ve}")
                continue
            if not password_in:
                password_in = SCHOOL_DEFAULT_PASSWORD
        
        user_id = None
        existing = None
        if email:
            existing = await db.users.find_one({"email": email})
        elif username_in:
            existing = await db.users.find_one({"username": username_in})
        
        if existing:
            if existing.get("school_id") and existing.get("school_id") != school_id:
                ident = email or username_in
                errors.append(f"User {ident} already belongs to another school")
                continue
            reset_pw = password_in or SCHOOL_DEFAULT_PASSWORD
            if len(reset_pw) < 6:
                errors.append(f"{name}: password must be at least 6 characters")
                continue
            update = {
                "password_hash": hashlib.sha256(reset_pw.encode()).hexdigest(),
                "must_change_password": True,
            }
            if not existing.get("school_id"):
                update.update({"school_id": school_id, "role": "child", "grade": grade})
                created += 1
            await db.users.update_one({"user_id": existing["user_id"]}, {"$set": update})
            user_id = existing["user_id"]
            credentials.append({
                "name": existing.get("name") or name,
                "username": existing.get("username"),
                "password": reset_pw,
                "email": existing.get("email"),
            })
        else:
            try:
                final_username = await resolve_username(db, username_in, name, email, prefer_name=True)
            except ValueError as ve:
                errors.append(f"{name}: {ve}")
                continue
            final_password = password_in or SCHOOL_DEFAULT_PASSWORD
            if len(final_password) < 6:
                errors.append(f"{name}: password must be at least 6 characters")
                continue
            user_id = f"user_{uuid.uuid4().hex[:12]}"
            user_doc = {
                "user_id": user_id,
                "email": email or None,
                "username": final_username,
                "password_hash": hashlib.sha256(final_password.encode()).hexdigest(),
                "name": name,
                "role": "child",
                "grade": grade,
                "school_id": school_id,
                "streak_count": 0,
                "balance": 100.0,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "created_by_school": True,
                "must_change_password": True,
            }
            await db.users.insert_one(user_doc)
            
            # Create wallet accounts
            for account_type in ["spending", "savings", "investing", "gifting"]:
                wallet_doc = {
                    "account_id": f"acc_{uuid.uuid4().hex[:12]}",
                    "user_id": user_id,
                    "account_type": account_type,
                    "balance": 100.0 if account_type == "spending" else 0.0,
                    "created_at": datetime.now(timezone.utc).isoformat()
                }
                await db.wallet_accounts.insert_one(wallet_doc)
            
            # Surface auto-generated credentials so the school can hand them out.
            if pw_was_blank:
                credentials.append({
                    "name": name,
                    "username": final_username,
                    "password": final_password,
                    "email": email or None,
                })
            created += 1
        
        # Handle subscription (still requires an email today)
        if subscription == "active" and user_id and email:
            granted = await _grant_subscription(db, email, name, subscription_duration)
            if granted:
                subscribed += 1
        
        # Link to teacher's classroom if teacher_email provided
        if teacher_email and user_id:
            teacher = await db.users.find_one({"email": teacher_email, "role": "teacher"})
            if teacher:
                classroom = await db.classrooms.find_one({"teacher_id": teacher["user_id"]})
                if classroom:
                    existing_enrollment = await db.classroom_students.find_one({
                        "classroom_id": classroom["classroom_id"],
                        "student_id": user_id
                    })
                    if not existing_enrollment:
                        await db.classroom_students.insert_one({
                            "enrollment_id": f"enroll_{uuid.uuid4().hex[:12]}",
                            "classroom_id": classroom["classroom_id"],
                            "student_id": user_id,
                            "status": "active",
                            "enrolled_at": datetime.now(timezone.utc).isoformat()
                        })
                        linked_to_classroom += 1
    
    return {
        "created": created,
        "linked_to_classroom": linked_to_classroom,
        "subscribed": subscribed,
        "auto_generated_credentials": credentials,
        "errors": errors,
    }

@router.post("/school/upload/parents")
async def school_upload_parents(request: Request):
    """Bulk upload parents via CSV data with child linking
    CSV columns: name, email, child_email, subscription (active/inactive), subscription_duration (1_day/1_week/1_month)
    """
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    
    body = await request.json()
    csv_data = body.get("data", [])
    
    created = 0
    linked_to_child = 0
    subscribed = 0
    errors = []
    
    for row in csv_data:
        name = row.get("name", "").strip()
        email = row.get("email", "").strip().lower()
        child_email = row.get("child_email", "").strip().lower()
        subscription = row.get("subscription", "").strip().lower()
        subscription_duration = row.get("subscription_duration", "1_month").strip().lower()
        
        if not name or not email:
            errors.append(f"Missing name or email: {row}")
            continue
        
        existing = await db.users.find_one({"email": email})
        user_id = None
        
        if existing:
            if not existing.get("school_id"):
                await db.users.update_one(
                    {"email": email},
                    {"$set": {"school_id": school_id, "role": "parent"}}
                )
                user_id = existing["user_id"]
                created += 1
            elif existing.get("school_id") == school_id:
                user_id = existing["user_id"]  # Already in school
            else:
                errors.append(f"User {email} already belongs to another school")
                continue
        else:
            user_id = f"user_{uuid.uuid4().hex[:12]}"
            user_doc = {
                "user_id": user_id,
                "email": email,
                "name": name,
                "role": "parent",
                "school_id": school_id,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "created_by_school": True
            }
            await db.users.insert_one(user_doc)
            created += 1
        
        # Handle subscription
        if subscription == "active" and user_id:
            granted = await _grant_subscription(db, email, name, subscription_duration)
            if granted:
                subscribed += 1
        
        # Link to child if child_email provided
        if child_email and user_id:
            child = await db.users.find_one({"email": child_email, "role": "child"})
            if child:
                existing_link = await db.parent_child_links.find_one({
                    "parent_id": user_id,
                    "child_id": child["user_id"]
                })
                if not existing_link:
                    await db.parent_child_links.insert_one({
                        "link_id": f"link_{uuid.uuid4().hex[:12]}",
                        "parent_id": user_id,
                        "child_id": child["user_id"],
                        "status": "active",
                        "created_at": datetime.now(timezone.utc).isoformat()
                    })
                    linked_to_child += 1
    
    return {"created": created, "linked_to_child": linked_to_child, "subscribed": subscribed, "errors": errors}



# Column order used for the downloadable sample template and the unified upload.
UNIFIED_UPLOAD_COLUMNS = [
    "student_name", "student_grade", "student_email", "student_username",
    "student_password", "teacher_name", "teacher_email", "class_name",
    "parent_name", "parent_email", "subscription", "subscription_duration",
]


@router.post("/school/upload/unified")
async def school_upload_unified(request: Request):
    """One CSV that creates AND links teachers, students and parents together.

    One row per student. Each row also carries that student's teacher (+class)
    and parent, so a single upload provisions every account, enrols the student
    in the right classroom, links the parent to the child, and maps everyone to
    the school. Teachers/parents repeated across rows are created once.

    Auto-generated credentials (for accounts that had no password) are returned
    so the school can share them with families and staff.
    """
    from services.auth import require_school
    from services.user_provisioning import SCHOOL_DEFAULT_PASSWORD, resolve_username, auto_generate_password
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]

    body = await request.json()
    rows = body.get("data", [])
    batch_id = f"upload_{uuid.uuid4().hex[:12]}"

    def now_iso():
        return datetime.now(timezone.utc).isoformat()

    def hash_pw(p):
        return hashlib.sha256(p.encode()).hexdigest()

    await db.school_upload_batches.insert_one({
        "batch_id": batch_id, "school_id": school_id,
        "file_name": str(body.get("file_name") or "")[:200],
        "row_count": len(rows), "created_at": now_iso(),
    })

    result = {
        "students_created": 0, "teachers_created": 0, "parents_created": 0,
        "classrooms_created": 0, "enrollments": 0, "parent_links": 0,
        "subscribed": 0, "errors": [], "credentials": [],
    }

    teacher_cache = {}    # email -> user_id
    parent_cache = {}     # email -> user_id
    classroom_cache = {}  # (teacher_id, class_name_lower) -> classroom_id

    async def ensure_staff(name, email, role):
        """Create/reuse a teacher or parent by email; ensure they have a
        password so non-Google login works. Returns user_id."""
        cache = teacher_cache if role == "teacher" else parent_cache
        if email in cache:
            return cache[email]
        existing = await db.users.find_one({"email": email})
        if existing:
            if existing.get("role") and existing["role"] != role:
                raise ValueError(f"{email} already exists as a {existing['role']}, not a {role}")
            if existing.get("school_id") and existing["school_id"] != school_id:
                raise ValueError(f"{role} {email} belongs to another school")
            uid = existing["user_id"]
            set_fields = {"role": role}
            if not existing.get("school_id"):
                set_fields["school_id"] = school_id
            if role == "parent" or not existing.get("password_hash"):
                pw = SCHOOL_DEFAULT_PASSWORD if role == "parent" else auto_generate_password()
                set_fields["password_hash"] = hash_pw(pw)
                set_fields["must_change_password"] = role == "parent"
                result["credentials"].append({"user_id": uid, "name": existing.get("name") or name, "role": role, "login": email, "password": pw})
            await db.users.update_one({"user_id": uid}, {"$set": set_fields})
        else:
            uid = f"user_{uuid.uuid4().hex[:12]}"
            pw = SCHOOL_DEFAULT_PASSWORD if role == "parent" else auto_generate_password()
            await db.users.insert_one({
                "user_id": uid, "email": email, "name": name or email, "role": role,
                "school_id": school_id, "password_hash": hash_pw(pw), "must_change_password": role == "parent",
                "created_at": now_iso(), "created_by_school": True, "upload_batch_id": batch_id,
            })
            result["teachers_created" if role == "teacher" else "parents_created"] += 1
            result["credentials"].append({"user_id": uid, "name": name or email, "role": role, "login": email, "password": pw})
        cache[email] = uid
        return uid

    async def ensure_classroom(teacher_id, class_name, grade):
        import random, string
        key = (teacher_id, class_name.lower())
        if key in classroom_cache:
            return classroom_cache[key]
        query = {"teacher_id": teacher_id, "name": class_name}
        existing = await db.classrooms.find_one(query) or await db.classrooms.find_one(
            query, collation={"locale": "en", "strength": 2})
        if existing:
            cid = existing["classroom_id"]
        else:
            cid = f"class_{uuid.uuid4().hex[:12]}"
            join_code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))
            await db.classrooms.insert_one({
                "classroom_id": cid, "teacher_id": teacher_id, "name": class_name,
                "grade_level": grade, "grade": grade, "join_code": join_code,
                "created_at": now_iso(), "upload_batch_id": batch_id,
            })
            result["classrooms_created"] += 1
        classroom_cache[key] = cid
        return cid

    async def find_child_of_parent(parent_id, name):
        """Match a student without email/username by name among the parent's children."""
        links = await db.parent_child_links.find(
            {"parent_id": parent_id}, {"_id": 0, "child_id": 1}).to_list(length=None)
        children = await db.users.find({
            "user_id": {"$in": [link["child_id"] for link in links]},
            "role": "child", "school_id": school_id,
        }).to_list(length=None)
        wanted = " ".join(name.split()).casefold()
        return next((c for c in children if " ".join((c.get("name") or "").split()).casefold() == wanted), None)

    for idx, row in enumerate(rows):
        rownum = idx + 2  # +1 for header, +1 for 1-based
        try:
            sname = (row.get("student_name") or "").strip()
            sgrade_raw = row.get("student_grade")
            semail = (row.get("student_email") or "").strip().lower()
            susername = (row.get("student_username") or "").strip()
            spassword = (row.get("student_password") or "").strip()
            tname = (row.get("teacher_name") or "").strip()
            temail = (row.get("teacher_email") or "").strip().lower()
            cname = (row.get("class_name") or "").strip()
            pname = (row.get("parent_name") or "").strip()
            pemail = (row.get("parent_email") or "").strip().lower()
            subscription = (row.get("subscription") or "").strip().lower()
            sub_dur = (row.get("subscription_duration") or "1_month").strip().lower()

            required = [
                ("student_name", sname), ("teacher_name", tname), ("teacher_email", temail),
                ("class_name", cname), ("parent_name", pname), ("parent_email", pemail),
            ]
            missing = [f for f, v in required if not v]
            if sgrade_raw in (None, ""):
                missing.append("student_grade")
            if missing:
                result["errors"].append(f"Row {rownum}: missing {', '.join(missing)}")
                continue
            try:
                grade = int(sgrade_raw)
            except (ValueError, TypeError):
                result["errors"].append(f"Row {rownum}: invalid student_grade '{sgrade_raw}'")
                continue

            # 1) Teacher + classroom
            teacher_id = await ensure_staff(tname, temail, "teacher")
            classroom_id = await ensure_classroom(teacher_id, cname, grade)

            # 2) Parent first, so a parent error never leaves an unlinked student behind
            parent_id = await ensure_staff(pname, pemail, "parent")

            # 3) Student (create or reuse)
            existing_student = None
            if semail:
                existing_student = await db.users.find_one({"email": semail})
            elif susername:
                existing_student = await db.users.find_one({"username": susername})
            else:
                existing_student = await find_child_of_parent(parent_id, sname)

            if existing_student:
                if existing_student.get("role") and existing_student["role"] != "child":
                    result["errors"].append(f"Row {rownum}: {semail or susername} already exists as a {existing_student['role']}")
                    continue
                if existing_student.get("school_id") and existing_student["school_id"] != school_id:
                    result["errors"].append(f"Row {rownum}: student {semail or susername} belongs to another school")
                    continue
                student_id = existing_student["user_id"]
                set_fields = {"school_id": school_id, "role": "child", "grade": grade}
                pw = spassword or SCHOOL_DEFAULT_PASSWORD
                set_fields["password_hash"] = hash_pw(pw)
                set_fields["must_change_password"] = True
                result["credentials"].append({
                    "user_id": student_id, "name": existing_student.get("name") or sname, "role": "student",
                    "login": existing_student.get("email") or existing_student.get("username"), "password": pw,
                })
                await db.users.update_one({"user_id": student_id}, {"$set": set_fields})
            else:
                try:
                    final_username = await resolve_username(db, susername or None, sname, semail or None, prefer_name=True)
                except ValueError as ve:
                    result["errors"].append(f"Row {rownum}: {ve}")
                    continue
                final_password = spassword or SCHOOL_DEFAULT_PASSWORD
                if len(final_password) < 6:
                    result["errors"].append(f"Row {rownum}: student_password must be at least 6 characters")
                    continue
                student_id = f"user_{uuid.uuid4().hex[:12]}"
                await db.users.insert_one({
                    "user_id": student_id, "email": semail or None, "username": final_username,
                    "password_hash": hash_pw(final_password), "must_change_password": True, "name": sname, "role": "child",
                    "grade": grade, "school_id": school_id, "streak_count": 0, "balance": 100.0,
                    "created_at": now_iso(), "created_by_school": True, "upload_batch_id": batch_id,
                })
                for account_type in ["spending", "savings", "investing", "gifting"]:
                    await db.wallet_accounts.insert_one({
                        "account_id": f"acc_{uuid.uuid4().hex[:12]}", "user_id": student_id,
                        "account_type": account_type, "balance": 100.0 if account_type == "spending" else 0.0,
                        "created_at": now_iso(),
                    })
                result["students_created"] += 1
                result["credentials"].append({
                    "user_id": student_id, "name": sname, "role": "student",
                    "login": semail or final_username, "password": final_password,
                })

            # 4) Enrol student in the classroom
            existing_enroll = await db.classroom_students.find_one({
                "classroom_id": classroom_id, "student_id": student_id,
            })
            if not existing_enroll:
                await db.classroom_students.insert_one({
                    "enrollment_id": f"enroll_{uuid.uuid4().hex[:12]}",
                    "classroom_id": classroom_id, "student_id": student_id,
                    "status": "active", "enrolled_at": now_iso(),
                })
                result["enrollments"] += 1

            # 5) Link the parent to this student
            existing_link = await db.parent_child_links.find_one({
                "parent_id": parent_id, "child_id": student_id,
            })
            if not existing_link:
                await db.parent_child_links.insert_one({
                    "link_id": f"link_{uuid.uuid4().hex[:12]}",
                    "parent_id": parent_id, "child_id": student_id,
                    "status": "active", "created_at": now_iso(),
                })
                result["parent_links"] += 1

            # 6) Subscription (granted to the parent, who covers their children)
            if subscription == "active":
                granted = await _grant_subscription(db, pemail, pname, sub_dur)
                if granted:
                    result["subscribed"] += 1
        except ValueError as ve:
            result["errors"].append(f"Row {rownum}: {ve}")
        except Exception as e:  # pragma: no cover - defensive
            result["errors"].append(f"Row {rownum}: {e}")

    if not (result["students_created"] or result["teachers_created"] or result["parents_created"]):
        await db.school_upload_batches.delete_one({"batch_id": batch_id})
    return result


async def _delete_school_users(db, users):
    """Delete accounts plus their classes, enrolments, wallets, links and sessions."""
    ids = {role: [u["user_id"] for u in users if u.get("role") == role] for role in ("teacher", "child", "parent")}
    removed = {"classrooms": 0, "enrollments": 0}
    if ids["teacher"]:
        classrooms = await db.classrooms.find(
            {"teacher_id": {"$in": ids["teacher"]}}, {"_id": 0, "classroom_id": 1}).to_list(length=None)
        removed = await _delete_classrooms(db, [c["classroom_id"] for c in classrooms])
    if ids["child"]:
        await db.classroom_students.delete_many({"student_id": {"$in": ids["child"]}})
        await db.wallet_accounts.delete_many({"user_id": {"$in": ids["child"]}})
        await db.parent_child_links.delete_many({"child_id": {"$in": ids["child"]}})
    if ids["parent"]:
        await db.parent_child_links.delete_many({"parent_id": {"$in": ids["parent"]}})
    all_ids = [u["user_id"] for u in users]
    await db.user_sessions.delete_many({"user_id": {"$in": all_ids}})
    await db.users.delete_many({"user_id": {"$in": all_ids}})
    return removed


async def _delete_classrooms(db, classroom_ids):
    if not classroom_ids:
        return {"classrooms": 0, "enrollments": 0}
    in_classes = {"classroom_id": {"$in": classroom_ids}}
    enrollments = await db.classroom_students.delete_many(in_classes)
    await db.classroom_content_completions.delete_many(in_classes)
    classrooms = await db.classrooms.delete_many(in_classes)
    return {"classrooms": classrooms.deleted_count, "enrollments": enrollments.deleted_count}


async def _plan_upload_deletion(db, school_id, batch_id):
    """Work out what deleting an upload removes. Teachers, classes and parents
    still used by students outside the upload are kept."""
    if not await db.school_upload_batches.find_one({"batch_id": batch_id, "school_id": school_id}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Upload not found")
    users = await db.users.find(
        {"upload_batch_id": batch_id, "school_id": school_id, "role": {"$in": ["teacher", "child", "parent"]}},
        {"_id": 0, "user_id": 1, "role": 1, "name": 1, "last_login_at": 1},
    ).to_list(length=None)
    child_ids = [u["user_id"] for u in users if u["role"] == "child"]
    teacher_ids = [u["user_id"] for u in users if u["role"] == "teacher"]
    parent_ids = [u["user_id"] for u in users if u["role"] == "parent"]

    classrooms = await db.classrooms.find(
        {"$or": [{"teacher_id": {"$in": teacher_ids}}, {"upload_batch_id": batch_id}]},
        {"_id": 0, "classroom_id": 1, "teacher_id": 1, "upload_batch_id": 1},
    ).to_list(length=None)
    used_classes = set(await db.classroom_students.distinct("classroom_id", {
        "classroom_id": {"$in": [c["classroom_id"] for c in classrooms]}, "student_id": {"$nin": child_ids}}))
    kept_ids = {c["teacher_id"] for c in classrooms if c["classroom_id"] in used_classes}
    kept_ids |= set(await db.parent_child_links.distinct("parent_id", {
        "parent_id": {"$in": parent_ids}, "child_id": {"$nin": child_ids}}))

    delete_users = [u for u in users if u["user_id"] not in kept_ids]
    deleted_teachers = {u["user_id"] for u in delete_users if u["role"] == "teacher"}
    return {
        "users": delete_users,
        "kept": [u for u in users if u["user_id"] in kept_ids],
        "classroom_ids": [
            c["classroom_id"] for c in classrooms if c["classroom_id"] not in used_classes
            and (c["teacher_id"] in deleted_teachers or c.get("upload_batch_id") == batch_id)
        ],
    }


def _summarize_upload_deletion(plan):
    def count(role):
        return sum(1 for u in plan["users"] if u["role"] == role)
    return {
        "students": count("child"), "teachers": count("teacher"), "parents": count("parent"),
        "classrooms": len(plan["classroom_ids"]),
        "logged_in": sum(1 for u in plan["users"] if u.get("last_login_at")),
        "kept": [{"name": u.get("name"), "role": u["role"]} for u in plan["kept"]],
    }


@router.get("/school/uploads")
async def school_list_uploads(request: Request):
    """Past bulk uploads that still have accounts, newest first."""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]
    batches = await db.school_upload_batches.find(
        {"school_id": school_id}, {"_id": 0, "school_id": 0}).sort("created_at", -1).to_list(length=None)
    counts = {}
    async for g in db.users.aggregate([
        {"$match": {"school_id": school_id, "upload_batch_id": {"$in": [b["batch_id"] for b in batches]}}},
        {"$group": {"_id": {"batch": "$upload_batch_id", "role": "$role"}, "n": {"$sum": 1}}},
    ]):
        counts.setdefault(g["_id"]["batch"], {})[g["_id"].get("role")] = g["n"]
    return {"uploads": [
        {**b, "students": c.get("child", 0), "teachers": c.get("teacher", 0), "parents": c.get("parent", 0)}
        for b in batches if (c := counts.get(b["batch_id"]))
    ]}


@router.get("/school/uploads/{batch_id}/deletion-preview")
async def school_preview_upload_deletion(batch_id: str, request: Request):
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    return _summarize_upload_deletion(await _plan_upload_deletion(db, school["school_id"], batch_id))


@router.delete("/school/uploads/{batch_id}")
async def school_delete_upload(batch_id: str, request: Request):
    """Delete every account and class an upload created, except those still in use."""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    plan = await _plan_upload_deletion(db, school["school_id"], batch_id)
    await _delete_classrooms(db, plan["classroom_ids"])
    await _delete_school_users(db, plan["users"])
    if not plan["kept"]:
        await db.school_upload_batches.delete_one({"batch_id": batch_id, "school_id": school["school_id"]})
    return _summarize_upload_deletion(plan)


@router.delete("/school/users/{user_id}")
async def school_delete_user(user_id: str, request: Request):
    """Fully delete a teacher, student or parent that belongs to this school.

    - Teacher: the teacher account and their classroom(s) are removed; the
      enrolled students remain (they simply become classless).
    - Student: the student account, their enrolments, wallets and parent links
      are removed.
    - Parent: the parent account and their child links are removed (children stay).
    """
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]

    target = await db.users.find_one({"user_id": user_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.get("school_id") != school_id:
        raise HTTPException(status_code=403, detail="This user does not belong to your school")

    role = target.get("role")
    if role not in ("teacher", "child", "parent"):
        raise HTTPException(status_code=400, detail=f"Cannot delete a user with role '{role}' here")
    removed = await _delete_school_users(db, [target])

    return {"message": f"{role.capitalize()} deleted", "role": role, **removed}


@router.post("/school/students/{student_id}/assign-class")
async def school_assign_class(student_id: str, request: Request):
    """Enrol a classless student into one of the school's existing classrooms."""
    from services.auth import require_school
    db = get_db()
    school = await require_school(request)
    school_id = school["school_id"]

    body = await request.json()
    classroom_id = (body.get("classroom_id") or "").strip()
    if not classroom_id:
        raise HTTPException(status_code=400, detail="classroom_id is required")

    student = await db.users.find_one({"user_id": student_id, "role": "child"})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    if student.get("school_id") != school_id:
        raise HTTPException(status_code=403, detail="Student does not belong to your school")

    classroom = await db.classrooms.find_one({"classroom_id": classroom_id}, {"_id": 0})
    if not classroom:
        raise HTTPException(status_code=404, detail="Classroom not found")
    teacher = await db.users.find_one({"user_id": classroom.get("teacher_id")}, {"_id": 0, "school_id": 1})
    if not teacher or teacher.get("school_id") != school_id:
        raise HTTPException(status_code=403, detail="Classroom does not belong to your school")

    existing = await db.classroom_students.find_one({"classroom_id": classroom_id, "student_id": student_id})
    if existing:
        return {"message": "Student is already in this class", "join_code": classroom.get("join_code")}

    await db.classroom_students.insert_one({
        "enrollment_id": f"enroll_{uuid.uuid4().hex[:12]}",
        "classroom_id": classroom_id,
        "student_id": student_id,
        "status": "active",
        "enrolled_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"message": "Student enrolled", "join_code": classroom.get("join_code"), "classroom_name": classroom.get("name")}

