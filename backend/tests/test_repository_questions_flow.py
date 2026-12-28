"""
Tests for review request:
- Repository questions (4 types) create/validation/update
- is_published default/update/legacy
- Authorization matrix
- Teacher never sees Draft, never sees correct_answer leak via child endpoints
- Value marking variants (14, 14.0, ' 14 ', 0, string stored)
- Teacher responses is_correct for value and MCQ
"""
import os
import uuid
import pytest
import requests

BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or
            open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].splitlines()[0]
            ).rstrip("/")
API = f"{BASE_URL}/api"

ADMIN = {"email": "admin@learnersplanet.com", "password": "finlit@2026"}
TEACHER = {"identifier": "test_teacher_1", "password": "testpassword"}
CHILD = {"identifier": "classmate_g3", "password": "testpass123"}
PARENT = {"identifier": "wallet_demo_parent", "password": "testpass123"}


# ---------- Helpers ----------

def _session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def login_admin():
    s = _session()
    r = s.post(f"{API}/auth/admin-login", json=ADMIN)
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    return s


def login_role(creds):
    s = _session()
    r = s.post(f"{API}/auth/login", json=creds)
    assert r.status_code == 200, f"login failed {creds}: {r.status_code} {r.text}"
    return s


# ---------- Shared fixtures ----------

_original_access = {}
_created_items = []


@pytest.fixture(scope="module")
def admin_session():
    s = login_admin()
    # Save current access settings, force 'all' for test
    r = s.get(f"{API}/admin/repository/access-settings")
    assert r.status_code == 200
    _original_access.update(r.json())
    s.put(f"{API}/admin/repository/access-settings",
          json={"visibility": "all", "allowed_schools": []})
    yield s
    # Delete created items
    for item_id in _created_items:
        try:
            s.delete(f"{API}/admin/repository/{item_id}")
        except Exception:
            pass
    # Restore
    try:
        s.put(f"{API}/admin/repository/access-settings",
              json={"visibility": _original_access.get("visibility", "all"),
                    "allowed_schools": _original_access.get("allowed_schools", [])})
    except Exception:
        pass


@pytest.fixture(scope="module")
def teacher_session():
    return login_role(TEACHER)


@pytest.fixture(scope="module")
def child_session():
    return login_role(CHILD)


@pytest.fixture(scope="module")
def parent_session():
    return login_role(PARENT)


@pytest.fixture(scope="module")
def topic_ids(admin_session):
    r = admin_session.get(f"{API}/admin/repository")
    assert r.status_code == 200
    topics = r.json().get("topics", [])
    assert topics, "No topics available"
    topic_id = topics[0]["topic_id"]
    subs = admin_session.get(f"{API}/admin/repository/subtopics/{topic_id}").json()["subtopics"]
    sub_id = subs[0]["topic_id"] if subs else topic_id
    return topic_id, sub_id


def _base_item(topic_id, sub_id, **overrides):
    item = {
        "title": f"TEST_repo_{uuid.uuid4().hex[:6]}",
        "description": "TEST description",
        "file_url": "/api/uploads/repository/test.png",
        "file_type": "image",
        "topic_id": topic_id,
        "subtopic_id": sub_id,
        "min_grade": 1,
        "max_grade": 8,
    }
    item.update(overrides)
    return item


# ---------- Tests ----------

