"""小程序客户端契约冒烟：按 gongshi-miniprogram 真实调用链验证。

无法代替微信开发者工具 UI，但覆盖：
  厂码绑定 → 工人 identify → 报工选项/提交
  主任 login → 今日 fetchToday → 审核 → 成品确认
  Tab 权限语义（view/report/review）与 session 规则对齐检查（静态）

用法：
  python scripts/smoke_mp_client.py
  python scripts/smoke_mp_client.py http://127.0.0.1:8001/api/v1
"""
from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001/api/v1").rstrip("/")
TODAY = date.today().isoformat()
MP_ROOT = Path(r"E:\code\questionnaire\parent-bind-miniprogram\miniprogram\gongshi-miniprogram")
PASS = 0
FAIL = 0
ERRORS: list[str] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"[PASS] {name}" + (f" · {detail}" if detail else ""))
    else:
        FAIL += 1
        msg = f"[FAIL] {name}" + (f" · {detail}" if detail else "")
        print(msg)
        ERRORS.append(msg)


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


def biz_ok(status: int, payload: dict) -> bool:
    return status == 200 and isinstance(payload, dict) and payload.get("code") in (0, "0", None)


def data_of(payload: dict):
    return payload.get("data") if isinstance(payload, dict) and "data" in payload else payload


def static_mp_checks() -> None:
    print("\n=== 小程序源码契约 ===")
    check("小程序目录存在", MP_ROOT.is_dir(), str(MP_ROOT))
    if not MP_ROOT.is_dir():
        return

    config = (MP_ROOT / "utils" / "config.js").read_text(encoding="utf-8")
    api = (MP_ROOT / "utils" / "api.js").read_text(encoding="utf-8")
    cockpit = (MP_ROOT / "pages" / "cockpit" / "index.js").read_text(encoding="utf-8")
    review = (MP_ROOT / "pages" / "review" / "index.js").read_text(encoding="utf-8")
    tab = (MP_ROOT / "components" / "tab-bar" / "index.js").read_text(encoding="utf-8")
    session = (MP_ROOT / "utils" / "session.js").read_text(encoding="utf-8")

    check("config 指向本机 8001", "8001" in config and "api/v1" in config)
    check("api 有 fetchToday→/mp/today", "mp/today" in api and "fetchToday" in api)
    check("api 有 finishedConfirm", "finished-confirm" in api and "finishedConfirm" in api)
    check("今日页调用 fetchToday", "fetchToday" in cockpit and "cockpit" not in cockpit.split("fetchToday")[0][-40:])
    check("今日页未直接请求旧 /cockpit", "/production-progress/cockpit" not in cockpit)
    check("审核页可提交成品", "finishedConfirm" in review)
    check("Tab 有报工/审核/今日/我的", all(k in tab for k in ("报工", "审核", "今日", "我的")))
    check("Tab 按 canReview/canView 显隐", "canReview" in tab and "canView" in tab)
    check("权限码 production_progress:*", "production_progress:review" in session and "production_progress:report" in session)

    # 废弃路径残留（允许 api.js 里 deprecated 包装，但今日页不得用）
    deprecated_calls = len(re.findall(r"fetchProgress\s*\(", cockpit))
    check("今日页不调用 fetchProgress", deprecated_calls == 0, f"calls={deprecated_calls}")


