"""工视手机端相关接口完整冒烟（需后端已启动，默认 8001）。"""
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
            payload = json.loads(raw) if raw else {}
            return resp.status, payload
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {"raw": raw}
        return e.code, payload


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


def biz_ok(http_status: int, payload: dict) -> bool:
    if http_status != 200 or not isinstance(payload, dict):
        return False
    # 统一信封：code==0 成功；兼容无 code 的裸 data
    if "code" in payload:
        return payload.get("code") in (0, "0", None)
    return True


def data_of(payload: dict):
    if isinstance(payload, dict) and "data" in payload:
        return payload.get("data")
    return payload


def main():
    print(f"BASE={BASE} TODAY={TODAY}\n")

    # 0) 管理员登录 + 取真实厂码（样板租户）
    code, payload = _req("POST", "/auth/login", body={"username": "admin", "password": "admin123"})
    login = data_of(payload) or {}
    admin_token = login.get("access_token")
    check("管理员登录", biz_ok(code, payload) and bool(admin_token), f"http={code} biz={payload.get('code')}")
    admin_headers = {"X-Operating-Tenant-Id": "1"}  # 样板客户全模块

    code, payload = _req(
        "GET",
        "/production-progress/mp/factory-code",
        token=admin_token,
        headers=admin_headers,
    )
    fac_admin = data_of(payload) or {}
    factory_code = (fac_admin.get("factory_code") or "").strip()
    check(
        "管理员取厂码",
        biz_ok(code, payload) and bool(factory_code),
        f"http={code} factory={factory_code}",
    )

    # 1) 厂码公开解析
    code, payload = _req("GET", f"/production-progress/mp/factory/{factory_code}")
    fac = data_of(payload) or {}
    check(
        "厂码解析",
        biz_ok(code, payload) and fac.get("tenant_id"),
        f"http={code} biz={payload.get('code')} tenant={fac.get('tenant_id')}",
    )
    tenant_id = int(fac.get("tenant_id") or 1)

    # 3) mp/today
    code, payload = _req(
        "GET",
        "/production-progress/mp/today",
        token=admin_token,
        headers=admin_headers,
    )
    today = data_of(payload) or {}
    check(
        "mp/today 结构",
        biz_ok(code, payload)
        and isinstance(today.get("pulse"), dict)
        and isinstance(today.get("todo"), dict)
        and isinstance(today.get("risk"), dict)
        and isinstance(today.get("lists"), dict),
        f"http={code} keys={list(today.keys()) if isinstance(today, dict) else today}",
    )
    check(
        "mp/today risk 字段",
        isinstance(today, dict)
        and all(k in (today.get("risk") or {}) for k in ("overdue", "near", "stalled")),
        str((today or {}).get("risk")),
    )
    check(
        "mp/today todo 字段",
        isinstance(today, dict)
        and all(k in (today.get("todo") or {}) for k in ("pending_reports", "finished_pending")),
        str((today or {}).get("todo")),
    )

    # 4) 工人识别（样板租户当前演示工：王超 / EMP-001）
    worker_name, worker_code = "王超", "EMP-001"
    code, payload = _req(
        "POST",
        "/production-progress/mp/identify",
        body={"name": worker_name, "code": worker_code, "tenant_id": tenant_id},
    )
    ident = data_of(payload) or {}
    worker_token = (ident or {}).get("access_token") if isinstance(ident, dict) else None
    person = (ident or {}).get("person") or {} if isinstance(ident, dict) else {}
    check(
        "工人 identify",
        biz_ok(code, payload) and bool(worker_token) and person.get("id"),
        f"http={code} biz={payload.get('code')} msg={payload.get('message')} person={person.get('id')} {person.get('name')}",
    )

    # 5) 报工选项 / 列表（工人）
    code, payload = _req(
        "GET",
        f"/production-progress/shop-floor-reports?date_from={TODAY}&date_to={TODAY}",
        token=worker_token,
    )
    opts = data_of(payload) or {}
    check(
        "工人读报工列表",
        biz_ok(code, payload),
        f"http={code} biz={payload.get('code')} items={len((opts or {}).get('items') or [])}",
    )
    products = opts.get("product_options") or []
    processes = opts.get("templates") or opts.get("process_options") or []
    product_name = None
    if products:
        p0 = products[0]
        product_name = p0 if isinstance(p0, str) else (p0.get("name") or p0.get("value"))
    process_name = None
    if processes:
        t0 = processes[0]
        process_name = t0.get("name") or t0.get("process_name") or t0.get("value") if isinstance(t0, dict) else str(t0)
    if not product_name:
        # 回落订单产品
        code2, payload2 = _req(
            "GET",
            "/production-progress/manage-cockpit",
            token=admin_token,
            headers=admin_headers,
        )
        manage = data_of(payload2) or {}
        orows = manage.get("orders") or []
        if orows:
            product_name = orows[0].get("product_name")
    if not process_name:
        process_name = "焊接"
    check("报工挂接产品/工序", bool(product_name and process_name), f"{product_name} / {process_name}")

    # 6) 工人提交一条报工
    if not worker_token or not person.get("id"):
        check("工人批量报工", False, "identify 失败，跳过提交")
        check("待审列表可见新报工", False, "跳过")
        check("管理员确认报工", False, "跳过")
    else:
        code, payload = _req(
            "POST",
            "/production-progress/shop-floor-reports/batch",
            token=worker_token,
            body={
                "person_id": person.get("id"),
                "work_date": TODAY,
                "submitted_by": person.get("name") or worker_name,
                "rows": [
                    {
                        "link_type": "product",
                        "product": product_name,
                        "process_name": process_name,
                        "qty": 3,
                        "hours": 1,
                    }
                ],
            },
        )
        batch = data_of(payload) or {}
        check(
            "工人批量报工",
            biz_ok(code, payload),
            f"http={code} biz={payload.get('code')} msg={payload.get('message')} data_type={type(batch).__name__}",
        )

        # 找到刚提交的 pending
        code, payload = _req(
            "GET",
            f"/production-progress/shop-floor-reports?status=pending&person_id={person.get('id')}",
            token=admin_token,
            headers=admin_headers,
        )
        pending_list = data_of(payload) or {}
        pending_items = (pending_list or {}).get("items") or []
        smoke_item = None
        for it in pending_items:
            if (it.get("product") or "") == product_name and float(it.get("qty") or 0) == 3:
                smoke_item = it
                break
        if not smoke_item and pending_items:
            smoke_item = pending_items[0]
        check(
            "待审列表可见新报工",
            biz_ok(code, payload) and bool(smoke_item),
            f"http={code} pending={len(pending_items)}",
        )

        # 7) 管理员审核确认
        if smoke_item:
            rid = smoke_item.get("id")
            code, payload = _req(
                "POST",
                f"/production-progress/shop-floor-reports/{rid}/review",
                token=admin_token,
                headers=admin_headers,
                body={"action": "confirm", "reviewer": "冒烟测试"},
            )
            check(
                "管理员确认报工",
                biz_ok(code, payload),
                f"http={code} biz={payload.get('code')} msg={payload.get('message')} id={rid}",
            )
        else:
            check("管理员确认报工", False, "无 pending 可确认")

    # 8) 再测 mp/today 待审数变化后仍可用
    code, payload = _req(
        "GET",
        "/production-progress/mp/today",
        token=admin_token,
        headers=admin_headers,
    )
    today2 = data_of(payload) or {}
    check(
        "mp/today 再次可取",
        biz_ok(code, payload) and isinstance(today2, dict) and "pulse" in today2,
        f"todo={(today2 or {}).get('todo')} risk={(today2 or {}).get('risk')}",
    )

    # 9) stats + 成品确认（若有建议班次）
    code, payload = _req(
        "GET",
        f"/production-progress/shop-floor-reports/stats?date_from={TODAY}&date_to={TODAY}",
        token=admin_token,
        headers=admin_headers,
    )
    stats = data_of(payload) or {}
    check(
        "日报 stats",
        biz_ok(code, payload) and isinstance(stats, dict) and "attendance" in stats,
        f"http={code}",
    )
    suggested = ((stats or {}).get("finished") or {}).get("suggested") or []
    cand = None
    for row in suggested:
        st = (row.get("status") or "").lower()
        sn = (row.get("shift_name") or "").strip()
        if st != "confirmed" and sn and sn not in ("—", "-", "无"):
            cand = row
            break
    if cand:
        code, payload = _req(
            "POST",
            "/production-progress/shop-floor-reports/finished-confirm",
            token=admin_token,
            headers=admin_headers,
            body={
                "work_date": cand.get("work_date") or TODAY,
                "product": cand.get("product"),
                "confirmed_qty": float(cand.get("suggested_qty") or 1) or 1,
                "qualified_qty": float(cand.get("suggested_qty") or 1) or 1,
                "suggested_qty": float(cand.get("suggested_qty") or 0),
                "shift_name": cand.get("shift_name"),
                "shift_family_id": cand.get("shift_family_id") or None,
                "action": "confirm",
                "confirmed_by": "冒烟测试",
            },
        )
        check(
            "成品确认",
            biz_ok(code, payload),
            f"http={code} biz={payload.get('code')} msg={payload.get('message')} product={cand.get('product')} shift={cand.get('shift_name')}",
        )
    else:
        # 主动造一条：用今日产品 + 任意班次名确认，验证接口可写
        code, payload = _req(
            "POST",
            "/production-progress/shop-floor-reports/finished-confirm",
            token=admin_token,
            headers=admin_headers,
            body={
                "work_date": TODAY,
                "product": product_name or "冒烟产品",
                "confirmed_qty": 2,
                "qualified_qty": 2,
                "suggested_qty": 2,
                "shift_name": "白班",
                "action": "confirm",
                "confirmed_by": "冒烟测试",
            },
        )
        check(
            "成品确认(主动登记)",
            biz_ok(code, payload),
            f"http={code} biz={payload.get('code')} msg={payload.get('message')}",
        )

    # 10) 工人访问 today
    if worker_token:
        code, payload = _req(
            "GET",
            "/production-progress/mp/today",
            token=worker_token,
        )
        check(
            "工人访问 mp/today 有明确结果",
            code in (200, 403, 401),
            f"http={code} biz={payload.get('code')}",
        )
    else:
        check("工人访问 mp/today 有明确结果", False, "无 worker token")

    # 11) 旧 cockpit 信息
    code, payload = _req(
        "GET",
        "/production-progress/cockpit",
        token=admin_token,
        headers=admin_headers,
    )
    print(f"[INFO] 旧 /cockpit http={code} biz={payload.get('code')}（手机今日已改用 /mp/today）")

    print("\n========")
    print(f"PASS={PASS} FAIL={FAIL}")
    if ERRORS:
        print("Failures:")
        for e in ERRORS:
            print(" ", e)
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
