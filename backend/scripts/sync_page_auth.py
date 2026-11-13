"""根据 frontend 导出的 page_auth.json 同步 BUTTON 菜单与权限码。

先在 frontend 执行: npm run export:auth
再在 backend 执行: python scripts/sync_page_auth.py

也可由 seed.py 在菜单同步后自动调用。
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from sqlalchemy import select

from app.core.database import async_session_factory, init_db
from app.models.system import SysMenu, SysPermission, SysRole, SysRoleMenu, SysRolePermission

PAGE_AUTH_JSON = _ROOT / "data" / "page_auth.json"


def _resource_action(code: str) -> tuple[str, str]:
    parts = code.split(":")
    if len(parts) == 1:
        return parts[0], "execute"
    return parts[0], parts[-1]


async def _ensure_permission(session, code: str, name: str) -> SysPermission:
    row = (await session.execute(select(SysPermission).where(SysPermission.code == code))).scalar_one_or_none()
    resource, action = _resource_action(code)
    if row is None:
        row = SysPermission(code=code, name=name, resource=resource, action=action)
        session.add(row)
        await session.flush()
    else:
        row.name = name
        row.resource = resource
        row.action = action
    return row


async def _upsert_button(
    session,
    *,
    parent_id: int,
    name: str,
    sort: int,
    permission_code: str,
) -> SysMenu:
    existing = (
        await session.execute(
            select(SysMenu).where(
                SysMenu.parent_id == parent_id,
                SysMenu.type == "BUTTON",
                SysMenu.permission_code == permission_code,
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        existing = SysMenu(
            parent_id=parent_id,
            name=name,
            type="BUTTON",
            sort=sort,
            visible=False,
            permission_code=permission_code,
        )
        session.add(existing)
        await session.flush()
    else:
        existing.name = name
        existing.sort = sort
        existing.visible = False
        existing.is_deleted = False
        existing.type = "BUTTON"
    return existing


async def _sync_nodes(
    session,
    *,
    page_path: str,
    parent_id: int,
    nodes: list[dict],
    keep_codes: set[str],
) -> list[int]:
    menu_ids: list[int] = []
    for idx, node in enumerate(nodes, start=1):
        name = node["name"]
        key = node["key"]
        children = node.get("children") or []
        code = node.get("code")
        if children:
            group_code = f"group:{page_path}:{key}"
            keep_codes.add(group_code)
            group = await _upsert_button(
                session,
                parent_id=parent_id,
                name=name,
                sort=idx,
                permission_code=group_code,
            )
            menu_ids.append(group.id)  # type: ignore[arg-type]
            menu_ids.extend(
                await _sync_nodes(
                    session,
                    page_path=page_path,
                    parent_id=group.id,  # type: ignore[arg-type]
                    nodes=children,
                    keep_codes=keep_codes,
                )
            )
        else:
            if not code:
                continue
            keep_codes.add(code)
            await _ensure_permission(session, code, name)
            btn = await _upsert_button(
                session,
                parent_id=parent_id,
                name=name,
                sort=idx,
                permission_code=code,
            )
            menu_ids.append(btn.id)  # type: ignore[arg-type]
    return menu_ids


async def _collect_button_descendants(session, root_id: int) -> list[SysMenu]:
    result = await session.execute(
        select(SysMenu).where(SysMenu.is_deleted.is_(False), SysMenu.type == "BUTTON")
    )
    all_buttons = list(result.scalars().all())
    by_parent: dict[int | None, list[SysMenu]] = {}
    for m in all_buttons:
        by_parent.setdefault(m.parent_id, []).append(m)

    collected: list[SysMenu] = []

    def walk(pid: int) -> None:
        for child in by_parent.get(pid, []):
            collected.append(child)
            if child.id is not None:
                walk(child.id)

    walk(root_id)
    return collected


async def sync_page_auth(session, json_path: Path = PAGE_AUTH_JSON) -> None:
    if not json_path.exists():
        print(f"[skip] 未找到 {json_path}，请先在 frontend 执行 npm run export:auth")
        return

    payload = json.loads(json_path.read_text(encoding="utf-8"))
    pages = payload.get("pages") or []

    admin_role = (
        await session.execute(select(SysRole).where(SysRole.code == "admin", SysRole.is_deleted.is_(False)))
    ).scalar_one_or_none()

    synced_menu_ids: list[int] = []
    all_perm_codes: set[str] = set()

    for page in pages:
        path = page["path"]
        menu = (
            await session.execute(
                select(SysMenu).where(
                    SysMenu.path == path,
                    SysMenu.type == "MENU",
                    SysMenu.is_deleted.is_(False),
                )
            )
        ).scalar_one_or_none()
        if menu is None:
            print(f"[warn] 未找到菜单 path={path}，跳过（请先有 MENU）")
            continue

        keep_codes: set[str] = set()
        ids = await _sync_nodes(
            session,
            page_path=path,
            parent_id=menu.id,  # type: ignore[arg-type]
            nodes=page.get("buttons") or [],
            keep_codes=keep_codes,
        )
        synced_menu_ids.extend(ids)
        all_perm_codes.update(c for c in keep_codes if not c.startswith("group:"))

        # 清理该页下已不在声明中的 BUTTON
        for old in await _collect_button_descendants(session, menu.id):  # type: ignore[arg-type]
            code = old.permission_code or ""
            if code not in keep_codes:
                old.is_deleted = True

        print(f"[ok] {page.get('name')} ({path}) buttons={len(keep_codes)}")

    if admin_role is not None:
        for mid in synced_menu_ids:
            linked = (
                await session.execute(
                    select(SysRoleMenu).where(
                        SysRoleMenu.role_id == admin_role.id,
                        SysRoleMenu.menu_id == mid,
                    )
                )
            ).scalar_one_or_none()
            if linked is None:
                session.add(SysRoleMenu(role_id=admin_role.id, menu_id=mid))

        for code in sorted(all_perm_codes):
            perm = (
                await session.execute(select(SysPermission).where(SysPermission.code == code))
            ).scalar_one_or_none()
            if perm is None:
                continue
            linked = (
                await session.execute(
                    select(SysRolePermission).where(
                        SysRolePermission.role_id == admin_role.id,
                        SysRolePermission.permission_id == perm.id,
                    )
                )
            ).scalar_one_or_none()
            if linked is None:
                session.add(SysRolePermission(role_id=admin_role.id, permission_id=perm.id))


async def main() -> None:
    await init_db()
    async with async_session_factory() as session:
        await sync_page_auth(session)
        await session.commit()
        print("page auth sync done")


if __name__ == "__main__":
    asyncio.run(main())
