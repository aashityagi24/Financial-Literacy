"""Finds the active plan that gives a parent or child access."""
from datetime import datetime, timezone


async def find_active_subscription(user: dict, db):
    """The user's own active plan, or for a child, the base plan of any linked parent."""
    owners = [{"child_user_ids": user["user_id"]}]
    if user.get("email"):
        owners.append({"parent_emails": user["email"].lower()})
    if user.get("role") == "child":
        parent_ids = await db.parent_child_links.distinct(
            "parent_id", {"child_id": user["user_id"], "status": "active"}
        )
        emails = await db.users.distinct("email", {"user_id": {"$in": parent_ids}})
        # Money Masters is bought per child, so siblings don't inherit it
        owners.append({
            "parent_emails": {"$in": [e.lower() for e in emails if e]},
            "plan_type": {"$ne": "money_masters"},
        })
    return await db.subscriptions.find_one({
        "$or": owners,
        "payment_status": "completed",
        "is_active": True,
        "end_date": {"$gt": datetime.now(timezone.utc).isoformat()},
    }, {"_id": 0})