def client_flow() -> None:
    print("\n=== 小程序调用链（HTTP 模拟） ===")
    # 厂码
    code, payload = _req("POST", "/auth/login", body={"username": "admin", "password": "admin123"})
    admin = data_of(payload) or {}
    admin_token = admin.get("access_token")
    check("平台登录（代管取厂码）", biz_ok(code, payload) and bool(admin_token))
    code, payload = _req(
        "GET",
        "/production-progress/mp/factory-code",
        token=admin_token,
        headers={"X-Operating-Tenant-Id": "1"},
    )
    factory_code = ((data_of(payload) or {}).get("factory_code") or "").strip()
    check("取厂码", bool(factory_code), factory_code)

    code, payload = _req("GET", f"/production-progress/mp/factory/{factory_code}")
    fac = data_of(payload) or {}
    tenant_id = int(fac.get("tenant_id") or 0)
    check("bindFactoryByCode", biz_ok(code, payload) and tenant_id > 0, f"tenant={tenant_id}")

    # 工人
    code, payload = _req(
        "POST",
        "/production-progress/mp/identify",
        body={"name": "王超", "code": "EMP-001", "tenant_id": tenant_id},
    )
    ident = data_of(payload) or {}
    worker_token = ident.get("access_token")
    person = ident.get("person") or {}
    check("identifyWorker", biz_ok(code, payload) and bool(worker_token), person.get("name"))

    code, payload = _req(
        "GET",
        f"/production-progress/shop-floor-reports?date_from={TODAY}&date_to={TODAY}",
        token=worker_token,
    )
    opts = data_of(payload) or {}
    check("listMyReports/options", biz_ok(code, payload), f"products={len(opts.get('product_options') or [])}")

    product = None
    products = opts.get("product_options") or []
    if products:
        p0 = products[0]
        product = p0 if isinstance(p0, str) else (p0.get("name") or p0.get("value"))
    process = "零件装配"
    code, payload = _req(
        "POST",
        "/production-progress/shop-floor-reports/batch",
        token=worker_token,
        body={
            "person_id": person.get("id"),
            "work_date": TODAY,
            "submitted_by": person.get("name") or "王超",
            "rows": [{"link_type": "product", "product": product or "底座总成 A", "process_name": process, "qty": 1, "hours": 0.5}],
        },
    )
    check("submitReportsBatch", biz_ok(code, payload), f"biz={payload.get('code')}")

    # 主任：今日 + 审 + 成品
    code, payload = _req("POST", "/auth/login", body={"username": "director", "password": "director123"})
    dlogin = data_of(payload) or {}
    dtoken = dlogin.get("access_token")
    check("主任 loginAdmin", biz_ok(code, payload) and bool(dtoken))

    code, payload = _req("GET", "/production-progress/mp/today", token=dtoken)
    today = data_of(payload) or {}
    check(
        "fetchToday",
        biz_ok(code, payload)
        and isinstance(today.get("pulse"), dict)
        and isinstance(today.get("todo"), dict)
        and isinstance(today.get("risk"), dict),
        f"todo={today.get('todo')}",
    )

    code, payload = _req("GET", "/production-progress/shop-floor-reports?status=pending", token=dtoken)
    items = (data_of(payload) or {}).get("items") or []
    check("审核待确认列表", biz_ok(code, payload), f"pending={len(items)}")
    if items:
        rid = items[0]["id"]
        code, payload = _req(
            "POST",
            f"/production-progress/shop-floor-reports/{rid}/review",
            token=dtoken,
            body={"action": "confirm", "reviewer": "车间主任"},
        )
        check("reviewReport", biz_ok(code, payload), rid)

    code, payload = _req(
        "POST",
        "/production-progress/shop-floor-reports/finished-confirm",
        token=dtoken,
        body={
            "work_date": TODAY,
            "product": product or "底座总成 A",
            "confirmed_qty": 1,
            "qualified_qty": 1,
            "suggested_qty": 1,
            "shift_name": "白班",
            "action": "confirm",
            "confirmed_by": "车间主任",
        },
    )
    check("finishedConfirm", biz_ok(code, payload), f"biz={payload.get('code')}")

    # 厂长：今日可读，无审
    code, payload = _req("POST", "/auth/login", body={"username": "boss", "password": "boss123"})
    btoken = (data_of(payload) or {}).get("access_token")
    check("厂长登录", biz_ok(code, payload) and bool(btoken))
    code, payload = _req("GET", "/production-progress/mp/today", token=btoken)
    check("厂长 fetchToday", biz_ok(code, payload))
    code, payload = _req(
        "POST",
        "/production-progress/shop-floor-reports/finished-confirm",
        token=btoken,
        body={
            "work_date": TODAY,
            "product": "X",
            "confirmed_qty": 1,
            "shift_name": "白班",
            "action": "confirm",
        },
    )
    denied = (code in (401, 403)) or (code == 200 and payload.get("code") not in (0, "0", None))
    check("厂长无成品确认权", denied, f"http={code} biz={payload.get('code')}")


def main() -> int:
    print(f"BASE={BASE} TODAY={TODAY}")
    static_mp_checks()
    client_flow()
    print("\n========")
    print(f"PASS={PASS} FAIL={FAIL}")
    for e in ERRORS:
        print(" ", e)
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
