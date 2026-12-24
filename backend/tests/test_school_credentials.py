"""GET /api/school/credentials: mapping, password visibility and school isolation."""
import hashlib
import os
import uuid

import pytest
import requests
from pymongo import MongoClient

API = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"
TAG = f"zq{uuid.uuid4().hex[:6]}"
OTHER = f"school_{TAG}"


def login_school(username, password):
    s = requests.Session()
    r = s.post(f"{API}/auth/school-login", json={"username": username, "password": password}, timeout=30)
    assert r.status_code == 200, r.text
    return s


@pytest.fixture(scope="module")
def ctx():
    client = MongoClient(os.environ["MONGO_URL"])
    db = client[os.environ["DB_NAME"]]
    db.schools.insert_one({"school_id": OTHER, "name": "Other QA", "username": TAG,
                           "password_hash": hashlib.sha256(b"other123").hexdigest()})
    school = login_school("springfield", "school123")
    base = {"student_grade": 2, "teacher_name": "Tara Rao", "teacher_email": f"{TAG}t@qa.test",
            "class_name": f"{TAG} 2A", "parent_name": "Pia Lalwani", "parent_email": f"{TAG}p@qa.test"}
    up = school.post(f"{API}/school/upload/unified", timeout=60, json={"data": [
        {**base, "student_name": f"Moti {TAG}"},
        {**base, "student_name": f"Custom {TAG}", "student_password": "Secret!99"},
    ]}).json()
    yield db, school, up
    ids = [u["user_id"] for u in db.users.find({"$or": [{"name": {"$regex": TAG}}, {"email": {"$regex": f"^{TAG}"}}]})]
    db.classrooms.delete_many({"teacher_id": {"$in": ids}})
    db.classroom_students.delete_many({"student_id": {"$in": ids}})
    db.parent_child_links.delete_many({"child_id": {"$in": ids}})
    db.wallet_accounts.delete_many({"user_id": {"$in": ids}})
    db.users.delete_many({"user_id": {"$in": ids}})
    db.schools.delete_one({"school_id": OTHER})
    client.close()


def rows(session):
    r = session.get(f"{API}/school/credentials", timeout=30)
    assert r.status_code == 200, r.text
    assert "password_hash" not in r.text
    return {s["name"]: s for s in r.json()["students"]}


def test_mapping_and_login(ctx):
    _, school, up = ctx
    assert not up["errors"] and all(c["user_id"] for c in up["credentials"])
    row = rows(school)[f"Moti {TAG}"]
    assert (row["login"], row["password"]) == (f"moti_{TAG}", "moti@123")
    assert (row["class_name"], row["teacher_name"], row["grade"]) == (f"{TAG} 2A", "Tara Rao", 2)
    parent = row["parents"][0]
    assert (parent["login"], parent["password"]) == (f"{TAG}p@qa.test", "pia@123")
    r = requests.post(f"{API}/auth/login", json={"identifier": row["login"], "password": row["password"]}, timeout=30)
    assert r.status_code == 200, r.text


def test_custom_password_hidden(ctx):
    row = rows(ctx[1])[f"Custom {TAG}"]
    assert row["password"] is None and row["password_status"] == "custom"


def test_changed_password_hidden(ctx):
    db, school, _ = ctx
    db.users.update_one({"email": f"{TAG}p@qa.test"}, {"$set": {"password_hash": hashlib.sha256(b"changed1").hexdigest()}})
    parent = rows(school)[f"Moti {TAG}"]["parents"][0]
    assert parent["password"] is None and parent["password_status"] == "custom"


def test_isolation(ctx):
    assert rows(login_school(TAG, "other123")) == {}
    assert requests.get(f"{API}/school/credentials", timeout=30).status_code in (401, 403)


def upload(school, **over):
    row = {"student_name": f"Rey {TAG}", "student_grade": 2, "teacher_name": "Tara Rao",
           "teacher_email": f"{TAG}t@qa.test", "class_name": f"{TAG} 2A",
           "parent_name": "Ria Lalwani", "parent_email": f"{TAG}r@qa.test", **over}
    r = school.post(f"{API}/school/upload/unified", json={"data": [row]}, timeout=60)
    assert r.status_code == 200, r.text
    return r.json()


def test_reupload_reuses_student_and_class(ctx):
    db, school, _ = ctx
    assert upload(school)["students_created"] == 1
    before = db.users.find_one({"name": f"Rey {TAG}"})
    again = upload(school, student_name=f"  rey   {TAG.upper()} ", class_name=f"{TAG} 2a", student_grade=3)
    assert not again["errors"]
    for key in ("students_created", "parents_created", "classrooms_created", "enrollments", "parent_links"):
        assert again[key] == 0, key
    assert again["credentials"] == []
    after = db.users.find_one({"user_id": before["user_id"]})
    assert after["grade"] == 3 and after["password_hash"] == before["password_hash"]


def test_same_name_other_parent_and_sibling_stay_separate(ctx):
    _, school, _ = ctx
    assert upload(school, parent_email=f"{TAG}x@qa.test")["students_created"] == 1
    assert upload(school, student_name=f"Sib {TAG}")["students_created"] == 1


def test_parent_error_creates_no_student(ctx):
    db, school, _ = ctx
    res = upload(school, student_name=f"Orphan {TAG}", parent_email=f"{TAG}t@qa.test")
    assert res["errors"] and res["students_created"] == 0
    assert db.users.count_documents({"name": f"Orphan {TAG}"}) == 0
    assert upload(school, student_name=f"Orphan {TAG}")["parent_links"] == 1
