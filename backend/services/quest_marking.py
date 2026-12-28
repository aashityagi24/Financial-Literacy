"""Marking quest answers and hiding answers from children."""

LETTERS = ["A", "B", "C", "D"]


def is_answer_correct(question: dict, user_answer) -> bool:
    q_type = question.get("question_type", "mcq")
    correct = question.get("correct_answer")
    options = question.get("options") or []

    if user_answer is None or user_answer == "" or user_answer == []:
        return False

    def option_text(letter):
        if letter in LETTERS and LETTERS.index(letter) < len(options):
            return options[LETTERS.index(letter)]
        return letter

    # The child submits option text; the quest stores letters
    if q_type == "mcq":
        return user_answer in (correct, option_text(correct))
    if q_type == "multi_select":
        correct = correct if isinstance(correct, list) else [correct]
        user_answer = user_answer if isinstance(user_answer, list) else [user_answer]
        return sorted(user_answer) in (sorted(option_text(c) for c in correct), sorted(correct))
    if q_type == "true_false":
        return str(user_answer).lower() == str(correct).lower()
    if q_type in ("value", "numeric"):
        try:
            return float(str(user_answer).strip()) == float(str(correct).strip())
        except ValueError:
            return str(user_answer).strip() == str(correct).strip()
    return user_answer == correct


def hide_answers(quests: list) -> None:
    for quest in quests:
        for question in quest.get("questions") or []:
            question.pop("correct_answer", None)
