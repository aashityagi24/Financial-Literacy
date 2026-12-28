"""Publishing stock news: moving prices, automatic daily stories, and the reason shown on a stock."""
import logging
import random
from datetime import datetime, timezone

from services.stock_prices import IST, record_price, today_ist

logger = logging.getLogger(__name__)

AUTO_SETTING = "stock_auto_news"
# Keeps repeating stories from pushing a price ever further from where it started
PRICE_BAND = 3


def story_effect(news: dict) -> float:
    """Signed price change of a story as a fraction; 0 when it moves nothing."""
    direction = {"positive": 1, "negative": -1}.get(news.get("impact_type"), 0)
    return direction * abs(news.get("impact_percent") or 0) / 100


async def affected_stocks(db, news: dict) -> list:
    """One stock, else one industry, else every stock."""
    query = {"is_active": {"$ne": False}}
    if news.get("stock_id"):
        query["stock_id"] = news["stock_id"]
    elif news.get("category_id"):
        query["category_id"] = news["category_id"]
    return await db.investment_stocks.find(query, {"_id": 0}).to_list(None)


async def publish_news(db, news: dict, stocks: list) -> None:
    effect = story_effect(news)
    for stock in stocks:
        price = round(max(1.0, stock["current_price"] * (1 + effect)), 2)
        await record_price(db, stock, price, news_id=news["news_id"])
    await db.stock_news.update_one(
        {"news_id": news["news_id"]},
        {"$set": {"is_applied": True, "applied_at": datetime.now(timezone.utc).isoformat()}},
    )


async def auto_news_enabled(db) -> bool:
    setting = await db.site_settings.find_one({"key": AUTO_SETTING}, {"_id": 0})
    return setting["enabled"] if setting else True


async def rotation_stories(db) -> list:
    """Saved stories that can run automatically: active, due, and with a price effect."""
    today = today_ist()
    stories = await db.stock_news.find(
        {"is_active": {"$ne": False}, "is_prediction": {"$ne": True}}, {"_id": 0}
    ).to_list(None)
    return [s for s in stories if story_effect(s) and (s.get("effective_date") or "") <= today]


def _in_band(news: dict, stocks: list) -> bool:
    if story_effect(news) > 0:
        return all(s["current_price"] < (s.get("base_price") or s["current_price"]) * PRICE_BAND for s in stocks)
    return all(s["current_price"] > (s.get("base_price") or s["current_price"]) / PRICE_BAND for s in stocks)


def _is_market_wide(news: dict) -> bool:
    return not news.get("stock_id") and not news.get("category_id")


async def _pick_story(db, published_today: list):
    """Never-published stories first, then the longest unused; no company twice in a day."""
    used_companies, market_used = set(), False
    for news in published_today:
        if _is_market_wide(news):
            market_used = True
        else:
            used_companies.update(s["stock_id"] for s in await affected_stocks(db, news))
    used_ids = {n["news_id"] for n in published_today}

    stories = await rotation_stories(db)
    random.shuffle(stories)
    stories.sort(key=lambda s: s.get("applied_at") or "")
    for news in stories:
        if news["news_id"] in used_ids or (_is_market_wide(news) and market_used):
            continue
        stocks = await affected_stocks(db, news)
        if not stocks or not _in_band(news, stocks):
            continue
        if not _is_market_wide(news) and used_companies & {s["stock_id"] for s in stocks}:
            continue
        return news, stocks
    return None


async def run_news_session(db, session: str) -> None:
    """Bring today's story count up to this session's share: two or three a day."""
    if not await auto_news_enabled(db):
        return
    third = random.Random(today_ist()).random() < 0.5
    target = {"opening": 1, "midday": 2, "closing": 3 if third else 2}[session]
    day_start = datetime.now(IST).replace(hour=0, minute=0, second=0, microsecond=0)
    since = day_start.astimezone(timezone.utc).isoformat()
    while True:
        published = await db.stock_news.find({"applied_at": {"$gte": since}}, {"_id": 0}).to_list(None)
        if len(published) >= target:
            return
        choice = await _pick_story(db, published)
        if not choice:
            logger.info(f"No stock story available ({session})")
            return
        await publish_news(db, *choice)
        logger.info(f"Published stock story {choice[0]['news_id']} ({session})")


async def add_today_stories(db, stocks: list) -> None:
    """Attach the stories behind today's price moves to each stock."""
    today = today_ist()
    moves = {
        s["stock_id"]: [h for h in s.get("price_history") or [] if h.get("news_id") and h.get("date") == today]
        for s in stocks
    }
    ids = list({h["news_id"] for entries in moves.values() for h in entries})
    found = await db.stock_news.find(
        {"news_id": {"$in": ids}, "is_active": {"$ne": False}},
        {"_id": 0, "news_id": 1, "title": 1, "description": 1, "content": 1},
    ).to_list(None)
    by_id = {n["news_id"]: n for n in found}
    for stock in stocks:
        stock["today_stories"] = [
            {
                "news_id": h["news_id"],
                "title": by_id[h["news_id"]]["title"],
                "description": by_id[h["news_id"]].get("description") or by_id[h["news_id"]].get("content") or "",
                "change_percent": round((h["price"] - h["open_price"]) / h["open_price"] * 100, 1),
            }
            for h in reversed(moves[stock["stock_id"]])
            if h["news_id"] in by_id
        ]
