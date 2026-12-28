"""Stock price moves: recording them, today's change, and the three daily sessions."""
import logging
import random
import uuid
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from pymongo.errors import DuplicateKeyError

logger = logging.getLogger(__name__)

IST = ZoneInfo("Asia/Kolkata")
SESSIONS = {"opening": "07:15", "midday": "12:00", "closing": "16:30"}


def today_ist() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d")


def add_daily_change(stock: dict) -> None:
    """Set opening_price, previous_close and daily_change against the price before today's first move."""
    today = today_ist()
    history = stock.get("price_history") or []
    moves = [h for h in history if h.get("date", "").startswith(today)]
    earlier = [h for h in history if h.get("date", "") < today]
    opening = stock["current_price"]
    if moves:
        opening = (
            moves[0].get("open_price")
            or (earlier[-1].get("price") if earlier else stock.get("base_price"))
            or opening
        )
    change = stock["current_price"] - opening
    stock["opening_price"] = opening
    stock["previous_close"] = (earlier[-1].get("price") if earlier else None) or opening
    stock["daily_change"] = round(change, 2)
    stock["daily_change_percent"] = round(change / opening * 100, 2) if opening > 0 else 0


async def record_price(db, stock: dict, new_price: float, news_id: str = None) -> None:
    """Save a new price together with the price it moved from."""
    old_price = stock["current_price"]
    now, today = datetime.now(timezone.utc).isoformat(), today_ist()
    entry = {"date": today, "open_price": old_price, "price": new_price, "close_price": new_price, "timestamp": now}
    if news_id:
        entry["news_id"] = news_id
    for collection in (db.investment_stocks, db.admin_stocks):
        await collection.update_one(
            {"stock_id": stock["stock_id"]},
            {
                "$set": {"current_price": new_price, "last_price_update": now},
                "$push": {"price_history": {"$each": [entry], "$slice": -30}},
            },
        )
    await db.stock_price_history.update_one(
        {"stock_id": stock["stock_id"], "date": today},
        {
            "$set": {"close_price": new_price, "last_update": now},
            "$max": {"high_price": new_price},
            "$min": {"low_price": new_price},
            "$setOnInsert": {
                "history_id": f"hist_{uuid.uuid4().hex[:12]}",
                "open_price": old_price,
                "created_at": now,
            },
        },
        upsert=True,
    )


async def run_price_session(db, session: str) -> bool:
    """Move every active stock once for this session; returns False if it already ran today."""
    today, task = today_ist(), f"stock_fluctuation_{session}"
    log_id = f"{task}:{today}"
    try:
        await db.scheduler_logs.insert_one({
            "_id": log_id,
            "log_id": log_id,
            "task": task,
            "date": today,
            "status": "running",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    except DuplicateKeyError:
        logger.info(f"Stock prices ({session}) already ran for {today}")
        return False
    try:
        stocks = await db.investment_stocks.find({"is_active": {"$ne": False}}, {"_id": 0}).to_list(None)
        for stock in stocks:
            # Volatility is per day, shared across the sessions
            swing = stock.get("volatility", 0.05) / len(SESSIONS)
            price = stock["current_price"] * (1 + random.uniform(-swing, swing))
            await record_price(db, stock, round(max(1.0, price), 2))
        result = {"status": "success", "details": {"session": session, "stocks_updated": len(stocks)}}
        logger.info(f"Stock prices ({session}): {len(stocks)} updated")
    except Exception as e:
        logger.exception(f"Stock prices ({session}) failed")
        result = {"status": "failed", "error": str(e)}
    await db.scheduler_logs.update_one({"_id": log_id}, {"$set": result})
    return True
