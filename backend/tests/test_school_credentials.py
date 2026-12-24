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
    up = school.post(f"{API}/school/upload/unified", timeout=60, json={"file_name": TAG, "data": [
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
    db.school_upload_batches.delete_many({"file_name": TAG})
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
    assert (row["login"], row["password"]) == (f"moti_{TAG}", "coinquest@123")
    assert (row["class_name"], row["teacher_name"], row["grade"]) == (f"{TAG} 2A", "Tara Rao", 2)
    parent = row["parents"][0]
    assert (parent["login"], parent["password"]) == (f"{TAG}p@qa.test", "coinquest@123")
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
    r = school.post(f"{API}/school/upload/unified", json={"file_name": TAG, "data": [row]}, timeout=60)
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


def latest(school):
    return school.get(f"{API}/school/uploads", timeout=30).json()["uploads"][0]


def test_delete_upload(ctx):
    db, school, _ = ctx
    d = {"teacher_email": f"{TAG}dt@qa.test", "parent_email": f"{TAG}dp@qa.test", "class_name": f"{TAG} D"}
    upload(school, student_name=f"Del One {TAG}", **d)
    first = latest(school)
    assert (first["students"], first["teachers"], first["parents"]) == (1, 1, 1)
    upload(school, student_name=f"Del Two {TAG}", **d)
    second = latest(school)
    assert (second["students"], second["teachers"], second["parents"]) == (1, 0, 0)

    url = f"{API}/school/uploads/{first['batch_id']}"
    other = login_school(TAG, "other123")
    assert other.delete(url, timeout=30).status_code == 404
    assert other.get(url + "/deletion-preview", timeout=30).status_code == 404
    assert other.get(f"{API}/school/uploads", timeout=30).json()["uploads"] == []
    assert requests.delete(url, timeout=30).status_code in (401, 403)

    child = db.users.find_one({"name": f"Del One {TAG}"})
    login = requests.post(f"{API}/auth/login", json={"identifier": child["username"], "password": "coinquest@123"}, timeout=30)
    assert login.status_code == 200
    preview = school.get(url + "/deletion-preview", timeout=30).json()
    assert preview["logged_in"] == 1 and preview["classrooms"] == 0
    assert school.delete(url, timeout=30).json() == preview
    assert (preview["students"], {k["role"] for k in preview["kept"]}) == (1, {"teacher", "parent"})
    for coll, key in (("users", "user_id"), ("user_sessions", "user_id"), ("wallet_accounts", "user_id"),
                      ("classroom_students", "student_id"), ("parent_child_links", "child_id")):
        assert db[coll].count_documents({key: child["user_id"]}) == 0, coll
    assert db.users.count_documents({"name": f"Del Two {TAG}"}) == 1

    school.delete(f"{API}/school/uploads/{second['batch_id']}", timeout=30)
    rest = school.delete(url, timeout=30).json()
    assert (rest["teachers"], rest["parents"], rest["classrooms"], rest["kept"]) == (1, 1, 1, [])
    assert db.users.count_documents({"email": {"$regex": f"^{TAG}d[tp]@"}}) == 0
    assert db.classrooms.count_documents({"name": f"{TAG} D"}) == 0
    assert school.delete(url, timeout=30).status_code == 404


def test_delete_upload_keeps_existing_accounts(ctx):
    db, school, _ = ctx
    upload(school, student_name=f"Late {TAG}", class_name=f"{TAG} New")
    res = school.delete(f"{API}/school/uploads/{latest(school)['batch_id']}", timeout=30).json()
    assert (res["students"], res["teachers"], res["parents"], res["classrooms"]) == (1, 0, 0, 1)
    assert db.users.count_documents({"email": {"$in": [f"{TAG}t@qa.test", f"{TAG}r@qa.test"]}}) == 2
    assert db.classrooms.count_documents({"name": f"{TAG} 2A"}) == 1


def test_earlier_name_based_password_still_listed(ctx):
    db, school, _ = ctx
    name = f"Rey {TAG}"
    db.users.update_many({"name": name}, {"$set": {"password_hash": hashlib.sha256(b"rey@123").hexdigest()}})
    assert rows(school)[name]["password"] == "rey@123"


def test_non_latin_name(ctx):
    _, school, _ = ctx
    res = upload(school, student_name=f"आशी {TAG}")
    cred = next(c for c in res["credentials"] if c["role"] == "student")
    assert cred["password"] == "coinquest@123"
    r = requests.post(f"{API}/auth/login", json={"identifier": cred["login"], "password": cred["password"]}, timeout=30)
    assert r.status_code == 200, r.text


def signin(identifier, password):
    r = requests.post(f"{API}/auth/login", json={"identifier": identifier, "password": password}, timeout=30)
    return r, {"Authorization": f"Bearer {r.json().get('session_token')}"}


@pytest.mark.parametrize("role", ["student", "parent"])
@pytest.mark.parametrize("custom", ["", "Given!77"])
def test_first_login_password_change(ctx, role, custom):
    _, school, _ = ctx
    tag = f"{TAG}{role[0]}{len(custom)}"
    res = upload(school, student_name=f"First {tag}", student_password=custom, parent_email=f"{tag}@qa.test")
    cred = next(c for c in res["credentials"] if c["role"] == role)
    r, h = signin(cred["login"], cred["password"])
    assert r.status_code == 200 and r.json()["user"]["must_change_password"] is True
    probe = f"{API}/wallet" if role == "student" else f"{API}/parent/dashboard"
    blocked = requests.get(probe, headers=h, timeout=30)
    assert blocked.status_code == 403 and "own password" in blocked.text
    me = requests.get(f"{API}/auth/me", headers=h, timeout=30)
    assert me.json()["must_change_password"] is True and "password_hash" not in me.json()

    def change(pw):
        return requests.put(f"{API}/auth/first-password", json={"new_password": pw}, headers=h, timeout=30)
    for bad in ("abc", "coinquest@123", cred["password"]):
        assert change(bad).status_code == 400
    assert change("MyOwn#55").status_code == 200
    assert change("Another#55").status_code == 400
    assert requests.get(probe, headers=h, timeout=30).status_code == 200
    assert signin(cred["login"], cred["password"])[0].status_code == 401
    r, _ = signin(cred["login"], "MyOwn#55")
    assert r.status_code == 200 and r.json()["user"]["must_change_password"] is False


def test_teacher_not_prompted(ctx):
    _, _, up = ctx
    cred = next(c for c in up["credentials"] if c["role"] == "teacher")
    r, _ = signin(cred["login"], cred["password"])
    assert r.status_code == 200 and r.json()["user"]["must_change_password"] is False
