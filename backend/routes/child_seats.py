"""Parents buying room for one more child on their current plan."""
import hashlib
import hmac
import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request

from routes import subscriptions as plans
from services.child_seats import MAX_CHILDREN, prorated_price, seat_status

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/subscriptions/child-seats", tags=["child-seats"])


async def _parent_and_quote(request: Request):
    from services.auth import require_parent
    db = plans.get_db()
    parent = await require_parent(request)
    status = await seat_status(db, parent)
    if not status:
        return db, parent, {"has_plan": False}

    sub = status["subscription"]
    used, paid = len(status["child_ids"]), status["paid"]
    quote = {
        "has_plan": True, "paid": paid, "used": used, "max": MAX_CHILDREN,
        "can_link": used < paid, "can_buy": False,
        "subscription_id": sub["subscription_id"], "end_date": sub["end_date"],
    }
    if used >= paid and paid < MAX_CHILDREN and sub.get("duration") in plans.DURATION_MAP:
        pricing = await plans.get_plan_pricing(sub["plan_type"], sub["duration"])
        full_price = pricing["child_prices"][paid - 1]
        price, days_left = prorated_price(
            full_price, sub["end_date"], plans.DURATION_MAP[sub["duration"]]["days"]
        )
        quote.update(can_buy=True, child_number=paid + 1, full_price=full_price,
                     price=price, days_left=days_left)
    return db, parent, quote


@router.get("")
async def get_child_seats(request: Request):
    return (await _parent_and_quote(request))[2]


@router.post("/order")
async def create_child_seat_order(request: Request):
    db, parent, quote = await _parent_and_quote(request)
    if not quote.get("can_buy"):
        raise HTTPException(status_code=400, detail="There is no child to add to your plan right now")
    if not plans.razorpay_client:
        raise HTTPException(status_code=500, detail="Payment gateway not configured")

    order_key = f"seat_{uuid.uuid4().hex[:12]}"
    try:
        order = plans.razorpay_client.order.create({
            "amount": quote["price"] * 100,
            "currency": "INR",
            "receipt": order_key,
            "payment_capture": 1,
            "notes": {"subscription_id": quote["subscription_id"], "child_number": str(quote["child_number"])},
        })
    except Exception:
        logger.exception("Child seat order failed")
        raise HTTPException(status_code=500, detail="Payment order creation failed. Please try again.")

    await db.child_seat_orders.insert_one({
        "razorpay_order_id": order["id"],
        "subscription_id": quote["subscription_id"],
        "parent_id": parent["user_id"],
        "child_number": quote["child_number"],
        "amount": quote["price"],
        "payment_status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {
        "order_id": order["id"], "amount": quote["price"] * 100, "currency": "INR",
        "key_id": plans.RAZORPAY_KEY_ID,
    }


@router.post("/verify")
async def verify_child_seat_payment(payment: plans.VerifyPaymentRequest, request: Request):
    from services.auth import require_parent
    db = plans.get_db()
    parent = await require_parent(request)
    if not plans.razorpay_client:
        raise HTTPException(status_code=500, detail="Payment gateway not configured")

    expected = hmac.new(
        plans.RAZORPAY_KEY_SECRET.encode(),
        f"{payment.razorpay_order_id}|{payment.razorpay_payment_id}".encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected.encode(), payment.razorpay_signature.encode()):
        raise HTTPException(status_code=400, detail="Payment verification failed")

    query = {"razorpay_order_id": payment.razorpay_order_id, "parent_id": parent["user_id"]}
    order = await db.child_seat_orders.find_one(query, {"_id": 0})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Only the call that flips the order to completed adds the child, so repeats are harmless
    claimed = await db.child_seat_orders.update_one(
        {**query, "payment_status": "pending"},
        {"$set": {
            "payment_status": "completed",
            "razorpay_payment_id": payment.razorpay_payment_id,
            "paid_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    if claimed.modified_count:
        await db.subscriptions.update_one(
            {"subscription_id": order["subscription_id"]},
            {"$inc": {"num_children": 1, "amount": order["amount"]}},
        )
        try:
            from routes.notifications import notify_admins
            await notify_admins(
                "new_subscription",
                "Child added to a plan",
                f"{parent.get('name') or parent.get('email')} added child {order['child_number']} - Rs.{order['amount']}",
                related_id=order["subscription_id"],
            )
        except Exception:
            logger.exception("Admin notification failed")
    return {"message": "Child added to your plan"}
