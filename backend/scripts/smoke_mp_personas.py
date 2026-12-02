"""工视多角色冒烟：员工 / 班组长 / 车间主任 / 生产主管 / 厂长 / 平台代管。

需后端已启动（默认 8001），并已 seed 工视演示账号。
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from datetime import date

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001/api/v1").rstrip("/")
TODAY = date.today().isoformat()
PASS = 0
FAIL = 0
ERRORS: list[str] = []


def _req(method: str, path: str, *, token: str | None = None, body: dict | None = None, headers: dict | None = None):
    url = f"{BASE}{path}"
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    h = {"Content-Type": "application/json", "Accept": "application/json"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {"raw": raw}
        return e.code, payload


def biz_ok(http_status: int, payload: dict) -> bool:
    if http_status != 200 or not isinstance(payload, dict):
        return False
    if "code" in payload:
        return payload.get("code") in (0, "0", None)
    return True


def data_of(payload: dict):
    if isinstance(payload, dict) and "data" in payload:
        return payload.get("data")
    return payload


def check(name: str, cond: bool, detail: str = ""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"[PASS] {name}" + (f" · {detail}" if detail else ""))
    else:
        FAIL += 1
        msg = f"[FAIL] {name}" + (f" · {detail}" if detail else "")
        print(msg)
        ERRORS.append(msg)


def login(username: str, password: str):
    code, payload = _req("POST", "/auth/login", body={"username": username, "password": password})
    d = data_of(payload) or {}
    ok = biz_ok(code, payload) and bool(d.get("access_token"))
    return ok, d.get("access_token"), d.get("user") or {}, payload


def expect_access(label: str, token: str, path: str, *, allow: bool, method: str = "GET", body: dict | None = None, headers: dict | None = None):
    code, payload = _req(method, path, token=token, body=body, headers=headers)
    ok = biz_ok(code, payload)
    if allow:
        check(f"{label} 可访问 {method} {path}", ok, f"http={code} biz={payload.get('code')} msg={payload.get('message')}")
    else:
        # 业务拒绝常见：403 HTTP，或 200+非0 code（权限中间件）
        denied = (code in (401, 403)) or (code == 200 and not ok)
        check(
            f"{label} 不可访问 {method} {path}",
            denied,
            f"http={code} biz={payload.get('code')} msg={payload.get('message')}",
        )
    return code, payload


def main():
    print(f"BASE={BASE} TODAY={TODAY}\n")

    # —— 平台代管取厂码 ——
    ok, admin_token, admin_user, payload = login("admin", "admin123")
    check("平台老板登录", ok, f"tenant={admin_user.get('tenant_id')}")
    admin_headers = {"X-Operating-Tenant-Id": "1"}
    code, payload = _req(
        "GET",
        "/production-progress/mp/factory-code",
        token=admin_token,
        headers=admin_headers,
    )
    fac = data_of(payload) or {}
    factory_code = (fac.get("factory_code") or "").strip()
    check("代管取厂码", biz_ok(code, payload) and bool(factory_code), f"factory={factory_code}")

    code, payload = _req("GET", f"/production-progress/mp/factory/{factory_code}")
    tenant_id = int((data_of(payload) or {}).get("tenant_id") or 1)
    check("厂码解析", biz_ok(code, payload), f"tenant={tenant_id}")

    # —— 1) 现场员工（小程序工号）——
    print("\n=== 现场员工 王超/EMP-001 ===")
    code, payload = _req(
        "POST",
        "/production-progress/mp/identify",
        body={"name": "王超", "code": "EMP-001", "tenant_id": tenant_id},
    )
    ident = data_of(payload) or {}
    worker_token = (ident or {}).get("access_token")
    person = (ident or {}).get("person") or {}
    check("员工识别", biz_ok(code, payload) and bool(worker_token), f"{person.get('name')} {person.get('id')}")
    if worker_token:
        expect_access("员工", worker_token, f"/production-progress/shop-floor-reports?date_from={TODAY}&date_to={TODAY}", allow=True)
        # 提交报工
        code, payload = _req(
            "POST",
            "/production-progress/shop-floor-reports/batch",
            token=worker_token,
            body={
                "person_id": person.get("id"),
                "work_date": TODAY,
                "submitted_by": person.get("name") or "王超",
                "rows": [
                    {
                        "link_type": "product",
                        "product": "底座总成 A",
                        "process_name": "零件装配",
                        "qty": 1,
                        "hours": 0.5,
                    }
                ],
            },
        )
        check("员工可报工", biz_ok(code, payload), f"biz={payload.get('code')} msg={payload.get('message')}")
        expect_access(
            "员工",
            worker_token,
            "/production-progress/shop-floor-reports/sfr-x/review",
            allow=False,
            method="POST",
            body={"action": "confirm"},
        )
        # 工人 token 默认带 view，今日可读（产品：工人 Tab 可不展示，但接口有 view）
        expect_access("员工", worker_token, "/production-progress/mp/today", allow=True)

    # —— 2) 班组长 ——
    print("\n=== 班组长 leader ===")
    ok, token, user, payload = login("leader", "leader123")
    check("班组长登录", ok, f"name={user.get('display_name') or user.get('name')}")
    if token:
        expect_access("班组长", token, "/production-progress/mp/today", allow=True)
        expect_access(
            "班组长",
            token,
            "/production-progress/shop-floor-reports/batch",
            allow=True,
            method="POST",
            body={
                "person_id": "p2",
                "work_date": TODAY,
                "submitted_by": "班组长",
                "rows": [
                    {
                        "link_type": "product",
                        "product": "底座总成 A",
                        "process_name": "零件装配",
                        "qty": 1,
                        "hours": 0.5,
                    }
                ],
            },
        )
        # 抽一条 pending 试审（应失败）
        code, payload = _req(
            "GET",
            "/production-progress/shop-floor-reports?status=pending",
            token=token,
        )
        items = (data_of(payload) or {}).get("items") or []
        if items:
            rid = items[0].get("id")
            expect_access(
                "班组长",
                token,
                f"/production-progress/shop-floor-reports/{rid}/review",
                allow=False,
                method="POST",
                body={"action": "confirm", "reviewer": "班组长"},
            )
        else:
            print("[INFO] 班组长：无 pending，跳过拒审断言")

    # —— 3) 车间主任 ——
    print("\n=== 车间主任 director ===")
    ok, token, user, payload = login("director", "director123")
    check("车间主任登录", ok, f"name={user.get('display_name') or user.get('name')}")
    if token:
        expect_access("车间主任", token, "/production-progress/mp/today", allow=True)
        code, payload = _req(
            "GET",
            "/production-progress/shop-floor-reports?status=pending",
            token=token,
        )
        items = (data_of(payload) or {}).get("items") or []
        check("车间主任看待审列表", biz_ok(code, payload), f"pending={len(items)}")
        if items:
            rid = items[0].get("id")
            expect_access(
                "车间主任",
                token,
                f"/production-progress/shop-floor-reports/{rid}/review",
                allow=True,
                method="POST",
                body={"action": "confirm", "reviewer": "车间主任"},
            )
        expect_access(
            "车间主任",
            token,
            "/production-progress/shop-floor-reports/finished-confirm",
            allow=True,
            method="POST",
            body={
                "work_date": TODAY,
                "product": "底座总成 A",
                "confirmed_qty": 1,
                "qualified_qty": 1,
                "suggested_qty": 1,
                "shift_name": "白班",
                "action": "confirm",
                "confirmed_by": "车间主任",
            },
        )

    # —— 4) 生产主管 plant ——
    print("\n=== 生产主管 plant ===")
    ok, token, user, payload = login("plant", "plant123")
    check("生产主管登录", ok, f"name={user.get('display_name') or user.get('name')}")
    if token:
        expect_access("生产主管", token, "/production-progress/mp/today", allow=True)
        expect_access("生产主管", token, "/production-progress/manage-cockpit", allow=True)
        expect_access("生产主管", token, "/production-progress/exec-cockpit", allow=True)

    # —— 5) 厂长 boss ——
    print("\n=== 厂长 boss ===")
    ok, token, user, payload = login("boss", "boss123")
    check("厂长登录", ok, f"name={user.get('display_name') or user.get('name')}")
    if token:
        expect_access("厂长", token, "/production-progress/mp/today", allow=True)
        expect_access("厂长", token, "/production-progress/exec-cockpit", allow=True)
        expect_access(
            "厂长",
            token,
            "/production-progress/shop-floor-reports/batch",
            allow=False,
            method="POST",
            body={
                "person_id": "p1",
                "work_date": TODAY,
                "rows": [{"product": "X", "process_name": "Y", "qty": 1}],
            },
        )
        code, payload = _req(
            "GET",
            "/production-progress/shop-floor-reports?status=pending",
            token=token,
        )
        items = (data_of(payload) or {}).get("items") or []
        if items:
            rid = items[0].get("id")
            expect_access(
                "厂长",
                token,
                f"/production-progress/shop-floor-reports/{rid}/review",
                allow=False,
                method="POST",
                body={"action": "confirm", "reviewer": "厂长"},
            )
        else:
            # 无 pending 时用假 id 也会 403/404；仍验证无 review 权
            expect_access(
                "厂长",
                token,
                "/production-progress/shop-floor-reports/finished-confirm",
                allow=False,
                method="POST",
                body={
                    "work_date": TODAY,
                    "product": "底座总成 A",
                    "confirmed_qty": 1,
                    "shift_name": "白班",
                    "action": "confirm",
                },
            )

    # —— 6) 平台代管 ——
    print("\n=== 平台代管 admin ===")
    expect_access("平台代管", admin_token, "/production-progress/mp/today", allow=True, headers=admin_headers)
    expect_access("平台代管", admin_token, "/production-progress/manage-cockpit", allow=True, headers=admin_headers)

    print("\n========")
    print(f"PASS={PASS} FAIL={FAIL}")
    if ERRORS:
        print("Failures:")
        for e in ERRORS:
            print(" ", e)
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