class TestRepositoryCreateQuestions:
    def test_create_with_all_question_types(self, admin_session, topic_ids):
        topic_id, sub_id = topic_ids
        questions = [
            {"question_text": "Pick one", "question_type": "mcq",
             "options": ["A1", "B1", "C1", "D1"], "correct_answer": "B", "points": 5},
            {"question_text": "Pick many", "question_type": "multi_select",
             "options": ["x", "y", "z"], "correct_answer": ["A", "C"], "points": 10},
            {"question_text": "Is sky blue?", "question_type": "true_false",
             "options": [], "correct_answer": "True"},
            {"question_text": "5+9?", "question_type": "value",
             "options": [], "correct_answer": "14", "points": 7},
        ]
        payload = _base_item(topic_id, sub_id, questions=questions)
        r = admin_session.post(f"{API}/admin/repository", json=payload)
        assert r.status_code == 200, r.text
        item = r.json()["item"]
        _created_items.append(item["item_id"])
        qs = item["questions"]
        assert len(qs) == 4
        # Value stored as number
        assert qs[3]["correct_answer"] == 14 and isinstance(qs[3]["correct_answer"], int)
        # multi_select sorted
        assert qs[1]["correct_answer"] == ["A", "C"]
        # is_published defaults to False
        assert item["is_published"] is False

    def test_invalid_bad_type(self, admin_session, topic_ids):
        topic_id, sub_id = topic_ids
        payload = _base_item(topic_id, sub_id, questions=[
            {"question_text": "q", "question_type": "fake", "options": [], "correct_answer": "x"}
        ])
        r = admin_session.post(f"{API}/admin/repository", json=payload)
        assert r.status_code == 400

    def test_invalid_too_many_options(self, admin_session, topic_ids):
        topic_id, sub_id = topic_ids
        payload = _base_item(topic_id, sub_id, questions=[
            {"question_text": "q", "question_type": "mcq",
             "options": ["a", "b", "c", "d", "e"], "correct_answer": "A"}
        ])
        r = admin_session.post(f"{API}/admin/repository", json=payload)
        assert r.status_code == 400

    def test_invalid_mcq_letter_empty(self, admin_session, topic_ids):
        topic_id, sub_id = topic_ids
        payload = _base_item(topic_id, sub_id, questions=[
            {"question_text": "q", "question_type": "mcq",
             "options": ["a", "", "c"], "correct_answer": "B"}
        ])
        r = admin_session.post(f"{API}/admin/repository", json=payload)
        assert r.status_code == 400

    def test_invalid_value_non_numeric(self, admin_session, topic_ids):
        topic_id, sub_id = topic_ids
        payload = _base_item(topic_id, sub_id, questions=[
            {"question_text": "q", "question_type": "value",
             "options": [], "correct_answer": "abc"}
        ])
        r = admin_session.post(f"{API}/admin/repository", json=payload)
        assert r.status_code == 400


class TestRepositoryUpdatePublish:
    def test_put_updates_questions_and_publish(self, admin_session, topic_ids):
        topic_id, sub_id = topic_ids
        r = admin_session.post(f"{API}/admin/repository",
                               json=_base_item(topic_id, sub_id))
        assert r.status_code == 200
        item_id = r.json()["item"]["item_id"]
        _created_items.append(item_id)

        r = admin_session.put(f"{API}/admin/repository/{item_id}", json={
            "questions": [{"question_text": "upd", "question_type": "true_false",
                           "options": [], "correct_answer": "False"}],
            "is_published": True,
        })
        assert r.status_code == 200

        got = admin_session.get(f"{API}/admin/repository").json()["items"]
        rec = next(i for i in got if i["item_id"] == item_id)
        assert rec["is_published"] is True
        assert len(rec["questions"]) == 1
        assert rec["questions"][0]["correct_answer"] == "False"

    def test_put_untouched_fields_stay(self, admin_session, topic_ids):
        topic_id, sub_id = topic_ids
        r = admin_session.post(f"{API}/admin/repository", json=_base_item(
            topic_id, sub_id, is_published=True, questions=[
                {"question_text": "q", "question_type": "value",
                 "options": [], "correct_answer": "3"}
            ]))
        assert r.status_code == 200
        item_id = r.json()["item"]["item_id"]
        _created_items.append(item_id)
        # Update only title
        admin_session.put(f"{API}/admin/repository/{item_id}", json={"title": "TEST_renamed"})
        got = admin_session.get(f"{API}/admin/repository").json()["items"]
        rec = next(i for i in got if i["item_id"] == item_id)
        assert rec["title"] == "TEST_renamed"
        assert rec["is_published"] is True
        assert len(rec["questions"]) == 1


class TestLegacyDocument:
    def test_legacy_without_fields_has_defaults(self, admin_session, topic_ids):
        """Insert a legacy doc directly via admin endpoint without questions/is_published."""
        topic_id, sub_id = topic_ids
        # Admin POST always sets is_published based on request, so insert directly via a
        # minimal payload (no questions, no is_published) and check what admin GET returns
        # for existing legacy records. Since POST sets is_published=False by default, we
        # cannot create a legacy doc via API. Instead check that with_defaults applies when
        # listing: at least verify shape of any existing legacy doc, OR create one and manually
        # unset via update (not possible). We test only by code path: ensure any item in GET
        # has questions key (list) and is_published key (bool).
        items = admin_session.get(f"{API}/admin/repository").json()["items"]
        for item in items:
            assert "questions" in item and isinstance(item["questions"], list)
            assert "is_published" in item and isinstance(item["is_published"], bool)


