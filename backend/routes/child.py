"""Child routes - Chores, savings, classmates, gifts"""
from services.grade_features import has_garden, has_stocks
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timezone
import uuid

_db = None

def init_db(database):
    global _db
    _db = database

def get_db():
    if _db is None:
        raise RuntimeError("Database not initialized")
    return _db

router = APIRouter(prefix="/child", tags=["child"])

class SavingsGoalCreate(BaseModel):
    title: str
    description: Optional[str] = None
    image_url: Optional[str] = None
    target_amount: float
    deadline: Optional[str] = None

class GiftRequest(BaseModel):
    to_user_id: str
    amount: Optional[float] = 0
    message: Optional[str] = None
    # Item-based gifts (toys, books, etc.) — no money moves, just a notification + record.
    gift_type: Optional[str] = "money"   # "money" | "item"
    item_name: Optional[str] = None
    item_description: Optional[str] = None

class CharitableGivingCreate(BaseModel):
    recipient_name: str  # Organization or person name
    recipient_type: str  # "organization" or "person"
    giving_type: str  # "money" or "items"
    amount: Optional[float] = None  # For money gifts
    items: Optional[List[dict]] = None  # [{name: "clothes", value: 100}, ...]
    description: Optional[str] = None

# Chores
@router.get("/chores")
async def get_child_chores(request: Request):
    """Get child's active chores"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access chores")
    
    chores = await db.new_quests.find({
        "child_id": user["user_id"],
        "creator_type": "parent",
        "is_active": True
    }, {"_id": 0}).to_list(100)
    
    return chores

@router.post("/chores/{chore_id}/complete")
async def complete_chore(chore_id: str, request: Request):
    """Mark a chore as completed (pending approval)"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can complete chores")
    
    chore = await db.new_quests.find_one({
        "chore_id": chore_id,
        "child_id": user["user_id"]
    })
    
    if not chore:
        raise HTTPException(status_code=404, detail="Chore not found")
    
    await db.new_quests.update_one(
        {"chore_id": chore_id},
        {"$set": {"status": "pending_approval", "completed_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    return {"message": "Chore marked as completed, waiting for parent approval"}

@router.post("/chores/{chore_id}/request-complete")
async def request_chore_completion(chore_id: str, request: Request):
    """Request completion approval for a chore"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can request completion")
    
    # Try both chore_id and quest_id
    chore = await db.new_quests.find_one({
        "$or": [
            {"chore_id": chore_id, "assigned_to": user["user_id"]},
            {"chore_id": chore_id, "child_id": user["user_id"]},
            {"quest_id": chore_id, "creator_type": "parent"}
        ]
    })
    
    if not chore:
        raise HTTPException(status_code=404, detail="Chore not found")
    
    # Check if chore is already completed
    if chore.get("status") == "completed" or not chore.get("is_active", True):
        raise HTTPException(status_code=400, detail="This chore has already been completed")
    
    # Check if already submitted for approval or approved
    existing = await db.quest_completions.find_one({
        "quest_id": chore_id,
        "user_id": user["user_id"],
        "status": {"$in": ["pending_approval", "approved"]}
    })
    if existing:
        if existing.get("status") == "approved":
            raise HTTPException(status_code=400, detail="Reward already received for this chore")
        raise HTTPException(status_code=400, detail="Already submitted for approval")
    
    # Create completion record with pending_approval status
    completion_id = f"comp_{uuid.uuid4().hex[:12]}"
    await db.quest_completions.insert_one({
        "completion_id": completion_id,
        "quest_id": chore_id,
        "user_id": user["user_id"],
        "status": "pending_approval",
        "submitted_at": datetime.now(timezone.utc).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    # Send notification to parent
    await db.notifications.insert_one({
        "notification_id": f"notif_{uuid.uuid4().hex[:12]}",
        "user_id": chore.get("creator_id"),
        "type": "chore_validation",
        "message": f"✓ {user.get('name', 'Your child')} completed: {chore.get('title')}",
        "link": "/parent-dashboard",
        "is_read": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    return {"message": "Completion request sent to parent"}

# Savings Goals
@router.get("/savings-goals")
async def get_child_savings_goals(request: Request):
    """Get child's savings goals"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access savings goals")
    
    goals = await db.savings_goals.find(
        {"child_id": user["user_id"]},
        {"_id": 0}
    ).to_list(50)
    
    return goals

@router.post("/savings-goals")
async def create_child_savings_goal(data: SavingsGoalCreate, request: Request):
    """Create a savings goal"""
    from services.auth import get_current_user
    from routes.achievements import award_badge
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can create savings goals")
    
    goal_doc = {
        "goal_id": f"goal_{uuid.uuid4().hex[:12]}",
        "child_id": user["user_id"],
        "title": data.title,
        "description": data.description,
        "image_url": data.image_url,
        "target_amount": data.target_amount,
        "current_amount": 0,
        "deadline": data.deadline,
        "completed": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.savings_goals.insert_one(goal_doc)
    
    # Award "Goal Setter" badge for first savings goal
    badge = await award_badge(db, user["user_id"], "goal_created")
    
    return {"goal_id": goal_doc["goal_id"], "message": "Savings goal created", "badge_earned": badge}

@router.post("/savings-goals/{goal_id}/contribute")
async def contribute_to_goal(goal_id: str, request: Request):
    """Contribute to a savings goal"""
    from services.auth import get_current_user
    from routes.achievements import award_badge
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can contribute")
    
    body = await request.json()
    amount = body.get("amount", 0)
    
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")
    
    goal = await db.savings_goals.find_one({
        "goal_id": goal_id,
        "child_id": user["user_id"]
    })
    
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")
    
    savings_acc = await db.wallet_accounts.find_one({
        "user_id": user["user_id"],
        "account_type": "savings"
    })
    
    if not savings_acc or savings_acc.get("balance", 0) < amount:
        raise HTTPException(status_code=400, detail="Insufficient balance")
    
    await db.wallet_accounts.update_one(
        {"user_id": user["user_id"], "account_type": "savings"},
        {"$inc": {"balance": -amount}}
    )
    
    new_amount = goal.get("current_amount", 0) + amount
    completed = new_amount >= goal["target_amount"]
    was_previously_completed = goal.get("completed", False)
    
    await db.savings_goals.update_one(
        {"goal_id": goal_id},
        {"$set": {"current_amount": new_amount, "completed": completed}}
    )
    
    await db.transactions.insert_one({
        "transaction_id": f"trans_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "from_account": "savings",
        "amount": amount,
        "transaction_type": "savings_contribution",
        "wallet_source": "my_wallet",
        "settlement_status": "paid",
        "bucket": "save",
        "category": "piggybank",
        "description": f"Put ₹{amount:.0f} toward: {goal['title']}",
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    # Award badges
    saving_badge = await award_badge(db, user["user_id"], "saving_made")
    
    goal_achieved_badge = None
    if completed and not was_previously_completed:
        goal_achieved_badge = await award_badge(db, user["user_id"], "goal_achieved")
    
    return {
        "message": "Contribution added", 
        "new_amount": new_amount, 
        "completed": completed,
        "badge_earned": saving_badge,
        "goal_badge_earned": goal_achieved_badge
    }

class SavingsGoalUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    target_amount: Optional[float] = None
    deadline: Optional[str] = None

@router.put("/savings-goals/{goal_id}")
async def update_savings_goal(goal_id: str, data: SavingsGoalUpdate, request: Request):
    """Edit a savings goal"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can edit savings goals")
    
    goal = await db.savings_goals.find_one({"goal_id": goal_id, "child_id": user["user_id"]})
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")
    
    if goal.get("completed"):
        raise HTTPException(status_code=400, detail="Cannot edit a completed goal")
    
    update_fields = {}
    if data.title is not None:
        update_fields["title"] = data.title
    if data.description is not None:
        update_fields["description"] = data.description
    if data.image_url is not None:
        update_fields["image_url"] = data.image_url
    if data.target_amount is not None:
        if data.target_amount < goal.get("current_amount", 0):
            raise HTTPException(status_code=400, detail="Target amount cannot be less than amount already saved")
        update_fields["target_amount"] = data.target_amount
    if data.deadline is not None:
        update_fields["deadline"] = data.deadline
    
    if not update_fields:
        raise HTTPException(status_code=400, detail="No fields to update")
    
    update_fields["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    await db.savings_goals.update_one(
        {"goal_id": goal_id, "child_id": user["user_id"]},
        {"$set": update_fields}
    )
    
    updated = await db.savings_goals.find_one({"goal_id": goal_id}, {"_id": 0})
    return updated



# Parents
@router.post("/add-parent")
async def add_parent(request: Request):
    """Child adds a parent by email (max 2 parents)"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=400, detail="Only children can add parents")
    
    body = await request.json()
    parent_email = body.get("parent_email", "").lower()
    
    # Check if child already has 2 parents
    existing_links = await db.parent_child_links.find(
        {"child_id": user["user_id"], "status": "active"}
    ).to_list(10)
    
    if len(existing_links) >= 2:
        raise HTTPException(status_code=400, detail="You can only have up to 2 parents linked")
    
    # Find parent by email
    parent = await db.users.find_one(
        {"email": parent_email, "role": "parent"},
        {"_id": 0}
    )
    
    if not parent:
        raise HTTPException(status_code=404, detail="Parent account not found. Make sure they signed up as a parent.")
    
    # Check if link already exists
    existing = await db.parent_child_links.find_one({
        "parent_id": parent["user_id"],
        "child_id": user["user_id"]
    })
    
    if existing:
        return {"message": "Already connected to this parent", "parent_name": parent.get("name")}
    
    # Create link
    await db.parent_child_links.insert_one({
        "link_id": f"link_{uuid.uuid4().hex[:12]}",
        "parent_id": parent["user_id"],
        "child_id": user["user_id"],
        "status": "active",
        "initiated_by": "child",
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    return {"message": "Parent added successfully!", "parent_name": parent.get("name")}

@router.get("/parents")
async def get_child_parents(request: Request):
    """Get child's linked parents"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    links = await db.parent_child_links.find(
        {"child_id": user["user_id"], "status": "active"},
        {"_id": 0}
    ).to_list(10)
    
    parents = []
    for link in links:
        parent = await db.users.find_one(
            {"user_id": link["parent_id"]},
            {"_id": 0, "user_id": 1, "name": 1, "email": 1, "picture": 1}
        )
        if parent:
            parents.append(parent)
    
    return parents

# Announcements
@router.get("/announcements")
async def get_child_announcements(request: Request):
    """Get announcements from teacher"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access this")
    
    classroom_links = await db.classroom_students.find(
        {"student_id": user["user_id"]},
        {"classroom_id": 1}
    ).to_list(10)
    classroom_ids = [c["classroom_id"] for c in classroom_links]
    
    announcements = await db.announcements.find(
        {"classroom_id": {"$in": classroom_ids}},
        {"_id": 0}
    ).sort("created_at", -1).to_list(20)
    
    return announcements

# Classmates & Gifting
@router.get("/classmates")
async def get_classmates(request: Request):
    """Get classmates list with their stats"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access this")
    
    classroom_links = await db.classroom_students.find(
        {"student_id": user["user_id"]},
        {"classroom_id": 1}
    ).to_list(10)
    classroom_ids = [c["classroom_id"] for c in classroom_links]
    
    classmate_links = await db.classroom_students.find(
        {"classroom_id": {"$in": classroom_ids}, "student_id": {"$ne": user["user_id"]}},
        {"_id": 0}
    ).to_list(100)
    
    classmates = []
    seen_ids = set()
    
    for link in classmate_links:
        student_id = link["student_id"]
        if student_id in seen_ids:
            continue
        seen_ids.add(student_id)
        
        student = await db.users.find_one(
            {"user_id": student_id},
            {"_id": 0}
        )
        if not student:
            continue
        
        # Get wallet balances by type
        wallets = await db.wallet_accounts.find(
            {"user_id": student_id},
            {"_id": 0}
        ).to_list(10)
        
        spending_balance = 0
        investing_balance = 0
        
        for w in wallets:
            acc_type = w.get("account_type")
            balance = w.get("balance", 0)
            if acc_type == "spending":
                spending_balance = balance
            elif acc_type == "investing":
                investing_balance = balance
        
        # Classmates don't see a peer's My Wallet (real-world parent earnings) — only CoinQuest.
        total_balance = sum(w.get("balance", 0) for w in wallets if w.get("account_type") != "my_wallet")
        
        # Get savings goals total
        savings_goals = await db.savings_goals.find(
            {"$or": [{"child_id": student_id}, {"user_id": student_id}]},
            {"_id": 0, "current_amount": 1}
        ).to_list(50)
        total_saved_in_goals = sum(g.get("current_amount", 0) for g in savings_goals)
        
        # Get lessons completed
        lessons = await db.user_content_progress.count_documents({
            "user_id": student_id,
            "completed": True
        })
        
        # Get badges/achievements earned
        badges = await db.user_achievements.find(
            {"user_id": student_id},
            {"_id": 0, "achievement_id": 1}
        ).to_list(50)
        badge_count = len(badges)
        
        # Get quests completed
        quests_completed = await db.quest_completions.count_documents({
            "user_id": student_id,
            "status": "approved"
        })
        
        # Get investment performance based on grade
        grade = student.get("grade", 0) or 0
        investment_value = 0
        investment_profit = 0
        
        if has_garden(grade):
            # Garden performance
            garden_plots = await db.user_garden_plots.find(
                {"user_id": student_id},
                {"purchase_price": 1, "total_harvested": 1, "plant_value": 1}
            ).to_list(50)
            garden_invested = sum(p.get("purchase_price", 0) for p in garden_plots)
            garden_current_value = sum(p.get("plant_value", 0) for p in garden_plots)
            garden_earned = sum(p.get("total_harvested", 0) for p in garden_plots)
            investment_value = garden_current_value + investing_balance
            investment_profit = garden_earned - garden_invested
        elif has_stocks(grade):
            # Stock performance
            stock_holdings = await db.user_stock_holdings.find(
                {"user_id": student_id},
                {"_id": 0}
            ).to_list(50)
            portfolio_value = 0
            total_cost = 0
            for holding in stock_holdings:
                stock = await db.investment_stocks.find_one({"stock_id": holding.get("stock_id")})
                if stock:
                    portfolio_value += holding.get("shares", 0) * stock.get("current_price", 0)
                total_cost += holding.get("total_cost", 0)
            investment_value = portfolio_value + investing_balance
            investment_profit = portfolio_value - total_cost
        
        # Active jobs & chores this classmate is doing — titles only, no payment amounts
        # (so kids can get ideas of what work they could do themselves without seeing
        # how much another child is paid for it).
        jobs_cursor = db.jobs.find(
            {"child_id": student_id, "status": {"$in": ["active", "in_progress"]}},
            {"_id": 0, "activity": 1, "title": 1}
        )
        peer_jobs = [
            {"title": j.get("title") or j.get("activity") or "Job"}
            async for j in jobs_cursor
        ]
        chores_cursor = db.new_quests.find(
            {"child_id": student_id, "creator_type": "parent", "is_active": True},
            {"_id": 0, "title": 1}
        )
        peer_chores = [
            {"title": q.get("title", "Chore")}
            async for q in chores_cursor
        ]

        classmates.append({
            "user_id": student_id,
            "name": student.get("name", "Unknown"),
            "picture": student.get("picture"),
            "avatar": student.get("avatar"),
            "grade": grade,
            "streak_count": student.get("streak_count", 0),
            "spending_balance": round(spending_balance, 0),
            "total_balance": round(total_balance, 0),
            "total_saved": round(total_saved_in_goals, 0),
            "investment_value": round(investment_value, 0),
            "investment_profit": round(investment_profit, 0),
            "lessons_completed": lessons,
            "quests_completed": quests_completed,
            "badges": badge_count,
            "jobs": peer_jobs,
            "chores": peer_chores,
        })
    
    # Sort by lessons completed
    classmates.sort(key=lambda x: x["lessons_completed"], reverse=True)
    
    # Get classroom info
    classroom_info = None
    if classroom_ids:
        classroom = await db.classrooms.find_one(
            {"classroom_id": classroom_ids[0]},
            {"_id": 0, "classroom_id": 1, "name": 1, "teacher_name": 1}
        )
        if classroom:
            classroom_info = classroom
    
    return {
        "classmates": classmates,
        "classroom": classroom_info
    }

@router.post("/gift-money")
async def gift_money(data: GiftRequest, request: Request):
    """Send a gift to a classmate — either money (from Giving Jar) or a specific item (toy, book, etc.).
    
    Item gifts don't move any wallet balance — they're recorded as a social gesture
    and notify the recipient so the child can later hand over the physical item.
    """
    from services.auth import get_current_user
    from routes.achievements import award_badge
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can gift")
    
    gift_type = (data.gift_type or "money").lower()
    
    recipient = await db.users.find_one({"user_id": data.to_user_id})
    if not recipient or recipient.get("role") != "child":
        raise HTTPException(status_code=404, detail="Recipient not found")
    
    # ---------------- ITEM GIFT ----------------
    if gift_type == "item":
        if not data.item_name or not data.item_name.strip():
            raise HTTPException(status_code=400, detail="Please tell us what you're gifting")
        item_name = data.item_name.strip()
        desc_extra = f" — {data.item_description.strip()}" if data.item_description else ""
        msg_extra = f" ({data.message.strip()})" if data.message else ""
        
        now_iso = datetime.now(timezone.utc).isoformat()
        await db.transactions.insert_one({
            "transaction_id": f"trans_{uuid.uuid4().hex[:12]}",
            "user_id": user["user_id"],
            "amount": 0,
            "transaction_type": "gift_sent",
            "gift_type": "item",
            "wallet_source": "coinquest",
            "item_name": item_name,
            "item_description": data.item_description,
            "description": f"Gift to {recipient.get('name', 'Friend')}: {item_name}{desc_extra}{msg_extra}",
            "to_user_id": data.to_user_id,
            "to_user_name": recipient.get('name', 'Friend'),
            "created_at": now_iso
        })
        await db.transactions.insert_one({
            "transaction_id": f"trans_{uuid.uuid4().hex[:12]}",
            "user_id": data.to_user_id,
            "amount": 0,
            "transaction_type": "gift_received",
            "gift_type": "item",
            "wallet_source": "coinquest",
            "item_name": item_name,
            "item_description": data.item_description,
            "description": f"Gift from {user.get('name', 'Friend')}: {item_name}{desc_extra}{msg_extra}",
            "from_user_id": user["user_id"],
            "from_user_name": user.get('name', 'Friend'),
            "created_at": now_iso
        })
        await db.notifications.insert_one({
            "notification_id": f"notif_{uuid.uuid4().hex[:12]}",
            "user_id": data.to_user_id,
            "type": "gift",
            "message": f"{user.get('name', 'A friend')} wants to give you a {item_name}!",
            "is_read": False,
            "created_at": now_iso
        })
        sender_badge = await award_badge(db, user["user_id"], "gift_given")
        await award_badge(db, data.to_user_id, "gift_received")
        return {"message": "Item gift sent successfully", "badge_earned": sender_badge}
    
    # ---------------- MONEY GIFT ----------------
    amount = float(data.amount or 0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")
    
    gifting_acc = await db.wallet_accounts.find_one({
        "user_id": user["user_id"],
        "account_type": "gifting"
    })
    
    if not gifting_acc or gifting_acc.get("balance", 0) < amount:
        raise HTTPException(status_code=400, detail="Insufficient balance in gifting account")
    
    await db.wallet_accounts.update_one(
        {"user_id": user["user_id"], "account_type": "gifting"},
        {"$inc": {"balance": -amount}}
    )
    
    await db.wallet_accounts.update_one(
        {"user_id": data.to_user_id, "account_type": "gifting"},
        {"$inc": {"balance": amount}}
    )
    
    trans_id = f"trans_{uuid.uuid4().hex[:12]}"
    await db.transactions.insert_one({
        "transaction_id": trans_id,
        "user_id": user["user_id"],
        "from_account": "gifting",
        "amount": -amount,
        "transaction_type": "gift_sent",
        "gift_type": "money",
        "wallet_source": "coinquest",
        "description": f"Gift to {recipient.get('name', 'Friend')}: {data.message or ''}",
        "to_user_id": data.to_user_id,
        "to_user_name": recipient.get('name', 'Friend'),
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    await db.transactions.insert_one({
        "transaction_id": f"trans_{uuid.uuid4().hex[:12]}",
        "user_id": data.to_user_id,
        "to_account": "gifting",
        "amount": amount,
        "transaction_type": "gift_received",
        "gift_type": "money",
        "wallet_source": "coinquest",
        "description": f"Gift from {user.get('name', 'Friend')}: {data.message or ''}",
        "from_user_id": user["user_id"],
        "from_user_name": user.get('name', 'Friend'),
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    await db.notifications.insert_one({
        "notification_id": f"notif_{uuid.uuid4().hex[:12]}",
        "user_id": data.to_user_id,
        "type": "gift",
        "message": f"You received ₹{amount} from {user.get('name', 'a friend')}!",
        "is_read": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    # Award badges
    sender_badge = await award_badge(db, user["user_id"], "gift_given")
    receiver_badge = await award_badge(db, data.to_user_id, "gift_received")
    
    return {"message": "Gift sent successfully", "badge_earned": sender_badge}

@router.get("/gift-history")
async def get_gift_history(request: Request):
    """Get history of all gifts sent and received"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access this")
    
    # Get all gift transactions
    transactions = await db.transactions.find({
        "user_id": user["user_id"],
        "transaction_type": {"$in": ["gift_sent", "gift_received"]}
    }, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    # Calculate totals
    total_sent = sum(abs(t.get("amount", 0)) for t in transactions if t.get("transaction_type") == "gift_sent")
    total_received = sum(t.get("amount", 0) for t in transactions if t.get("transaction_type") == "gift_received")
    
    return {
        "transactions": transactions,
        "total_sent": total_sent,
        "total_received": total_received,
        "gift_count_sent": sum(1 for t in transactions if t.get("transaction_type") == "gift_sent"),
        "gift_count_received": sum(1 for t in transactions if t.get("transaction_type") == "gift_received")
    }

@router.get("/charitable-giving")
async def get_charitable_giving(request: Request):
    """Get charitable giving records (Grade 2+)"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access this")
    
    grade = user.get("grade", 0) or 0
    if grade < 2:
        raise HTTPException(status_code=403, detail="Charitable giving is available from Grade 2")
    
    records = await db.charitable_giving.find(
        {"user_id": user["user_id"]},
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    # Calculate totals
    total_money = sum(r.get("amount", 0) for r in records if r.get("giving_type") == "money")
    total_items_value = sum(
        sum(item.get("value", 0) for item in r.get("items", []))
        for r in records if r.get("giving_type") == "items"
    )
    
    return {
        "records": records,
        "total_money_given": total_money,
        "total_items_value": total_items_value,
        "total_value": total_money + total_items_value,
        "organizations_helped": len(set(r.get("recipient_name") for r in records if r.get("recipient_type") == "organization")),
        "people_helped": len(set(r.get("recipient_name") for r in records if r.get("recipient_type") == "person"))
    }

@router.post("/charitable-giving")
async def create_charitable_giving(data: CharitableGivingCreate, request: Request):
    """Record a charitable giving (Grade 2+)"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access this")
    
    grade = user.get("grade", 0) or 0
    if grade < 2:
        raise HTTPException(status_code=403, detail="Charitable giving is available from Grade 2")
    
    # Validate data
    if data.giving_type == "money":
        if not data.amount or data.amount <= 0:
            raise HTTPException(status_code=400, detail="Please enter a valid amount")
        total_value = data.amount
    else:
        if not data.items or len(data.items) == 0:
            raise HTTPException(status_code=400, detail="Please add at least one item")
        total_value = sum(item.get("value", 0) for item in data.items)
    
    record_id = f"charity_{uuid.uuid4().hex[:12]}"
    record = {
        "record_id": record_id,
        "user_id": user["user_id"],
        "recipient_name": data.recipient_name,
        "recipient_type": data.recipient_type,
        "giving_type": data.giving_type,
        "amount": data.amount if data.giving_type == "money" else None,
        "items": data.items if data.giving_type == "items" else None,
        "total_value": total_value,
        "description": data.description,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.charitable_giving.insert_one(record)
    
    # Award achievement for first charitable giving
    existing_count = await db.charitable_giving.count_documents({"user_id": user["user_id"]})
    if existing_count == 1:
        await db.user_achievements.insert_one({
            "achievement_id": f"achieve_{uuid.uuid4().hex[:12]}",
            "user_id": user["user_id"],
            "badge_id": "generous_heart",
            "name": "Generous Heart",
            "description": "Made your first charitable contribution!",
            "earned_at": datetime.now(timezone.utc).isoformat()
        })
    
    return {"message": "Charitable giving recorded!", "record_id": record_id, "total_value": total_value}

@router.delete("/charitable-giving/{record_id}")
async def delete_charitable_giving(record_id: str, request: Request):
    """Delete a charitable giving record"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access this")
    
    result = await db.charitable_giving.delete_one({
        "record_id": record_id,
        "user_id": user["user_id"]
    })
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Record not found")
    
    return {"message": "Record deleted"}

@router.post("/request-gift")
async def request_gift(request: Request):
    """Request a gift from a classmate — money or a specific item.
    
    Body: { to_user_id, request_type: 'money'|'item', amount?, item_name?, message? }
    """
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can request gifts")
    
    body = await request.json()
    to_user_id = body.get("to_user_id")
    request_type = (body.get("request_type") or "money").lower()
    amount = float(body.get("amount") or 0)
    item_name = (body.get("item_name") or "").strip()
    message = body.get("message") or body.get("reason", "")
    
    if request_type == "item":
        if not item_name:
            raise HTTPException(status_code=400, detail="Please tell us what you're asking for")
        notif_msg = f"{user.get('name', 'Someone')} is asking for a {item_name}"
    else:
        if amount <= 0:
            raise HTTPException(status_code=400, detail="Amount must be positive")
        notif_msg = f"{user.get('name', 'Someone')} requested ₹{amount} gift"
    
    request_doc = {
        "request_id": f"req_{uuid.uuid4().hex[:12]}",
        "from_user_id": user["user_id"],
        "from_user_name": user.get("name", "Friend"),
        "to_user_id": to_user_id,
        "request_type": request_type,
        "amount": amount if request_type == "money" else 0,
        "item_name": item_name if request_type == "item" else None,
        "message": message,
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.gift_requests.insert_one(request_doc)
    
    await db.notifications.insert_one({
        "notification_id": f"notif_{uuid.uuid4().hex[:12]}",
        "user_id": to_user_id,
        "type": "gift_request",
        "message": notif_msg,
        "is_read": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    return {"message": "Gift request sent"}

@router.get("/gift-requests")
async def get_gift_requests(request: Request):
    """Get pending gift requests"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access this")
    
    requests = await db.gift_requests.find(
        {"to_user_id": user["user_id"], "status": "pending"},
        {"_id": 0}
    ).to_list(50)
    
    return requests

@router.post("/gift-requests/{request_id}/respond")
async def respond_to_gift_request(request_id: str, request: Request):
    """Accept or decline gift request"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can respond")
    
    body = await request.json()
    accept = body.get("accept", False)
    
    gift_req = await db.gift_requests.find_one({
        "request_id": request_id,
        "to_user_id": user["user_id"],
        "status": "pending"
    })
    
    if not gift_req:
        raise HTTPException(status_code=404, detail="Request not found")
    
    if accept:
        request_type = (gift_req.get("request_type") or "money").lower()
        
        if request_type == "item":
            # Item requests: no wallet move, just notify the requester so they can
            # coordinate handover of the physical item with the giver.
            item_name = gift_req.get("item_name") or "the item you asked for"
            await db.notifications.insert_one({
                "notification_id": f"notif_{uuid.uuid4().hex[:12]}",
                "user_id": gift_req["from_user_id"],
                "type": "gift_accepted",
                "message": f"{user.get('name', 'Friend')} agreed to give you {item_name}!",
                "is_read": False,
                "created_at": datetime.now(timezone.utc).isoformat()
            })
        else:
            gifting_acc = await db.wallet_accounts.find_one({
                "user_id": user["user_id"],
                "account_type": "gifting"
            })
            
            if not gifting_acc or gifting_acc.get("balance", 0) < gift_req["amount"]:
                raise HTTPException(status_code=400, detail="Insufficient balance")
            
            await db.wallet_accounts.update_one(
                {"user_id": user["user_id"], "account_type": "gifting"},
                {"$inc": {"balance": -gift_req["amount"]}}
            )
            
            await db.wallet_accounts.update_one(
                {"user_id": gift_req["from_user_id"], "account_type": "gifting"},
                {"$inc": {"balance": gift_req["amount"]}}
            )
            
            await db.notifications.insert_one({
                "notification_id": f"notif_{uuid.uuid4().hex[:12]}",
                "user_id": gift_req["from_user_id"],
                "type": "gift_accepted",
                "message": f"{user.get('name', 'Friend')} accepted your gift request!",
                "is_read": False,
                "created_at": datetime.now(timezone.utc).isoformat()
            })
    
    await db.gift_requests.update_one(
        {"request_id": request_id},
        {"$set": {"status": "accepted" if accept else "declined"}}
    )
    
    return {"message": "Request " + ("accepted" if accept else "declined")}


# ============== CHILD QUEST ROUTES ==============

def is_quest_expired(due_date_str: str) -> bool:
    """
    Check if a quest is expired based on due_date.
    A quest expires at 11:59 PM IST on the due date.
    """
    if not due_date_str:
        return False
    
    try:
        from zoneinfo import ZoneInfo
        
        # Parse due_date (could be ISO format or just date)
        if "T" in due_date_str:
            due_date = datetime.fromisoformat(due_date_str.replace("Z", "+00:00"))
        else:
            # Parse as date-only, set end of day (23:59:59) in IST
            due_date = datetime.strptime(due_date_str[:10], "%Y-%m-%d")
        
        # Set IST timezone
        ist = ZoneInfo("Asia/Kolkata")
        
        # Get current time in IST
        now_ist = datetime.now(ist)
        
        # If due_date has no timezone, assume IST end of day (23:59:59)
        if due_date.tzinfo is None:
            due_date = due_date.replace(hour=23, minute=59, second=59, tzinfo=ist)
        else:
            # Convert to IST for comparison
            due_date = due_date.astimezone(ist)
        
        return now_ist > due_date
    except Exception:
        return False

@router.get("/quests-new")
async def get_child_quests(request: Request, source: str = None, sort: str = "due_date"):
    """Get available quests for child, optionally filtered by source"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can access quests")
    
    child_grade = user.get("grade", 0)
    user_id = user["user_id"]
    
    # Get classroom IDs the child is enrolled in
    enrollments = await db.classroom_students.find(
        {"student_id": user_id, "status": "active"},
        {"classroom_id": 1}
    ).to_list(10)
    classroom_ids = [e["classroom_id"] for e in enrollments]
    
    # Get parent IDs linked to this child
    parent_links = await db.parent_child_links.find(
        {"child_id": user_id, "status": "active"},
        {"parent_id": 1}
    ).to_list(10)
    parent_ids = [p["parent_id"] for p in parent_links]
    
    # Build filter for quests the child should see:
    # 1. Admin quests: grade-appropriate and active
    # 2. Teacher quests: from classrooms the child is enrolled in
    # 3. Parent chores: assigned specifically to this child
    quest_conditions = []
    
    # Admin quests - grade appropriate
    admin_condition = {
        "creator_type": "admin",
        "is_active": True,
        "$or": [
            # Grade range matches
            {"$and": [
                {"min_grade": {"$lte": child_grade}},
                {"max_grade": {"$gte": child_grade}}
            ]},
            # No grade restrictions (for all grades)
            {"min_grade": {"$exists": False}},
            {"min_grade": None}
        ]
    }
    quest_conditions.append(admin_condition)
    
    # Teacher quests - from child's classrooms
    if classroom_ids:
        teacher_condition = {
            "creator_type": "teacher",
            "is_active": True,
            "classroom_id": {"$in": classroom_ids}
        }
        quest_conditions.append(teacher_condition)
    
    # Parent chores - assigned to this specific child
    parent_condition = {
        "creator_type": "parent",
        "child_id": user_id
    }
    quest_conditions.append(parent_condition)
    
    # Also include completed quests for this user (to show history)
    completed_condition = {
        "$or": [
            {"status": "completed", "child_id": user_id},
            {"status": "completed", "assigned_to": user_id}
        ]
    }
    quest_conditions.append(completed_condition)
    
    # Build the main filter
    filter_query = {"$or": quest_conditions}
    
    # Apply source filter if specified
    if source and source != 'all':
        filter_query = {
            "$and": [
                filter_query,
                {"creator_type": source}
            ]
        }
    
    # Get quests from admin, teachers, and parents
    quests = await db.new_quests.find(
        filter_query,
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    # Get user's quest completions
    completions = await db.quest_completions.find(
        {"user_id": user["user_id"]},
        {"_id": 0}
    ).to_list(200)
    completion_map = {c["quest_id"]: c for c in completions if c.get("quest_id")}
    
    enriched_quests = []
    for quest in quests:
        quest_id = quest.get("quest_id") or quest.get("chore_id")
        completion = completion_map.get(quest_id)
        
        # Check if quest is expired (due_date has passed and quest not completed)
        due_date = quest.get("due_date")
        quest_expired = is_quest_expired(due_date)
        
        # Determine user status
        if completion:
            quest["user_status"] = completion.get("status", "completed")
            quest["completion_info"] = {
                "completed_at": completion.get("approved_at") or completion.get("completed_at"),
                "score": completion.get("score", 0)
            }
        elif quest.get("status") == "completed":
            quest["user_status"] = "completed"
        elif quest_expired:
            # Quest is expired - not completed before due date
            quest["user_status"] = "expired"
        else:
            quest["user_status"] = "available"
        
        # Mark as grayed out if completed OR expired
        quest["is_completed"] = quest["user_status"] in ["completed", "approved"]
        quest["is_expired"] = quest["user_status"] == "expired"
        
        # Calculate total_points if questions exist but total is 0
        questions = quest.get("questions", [])
        if questions and (quest.get("total_points") or 0) == 0:
            question_points = sum(q.get("points", 0) for q in questions)
            if question_points > 0:
                quest["total_points"] = question_points
            elif quest.get("reward_amount", 0) > 0:
                quest["total_points"] = quest["reward_amount"]
            else:
                quest["total_points"] = len(questions) * 5
        
        enriched_quests.append(quest)
    
    # Sort: Active quests first, then expired, then completed at the bottom
    # Priority: available (0) < expired (1) < completed (2)
    def get_sort_priority(q):
        if q.get("is_completed"):
            return 2
        if q.get("is_expired"):
            return 1
        return 0
    
    # Normalize created_at to string for consistent sorting
    def get_created_at_str(q):
        created_at = q.get("created_at", "")
        if isinstance(created_at, datetime):
            return created_at.isoformat()
        return str(created_at) if created_at else ""
    
    enriched_quests.sort(key=lambda x: (get_sort_priority(x), get_created_at_str(x)), reverse=False)
    
    # Secondary sort based on user preference for active quests only
    active_quests = [q for q in enriched_quests if not q.get("is_completed") and not q.get("is_expired")]
    expired_quests = [q for q in enriched_quests if q.get("is_expired")]
    completed_quests = [q for q in enriched_quests if q.get("is_completed")]
    
    if sort == "reward":
        active_quests.sort(key=lambda x: x.get("total_points", 0), reverse=True)
    else:
        active_quests.sort(key=lambda x: x.get("due_date") or "9999-99-99")
    
    # Return: active quests first, then expired, then completed at the end
    return active_quests + expired_quests + completed_quests

@router.post("/quests-new/{quest_id}/submit")
async def submit_quest(quest_id: str, request: Request):
    """Submit a quest for completion"""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    
    if user.get("role") != "child":
        raise HTTPException(status_code=403, detail="Only children can submit quests")
    
    quest = await db.new_quests.find_one({"quest_id": quest_id})
    if not quest:
        raise HTTPException(status_code=404, detail="Quest not found")
    
    existing = await db.quest_completions.find_one({
        "user_id": user["user_id"],
        "quest_id": quest_id
    })
    
    if existing and existing.get("status") == "completed":
        return {"message": "Quest already completed"}
    
    # For auto-approve quests, complete immediately
    auto_approve = quest.get("auto_approve", True)
    status = "completed" if auto_approve else "pending"
    
    if existing:
        await db.quest_completions.update_one(
            {"user_id": user["user_id"], "quest_id": quest_id},
            {"$set": {"status": status, "submitted_at": datetime.now(timezone.utc).isoformat()}}
        )
    else:
        await db.quest_completions.insert_one({
            "completion_id": f"qc_{uuid.uuid4().hex[:12]}",
            "user_id": user["user_id"],
            "quest_id": quest_id,
            "status": status,
            "is_completed": status == "completed",
            "submitted_at": datetime.now(timezone.utc).isoformat()
        })
    
    if status == "completed":
        reward = quest.get("reward_coins", 10)
        await db.wallet_accounts.update_one(
            {"user_id": user["user_id"], "account_type": "spending"},
            {"$inc": {"balance": reward}}
        )
        return {"message": "Quest completed!", "coins_earned": reward}
    
    return {"message": "Quest submitted for review"}


# ============================ HOMEWORK (child side) ============================

@router.get("/homework")
async def get_child_homework(request: Request):
    """List homework assigned to this child, with due date + done status."""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    child_id = user["user_id"]

    hws = await db.homework_assignments.find(
        {"student_ids": child_id, "is_active": True}, {"_id": 0}
    ).sort("assigned_at", -1).to_list(200)

    today = datetime.now(timezone.utc).date().isoformat()
    # Resolve each homework's CURRENT topic_id + reward from the live content item
    # so a moved/re-parented content still opens the correct topic (stale topic_id
    # on the assignment would otherwise land the child on the wrong topic).
    content_ids = list({hw.get("content_id") for hw in hws if hw.get("content_id")})
    content_topic_map = {}
    content_reward_map = {}
    if content_ids:
        async for ci in db.content_items.find(
            {"content_id": {"$in": content_ids}}, {"_id": 0, "content_id": 1, "topic_id": 1, "reward_coins": 1}
        ):
            content_topic_map[ci["content_id"]] = ci.get("topic_id")
            content_reward_map[ci["content_id"]] = ci.get("reward_coins")

    # Resolve the assigning teacher's display name for the "Set by <name>" banner copy.
    teacher_ids = list({hw.get("teacher_id") for hw in hws if hw.get("teacher_id")})
    teacher_name_map = {}
    if teacher_ids:
        async for t in db.users.find({"user_id": {"$in": teacher_ids}}, {"_id": 0, "user_id": 1, "name": 1}):
            teacher_name_map[t["user_id"]] = t.get("name")
    result = []
    for hw in hws:
        is_activity = hw.get("content_type") == "activity"
        if is_activity:
            prog = await db.user_content_progress.find_one(
                {"content_id": hw["content_id"], "user_id": child_id, "completed": True},
                {"_id": 0, "completed_at": 1}
            )
            done = prog is not None
            done_at = prog.get("completed_at") if prog else None
        else:
            cmp = await db.homework_completions.find_one(
                {"homework_id": hw["homework_id"], "student_id": child_id},
                {"_id": 0, "marked_at": 1}
            )
            done = cmp is not None
            done_at = cmp.get("marked_at") if cmp else None

        result.append({
            "homework_id": hw["homework_id"],
            "content_id": hw["content_id"],
            "content_type": hw.get("content_type"),
            "content_title": hw.get("content_title"),
            "topic_id": content_topic_map.get(hw["content_id"]) or hw.get("topic_id"),
            "classroom_name": hw.get("classroom_name"),
            "teacher_name": teacher_name_map.get(hw.get("teacher_id")),
            "reward_coins": content_reward_map.get(hw["content_id"]),
            "due_date": hw.get("due_date"),
            "assigned_at": hw.get("assigned_at"),
            "is_activity": is_activity,
            "done": done,
            "done_at": done_at,
            "overdue": (not done) and bool(hw.get("due_date")) and hw["due_date"] < today,
        })
    pending = sum(1 for r in result if not r["done"])
    return {"homework": result, "pending_count": pending}


@router.post("/homework/{homework_id}/mark-done")
async def mark_homework_done(homework_id: str, request: Request):
    """Child self-marks a non-activity homework as done (activities auto-track)."""
    from services.auth import get_current_user
    db = get_db()
    user = await get_current_user(request)
    child_id = user["user_id"]

    hw = await db.homework_assignments.find_one(
        {"homework_id": homework_id, "is_active": True}, {"_id": 0}
    )
    if not hw:
        raise HTTPException(status_code=404, detail="Homework not found")
    if child_id not in hw.get("student_ids", []):
        raise HTTPException(status_code=403, detail="This homework is not assigned to you")

    now = datetime.now(timezone.utc).isoformat()
    await db.homework_completions.update_one(
        {"homework_id": homework_id, "student_id": child_id},
        {"$set": {"homework_id": homework_id, "student_id": child_id, "status": "done", "marked_at": now}},
        upsert=True
    )
    return {"message": "Marked as done", "done": True}
