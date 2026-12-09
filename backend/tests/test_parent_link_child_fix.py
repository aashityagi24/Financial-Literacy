"""
Tests for parent create/link-child session fix:
- link-child-by-username returns 400 (not 401) for wrong child credentials
- parent session is not broken by failed link attempts
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

class TestParentLinkChildFix:
    """Verify the 400 vs 401 fix for link-child-by-username"""

    def _get_parent_token(self, username, password):
        resp = requests.post(f"{BASE_URL}/api/auth/login", json={
            "identifier": username, "password": password
        })
        assert resp.status_code == 200, f"Parent login failed: {resp.text}"
        return resp.json().get("session_token")

    def test_wrong_child_credentials_returns_400_not_401(self):
        """Wrong child creds should return 400, NOT 401, so parent is not logged out"""
        token = self._get_parent_token("wallet_demo_parent", "testpass123")
        resp = requests.post(
            f"{BASE_URL}/api/parent/link-child-by-username",
            json={"username": "wallet_demo_child", "password": "WRONG_PASSWORD"},
            headers={"Authorization": f"Bearer {token}"}
        )
        assert resp.status_code == 400, f"Expected 400 for wrong child creds, got {resp.status_code}: {resp.text}"
        data = resp.json()
        assert "detail" in data
        assert "invalid" in data["detail"].lower() or "password" in data["detail"].lower()
        print(f"PASS: Wrong child credentials returns 400: {data['detail']}")

    def test_parent_session_still_valid_after_failed_link(self):
        """Parent session token remains valid after a failed link attempt"""
        token = self._get_parent_token("wallet_demo_parent", "testpass123")
        
        # Try wrong credentials
        requests.post(
            f"{BASE_URL}/api/parent/link-child-by-username",
            json={"username": "wallet_demo_child", "password": "WRONG_PASSWORD"},
            headers={"Authorization": f"Bearer {token}"}
        )
        
        # Parent session should still work
        me_resp = requests.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert me_resp.status_code == 200, f"Parent session broken after failed link: {me_resp.status_code}"
        data = me_resp.json()
        assert data.get("role") == "parent"
        print(f"PASS: Parent session valid after failed link. User: {data.get('email')}")

    def test_link_child_by_username_success(self):
        """nudge_parent links wallet_demo_child successfully"""
        token = self._get_parent_token("nudge_parent@test.com", "testpass123")
        
        resp = requests.post(
            f"{BASE_URL}/api/parent/link-child-by-username",
            json={"username": "wallet_demo_child", "password": "testpass123"},
            headers={"Authorization": f"Bearer {token}"}
        )
        # Either 200 (newly linked) or 400 (already linked) — both are OK; parent must NOT be logged out
        assert resp.status_code in [200, 400], f"Unexpected status: {resp.status_code}: {resp.text}"
        if resp.status_code == 200:
            data = resp.json()
            assert "child" in data
            print(f"PASS: Child linked successfully: {data['child']}")
        else:
            detail = resp.json().get("detail", "")
            assert "already linked" in detail.lower() or "invalid" in detail.lower()
            print(f"PASS: Child already linked (acceptable): {detail}")
        
        # Parent session still valid
        me_resp = requests.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert me_resp.status_code == 200
        print("PASS: Parent session still valid after link attempt")

    def test_create_child_no_email_success(self):
        """Parent can create a child (no email) without session being broken"""
        token = self._get_parent_token("wallet_demo_parent", "testpass123")
        
        # Try creating test child (may already exist)
        resp = requests.post(
            f"{BASE_URL}/api/parent/create-child",
            json={
                "name": "Test Kid E2E",
                "username": "testkid_e2e",
                "password": "kidpass123",
                "grade": 1
            },
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert resp.status_code in [200, 201, 400], f"Unexpected status: {resp.status_code}: {resp.text}"
        
        created_child_id = None
        if resp.status_code in [200, 201]:
            data = resp.json()
            print(f"PASS: Child created: {data}")
            # Try to get child id for cleanup
            created_child_id = data.get("child", {}).get("user_id") or data.get("user_id")
        else:
            detail = resp.json().get("detail", "")
            print(f"Child creation result (may already exist): {detail}")
        
        # Parent session still valid
        me_resp = requests.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert me_resp.status_code == 200
        print("PASS: Parent session valid after create child attempt")
        
        # Cleanup if we created the child
        if created_child_id:
            del_resp = requests.delete(
                f"{BASE_URL}/api/parent/unlink-child/{created_child_id}",
                headers={"Authorization": f"Bearer {token}"}
            )
            print(f"Cleanup unlink: {del_resp.status_code}")