class TestAuthorizationMatrix:
    def test_child_blocked_admin(self, child_session):
        r = child_session.get(f"{API}/admin/repository")
        assert r.status_code in (401, 403)

    def test_parent_blocked_admin(self, parent_session):
        r = parent_session.get(f"{API}/admin/repository")
        assert r.status_code in (401, 403)

    def test_anon_blocked_admin(self):
        r = requests.get(f"{API}/admin/repository")
        assert r.status_code in (401, 403)

    def test_child_blocked_teacher_repo(self, child_session):
        r = child_session.get(f"{API}/teacher/repository")
        assert r.status_code in (401, 403)

    def test_parent_blocked_teacher_repo(self, parent_session):
        r = parent_session.get(f"{API}/teacher/repository")
        assert r.status_code in (401, 403)

    def test_teacher_blocked_from_admin(self, teacher_session):
        r = teacher_session.get(f"{API}/admin/repository")
        assert r.status_code in (401, 403)

    def test_teacher_post_admin_blocked(self, teacher_session, topic_ids):
        topic_id, sub_id = topic_ids
        r = teacher_session.post(f"{API}/admin/repository",
                                 json=_base_item(topic_id, sub_id))
        assert r.status_code in (401, 403)


class TestTeacherNeverSeesDrafts:
    def test_teacher_only_published(self, admin_session, teacher_session, topic_ids):
        topic_id, sub_id = topic_ids
        # Create a draft
        r = admin_session.post(f"{API}/admin/repository",
                               json=_base_item(topic_id, sub_id, title="TEST_draft_hide"))
        assert r.status_code == 200
        draft_id = r.json()["item"]["item_id"]
        _created_items.append(draft_id)

        # Create a published
        r = admin_session.post(f"{API}/admin/repository",
                               json=_base_item(topic_id, sub_id, title="TEST_pub_show",
                                               is_published=True))
        assert r.status_code == 200
        pub_id = r.json()["item"]["item_id"]
        _created_items.append(pub_id)

        # Teacher listing across filters
        for params in [{}, {"file_type": "image"}, {"grade": 3},
                       {"topic_id": topic_id}, {"subtopic_id": sub_id},
                       {"search": "TEST"}]:
            r = teacher_session.get(f"{API}/teacher/repository", params=params)
            assert r.status_code == 200
            ids = [i["item_id"] for i in r.json().get("items", [])]
            assert draft_id not in ids, f"Draft leaked in filter {params}"
            # correct_answer must not be leaked even for admin/teacher? Spec allows teachers.
        # Teacher does see the published one with questions preserving correct_answer
        r = teacher_session.get(f"{API}/teacher/repository", params={"search": "TEST_pub_show"})
        assert pub_id in [i["item_id"] for i in r.json()["items"]]


class TestChildEndpointsHideAnswers:
    def test_quests_new_no_correct_answer(self, child_session):
        r = child_session.get(f"{API}/child/quests-new")
        assert r.status_code == 200
        import json
        blob = json.dumps(r.json())
        assert '"correct_answer"' not in blob, "correct_answer leaked to child"

    def test_quests_endpoint_no_correct_answer(self, child_session):
        # Try /api/child/quests if exists
        r = child_session.get(f"{API}/child/quests")
        if r.status_code == 200:
            import json
            assert '"correct_answer"' not in json.dumps(r.json())


