"""Validation for the questions attached to Teacher Repository resources."""
import math

from fastapi import HTTPException

from services.quest_marking import LETTERS

TYPES = {"mcq", "multi_select", "true_false", "value"}


def _number(value):
    try:
        number = float(str(value).strip())
    except ValueError:
        return None
    if isinstance(value, bool) or not math.isfinite(number):
        return None
    return int(number) if number.is_integer() else number


def _clean_question(raw, position: int) -> dict:
    def fail(message):
        raise HTTPException(status_code=400, detail=f"Question {position}: {message}")

    if not isinstance(raw, dict):
        fail("is not a valid question")
    text = str(raw.get("question_text") or "").strip()
    q_type = raw.get("question_type")
    options = raw.get("options") or []
    answer = raw.get("correct_answer")

    if not text:
        fail("add the question text")
    if q_type not in TYPES:
        fail("unknown question type")
    if not isinstance(options, list) or len(options) > 4 or not all(isinstance(o, str) for o in options):
        fail("use up to 4 options")

    def has_option(letter):
        index = LETTERS.index(letter) if letter in LETTERS else 4
        return index < len(options) and bool(options[index].strip())

    if q_type == "mcq" and not (isinstance(answer, str) and has_option(answer)):
        fail("choose a correct option that has text")
    if q_type == "multi_select":
        if not (isinstance(answer, list) and answer and all(isinstance(a, str) and has_option(a) for a in answer)):
            fail("choose the correct options; each needs text")
        answer = sorted(set(answer))
    if q_type == "true_false" and answer not in ("True", "False"):
        fail("choose True or False")
    if q_type == "value":
        answer = _number(answer)
        if answer is None:
            fail("enter a number as the correct answer")

    points = raw.get("points")
    if points in (None, "", 0):
        points = None
    else:
        points = _number(points)
        if points is None or points < 0:
            fail("points must be a positive number")

    return {
        "question_text": text,
        "question_type": q_type,
        "options": options if q_type in ("mcq", "multi_select") else [],
        "correct_answer": answer,
        "points": points,
        "image_url": raw.get("image_url") or None,
    }


def clean_questions(questions) -> list:
    if not isinstance(questions, list):
        raise HTTPException(status_code=400, detail="Questions must be a list")
    return [_clean_question(q, i) for i, q in enumerate(questions, start=1)]


def with_defaults(items: list) -> list:
    """Resources saved before questions and drafts existed are published, with no questions."""
    for item in items:
        item.setdefault("questions", [])
        item.setdefault("is_published", True)
    return items
