"""Badges earned by reaching a target, worked out from the child's own records."""
import re


async def _sum(collection, match: dict, field: str) -> float:
    rows = await collection.aggregate(
        [{"$match": match}, {"$group": {"_id": None, "total": {"$sum": {"$abs": f"${field}"}}}}]
    ).to_list(1)
    return rows[0]["total"] if rows else 0


async def _saved(db, uid):
    jar = await _sum(db.wallet_accounts, {"user_id": uid, "account_type": "savings"}, "balance")
    return jar + await _sum(db.savings_goals, {"child_id": uid}, "current_amount")


async def _investments(db, uid):
    stocks = await db.stock_transactions.count_documents({"user_id": uid, "type": "buy"})
    return stocks + await db.transactions.count_documents(
        {"user_id": uid, "transaction_type": {"$in": ["garden_seed_purchase", "garden_buy", "stock_buy"]}}
    )


async def _streak(db, uid):
    user = await db.users.find_one({"user_id": uid}, {"_id": 0, "streak_count": 1})
    return (user or {}).get("streak_count") or 0


async def _quests(db, uid):
    return await db.quest_completions.count_documents({
        "user_id": uid,
        "$or": [{"status": {"$in": ["completed", "approved"]}}, {"is_completed": True}, {"has_earned": True}],
    })


async def _given(db, uid):
    charity = await _sum(db.charitable_giving, {"user_id": uid}, "total_value")
    return charity + await _sum(db.transactions, {"user_id": uid, "transaction_type": "gift_sent"}, "amount")


async def _coins_earned(db, uid):
    return await _sum(db.transactions, {
        "user_id": uid, "to_account": "spending", "amount": {"$gt": 0},
        "transaction_type": {"$nin": ["transfer", "deposit", "initial_deposit"]},
    }, "amount")


PROGRESS_RULES = {
    "savings_total": _saved,
    "investments_made": _investments,
    "streak_days": _streak,
    "quests_completed": _quests,
    "giving_total": _given,
    "coins_earned": _coins_earned,
}

# name -> (rule, target used when the badge itself doesn't state one)
KNOWN_BADGES = {
    "First Saver": ("savings_total", 1),
    "Super Saver": ("savings_total", 100),
    "Investor Newbie": ("investments_made", 1),
    "Starter Streak": ("streak_days", 3),
    "Super Streak": ("streak_days", 7),
    "Week Warrior": ("streak_days", 7),
    "Month Master": ("streak_days", 30),
    "Quest Champion": ("quests_completed", 1),
    "Generous Heart": ("giving_total", 1),
    "Coin Collector": ("coins_earned", 100),
}


async def migrate_manual_badges(db) -> None:
    """One-time: give the known 'manual' badges an automatic rule."""
    key = {"migration_id": "manual_badges_automatic"}
    if await db.data_migrations.find_one(key):
        return
    for name, (rule, default) in KNOWN_BADGES.items():
        async for badge in db.achievements.find({"name": name, "trigger": {"$in": [None, "", "manual"]}}):
            number = re.search(r"\d+", (badge.get("description") or "").replace(",", ""))
            target = badge.get("requirement_value") or (int(number.group()) if number else default)
            await db.achievements.update_one(
                {"_id": badge["_id"]}, {"$set": {"trigger": rule, "requirement_value": target}}
            )
    await db.data_migrations.update_one(key, {"$set": key}, upsert=True)
