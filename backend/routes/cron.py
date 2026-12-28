"""Endpoints called by the platform scheduler (.emergent/crons.yml)."""
import hmac
import json
import os

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from services.stock_news import run_news_session
from services.stock_prices import SESSIONS, run_price_session

_db = None


def init_db(database):
    global _db
    _db = database


router = APIRouter(prefix="/cron", tags=["cron"])


async def run_market_session(db, session: str) -> None:
    if await run_price_session(db, session):
        await run_news_session(db, session)


@router.post("/stock-prices/{session}")
async def stock_prices_cron(session: str, request: Request, background: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    expected = f"Bearer {os.environ['WEBHOOK_CRON_SECRET']}"
    if not hmac.compare_digest(request.headers.get("Authorization", "").encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")
    if session not in SESSIONS:
        raise HTTPException(status_code=404, detail="Unknown session")
    try:
        envelope = await request.json()
    except json.JSONDecodeError:
        envelope = None
    if not isinstance(envelope, dict):
        raise HTTPException(status_code=400, detail="Invalid request body")
    # Each session is claimed once per day, so repeat deliveries are harmless
    background.add_task(run_market_session, _db, session)
    return {"accepted": True}