class TestValueMarkingEndToEnd:
    """Create a teacher quest with value question, child submits various answer formats."""

    def test_value_variants_marked_correct(self, teacher_session, child_session):
        # Find teacher's classroom
        r = teacher_session.get(f"{API}/teacher/classrooms")
        data = r.json()
        classrooms = data if isinstance(data, list) else data.get("classrooms", [])
        assert classrooms, "No classrooms for teacher"
        classroom_id = classrooms[0].get("classroom_id") or classrooms[0].get("id")

        # Create quest with three value questions
        questions = [
            {"question_id": f"q_{uuid.uuid4().hex[:6]}", "question_text": "A?",
             "question_type": "value", "options": [], "correct_answer": 14, "points": 5},
            {"question_id": f"q_{uuid.uuid4().hex[:6]}", "question_text": "B?",
             "question_type": "value", "options": [], "correct_answer": "14", "points": 5},
            {"question_id": f"q_{uuid.uuid4().hex[:6]}", "question_text": "Zero?",
             "question_type": "value", "options": [], "correct_answer": 0, "points": 5},
        ]
        quest_payload = {
            "title": f"TEST_quest_value_{uuid.uuid4().hex[:6]}",
            "description": "value test",
            "classroom_id": classroom_id,
            "questions": questions,
            "total_points": 15,
        }
        r = teacher_session.post(f"{API}/teacher/quests", json=quest_payload)
        assert r.status_code in (200, 201), r.text
        body = r.json()
        quest_id = body.get("quest_id") or body.get("quest", {}).get("quest_id")
        assert quest_id

        # Fetch quest to get server-assigned question_ids
        r = child_session.get(f"{API}/child/quests-new")
        assert r.status_code == 200
        data = r.json()
        candidates = []
        if isinstance(data, list):
            candidates = data
        elif isinstance(data, dict):
            for v in data.values():
                if isinstance(v, list):
                    candidates.extend(v)
        found = next((q for q in candidates if q.get("quest_id") == quest_id), None)
        assert found, f"Quest {quest_id} not visible to child"
        q_ids = [q["question_id"] for q in found.get("questions", [])]
        assert len(q_ids) == 3

        # Submit with variants (first=14.0, second=' 14 ', third='0')
        answers = {q_ids[0]: "14.0", q_ids[1]: " 14 ", q_ids[2]: "0"}
        r = child_session.post(f"{API}/child/quests/{quest_id}/submit",
                               json={"answers": answers})
        assert r.status_code == 200, r.text
        res = r.json()
        assert res["score"] == 15, f"Expected 15, got {res.get('score')}: {res}"
        assert "results" in res
        for qr in res["results"]:
            assert qr["is_correct"] is True
            # correct_answer present in results
            assert "correct_answer" in qr

        # Teacher responses view
        r = teacher_session.get(f"{API}/teacher/quests/{quest_id}/responses")
        assert r.status_code == 200, r.text
        responses = r.json().get("responses", [])
        assert responses
        for qd in responses[0]["question_details"]:
            assert qd["is_correct"] is True

        # Cleanup quest
        teacher_session.delete(f"{API}/teacher/quests/{quest_id}")


class TestValueMarkingWrong:
    def test_wrong_value_marked_wrong(self, teacher_session, child_session):
        r = teacher_session.get(f"{API}/teacher/classrooms")
        data = r.json()
        classrooms = data if isinstance(data, list) else data.get("classrooms", [])
        classroom_id = classrooms[0].get("classroom_id") or classrooms[0].get("id")
        qid = f"q_{uuid.uuid4().hex[:6]}"
        questions = [{"question_id": qid, "question_text": "What?",
                      "question_type": "value", "options": [],
                      "correct_answer": 42, "points": 5}]
        payload = {"title": f"TEST_wrong_{uuid.uuid4().hex[:6]}",
                   "description": "x", "classroom_id": classroom_id,
                   "questions": questions, "total_points": 5}
        r = teacher_session.post(f"{API}/teacher/quests", json=payload)
        assert r.status_code in (200, 201)
        quest_id = r.json().get("quest_id") or r.json().get("quest", {}).get("quest_id")
        # Fetch real question_id
        r = child_session.get(f"{API}/child/quests-new")
        found = None
        for v in (r.json().values() if isinstance(r.json(), dict) else [r.json()]):
            if isinstance(v, list):
                for qu in v:
                    if qu.get("quest_id") == quest_id:
                        found = qu
                        break
        assert found
        real_qid = found["questions"][0]["question_id"]
        r = child_session.post(f"{API}/child/quests/{quest_id}/submit",
                               json={"answers": {real_qid: "99"}})
        assert r.status_code == 200
        res = r.json()
        assert res["score"] == 0
        assert res["results"][0]["is_correct"] is False
        assert res["results"][0]["correct_answer"] == 42
        assert res["results"][0]["user_answer"] == "99"
        teacher_session.delete(f"{API}/teacher/quests/{quest_id}")
