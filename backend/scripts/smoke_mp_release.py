"""工视手机端 · 上线发布门禁（一条龙）。

流程（对齐线上验收）：
  1. 健康检查
  2. 增量 seed（演示账号 / 角色权限）
  3. 主链路：厂码→识别→报工→审核→今日→成品（smoke_mp_today）
  4. 多角色矩阵：员工/班组长/主任/主管/厂长/代管（smoke_mp_personas）
  5. 小程序客户端契约：源码路径 + 调用链模拟（smoke_mp_client）
  6. PC 双舱可读（代管租户）

用法：
  cd backend
  python scripts/smoke_mp_release.py
  python scripts/smoke_mp_release.py http://127.0.0.1:8001/api/v1
  python scripts/smoke_mp_release.py --skip-seed
"""
from __future__ import annotations

import json
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent

args = [a for a in sys.argv[1:] if a]
SKIP_SEED = "--skip-seed" in args
BASE = "http://127.0.0.1:8001/api/v1"
for a in args:
    if a.startswith("http"):
        BASE = a.rstrip("/")
        break

STEPS: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    STEPS.append((name, ok, detail))
    tag = "PASS" if ok else "FAIL"
    print(f"[{tag}] {name}" + (f" · {detail}" if detail else ""))


def http_get(path: str, *, token: str | None = None, headers: dict | None = None):
    url = f"{BASE}{path}"
    h = {"Accept": "application/json"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {"raw": raw}
        return e.code, payload
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}


def http_post(path: str, body: dict):
    url = f"{BASE}{path}"
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {"raw": raw}
        return e.code, payload
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}


def biz_ok(status: int, payload: dict) -> bool:
    if status != 200 or not isinstance(payload, dict):
        return False
    if "code" in payload:
        return payload.get("code") in (0, "0", None)
    return True


def data_of(payload: dict):
    if isinstance(payload, dict) and "data" in payload:
        return payload.get("data")
    return payload


def run_py(script: str, *extra: str) -> int:
    cmd = [sys.executable, str(HERE / script), *extra]
    print(f"\n-------- {script} --------")
    print(" ".join(cmd))
    p = subprocess.run(cmd, cwd=str(BACKEND))
    return int(p.returncode)


def main() -> int:
    print("=" * 56)
    print("工视手机端 · 上线发布门禁")
    print(f"BASE={BASE}")
    print("=" * 56)

    # 1) 健康检查（优先 /public/health，失败再试根路径）
    status, payload = http_get("/public/health")
    if status == 0 or status >= 400:
        # 部分部署无 public/health：用登录探测存活
        status2, payload2 = http_post("/auth/login", {"username": "admin", "password": "admin123"})
        alive = biz_ok(status2, payload2) or status2 in (200, 401, 403)
        record("1. 后端存活", alive, f"health={status} login_probe={status2}")
        if not alive:
            print("\n后端不可达，门禁中止。请先 start-backend / start-all。")
            return 1
    else:
        record("1. 后端健康检查", True, f"http={status}")

    # 2) seed
    if SKIP_SEED:
        record("2. 增量 seed", True, "已跳过 --skip-seed")
    else:
        print("\n-------- seed.py --------")
        rc = subprocess.run([sys.executable, str(HERE / "seed.py")], cwd=str(BACKEND)).returncode
        record("2. 增量 seed", rc == 0, f"exit={rc}")
        if rc != 0:
            print("\nseed 失败，门禁中止。")
            return 1

    # 3) 主链路
    rc_today = run_py("smoke_mp_today.py", BASE)
    record("3. 主链路冒烟 smoke_mp_today", rc_today == 0, f"exit={rc_today}")

    # 4) 多角色
    rc_persona = run_py("smoke_mp_personas.py", BASE)
    record("4. 多角色矩阵 smoke_mp_personas", rc_persona == 0, f"exit={rc_persona}")

    # 5) 小程序客户端契约
    rc_mp = run_py("smoke_mp_client.py", BASE)
    record("5. 小程序契约 smoke_mp_client", rc_mp == 0, f"exit={rc_mp}")

    # 6) PC 双舱（代管）
    print("\n-------- PC 双舱可读 --------")
    st, login = http_post("/auth/login", {"username": "admin", "password": "admin123"})
    token = (data_of(login) or {}).get("access_token")
    hdr = {"X-Operating-Tenant-Id": "1"}
    if not token:
        record("6a. 代管登录", False, f"http={st}")
        manage_ok = exec_ok = False
    else:
        record("6a. 代管登录", True)
        st_m, p_m = http_get("/production-progress/manage-cockpit", token=token, headers=hdr)
        manage = data_of(p_m) or {}
        manage_ok = biz_ok(st_m, p_m) and isinstance(manage, dict) and "kpi" in manage
        record("6b. 生产驾驶舱", manage_ok, f"http={st_m} biz={p_m.get('code')}")

        st_e, p_e = http_get("/production-progress/exec-cockpit", token=token, headers=hdr)
        exec_data = data_of(p_e) or {}
        exec_ok = biz_ok(st_e, p_e) and isinstance(exec_data, dict)
        record("6c. 经营驾驶舱", exec_ok, f"http={st_e} biz={p_e.get('code')}")

    print("\n" + "=" * 56)
    print("门禁汇总")
    print("=" * 56)
    failed = [s for s in STEPS if not s[1]]
    for name, ok, detail in STEPS:
        print(f"  {'✓' if ok else '✗'} {name}" + (f"  ({detail})" if detail and not ok else ""))

    if failed:
        print(f"\n结果：FAIL（{len(failed)} 项未过）—— 禁止按已验收发布。")
        return 1

    print("\n结果：PASS —— 主链路 + 多角色 + 双舱门禁全部通过。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
