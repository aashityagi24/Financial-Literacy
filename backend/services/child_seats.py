"""How many children a parent's paid plan covers, and the price of adding one more."""
from datetime import datetime, timezone

from fastapi import HTTPException

MAX_CHILDREN = 5
PARENT_PLANS = ["single_parent", "two_parents"]


async def seat_status(db, parent: dict):
    """The parent's active plan and the children using it; None without an active plan."""
    email = (parent.get("email") or "").strip().lower()
    if not email:
        return None
    sub = await db.subscriptions.find_one({
        "parent_emails": email,
        "plan_type": {"$in": PARENT_PLANS},
        "payment_status": "completed",
        "is_active": True,
        "end_date": {"$gt": datetime.now(timezone.utc).isoformat()},
    }, {"_id": 0}, sort=[("num_children", -1), ("end_date", -1)])
    if not sub:
        return None
    co_parents = await db.users.distinct("user_id", {"email": {"$in": sub.get("parent_emails", [])}})
    linked = await db.parent_child_links.distinct(
        "child_id", {"parent_id": {"$in": co_parents + [parent["user_id"]]}, "status": "active"}
    )
    child_ids = await db.users.distinct(
        "user_id", {"user_id": {"$in": linked + sub.get("child_user_ids", [])}, "role": "child"}
    )
    return {"subscription": sub, "paid": sub.get("num_children") or 1, "child_ids": set(child_ids)}


async def require_free_seat(db, parent: dict, child_id: str = None) -> None:
    status = await seat_status(db, parent)
    if not status or child_id in status["child_ids"] or len(status["child_ids"]) < status["paid"]:
        return
    if status["paid"] >= MAX_CHILDREN:
        detail = f"The plan already has the maximum of {MAX_CHILDREN} children."
    else:
        detail = "The plan has no room for another child. A parent needs to add a child to the plan first."
    raise HTTPException(status_code=402, detail=detail)


def prorated_price(full_price: int, end_date: str, plan_days: int):
    """The child price scaled to the part of the plan still left, with the days left."""
    seconds_left = (datetime.fromisoformat(end_date) - datetime.now(timezone.utc)).total_seconds()
    fraction = min(1.0, max(0.0, seconds_left / (plan_days * 86400)))
    days_left = min(plan_days, max(1, round(seconds_left / 86400)))
    return max(1, round(full_price * fraction)), days_left
