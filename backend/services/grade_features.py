"""Which grades get My Garden (1-5) and Stocks (6-12)."""
from fastapi import HTTPException

GARDEN_GRADES = range(1, 6)
STOCK_GRADES = range(6, 13)


def has_garden(grade) -> bool:
    return (3 if grade is None else grade) in GARDEN_GRADES


def has_stocks(grade) -> bool:
    return grade in STOCK_GRADES


def require_garden(user: dict) -> None:
    if not has_garden(user.get("grade")):
        raise HTTPException(status_code=403, detail="Money Garden is for Grades 1-5")


def require_stocks(user: dict) -> None:
    if user.get("role") == "child" and not has_stocks(user.get("grade")):
        raise HTTPException(status_code=403, detail="Stocks are for Grades 6-12")


async def migrate_garden_and_stock_grades(db) -> None:
    """One-time: Grade 3's seeds also cover Grades 4-5; stocks move to Grades 6-9."""
    key = {"migration_id": "garden_1_5_stocks_6_9"}
    if await db.data_migrations.find_one(key):
        return
    plants = await db.investment_plants.find({}, {"_id": 0, "max_grade": 1}).to_list(None)
    top = max((p.get("max_grade", 5) for p in plants), default=5)
    await db.investment_plants.update_many(
        {"max_grade": {"$gte": min(3, top), "$lt": 5}}, {"$set": {"max_grade": 5}}
    )
    for stocks in (db.investment_stocks, db.admin_stocks):
        await stocks.update_many({}, {"$set": {"min_grade": 6, "max_grade": 9}})
    await db.data_migrations.update_one(key, {"$set": key}, upsert=True)


async def migrate_words_to_grade_9(db) -> None:
    """One-time: money words that reach Grade 5 also cover Grades 6-9."""
    key = {"migration_id": "words_to_grade_9"}
    if await db.data_migrations.find_one(key):
        return
    await db.glossary_words.update_many({"max_grade": 5}, {"$set": {"max_grade": 9}})
    await db.data_migrations.update_one(key, {"$set": key}, upsert=True)


async def migrate_stocks_to_grade_12(db) -> None:
    """One-time: the shared stock market also covers Grades 10-12."""
    key = {"migration_id": "stocks_to_grade_12"}
    if await db.data_migrations.find_one(key):
        return
    for stocks in (db.investment_stocks, db.admin_stocks):
        await stocks.update_many({"max_grade": 9}, {"$set": {"max_grade": 12}})
    await db.data_migrations.update_one(key, {"$set": key}, upsert=True)
