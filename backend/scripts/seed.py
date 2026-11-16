"""初始化种子数据：管理员、角色、菜单、权限、示例驾驶舱。"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

# 允许在 backend 目录下直接 `python scripts/seed.py`
_ROOT = Path(__file__).resolve().parents[1]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import async_session_factory, init_db
from app.core.security import hash_password
from app.models.dashboard import Dashboard, DashboardLayout, DashboardWidget, WidgetDefinition
from app.models.infra import SysConfig
from app.models.system import (
    SysDept,
    SysDictItem,
    SysDictType,
    SysMenu,
    SysPermission,
    SysRole,
    SysRoleMenu,
    SysRolePermission,
    SysUser,
    SysUserRole,
)

settings = get_settings()

PERMISSIONS = [
    ("user:view", "查看用户", "user", "view"),
    ("user:create", "创建用户", "user", "create"),
    ("user:update", "更新用户", "user", "update"),
    ("user:delete", "删除用户", "user", "delete"),
    ("role:view", "查看角色", "role", "view"),
    ("role:create", "新建角色", "role", "create"),
    ("role:update", "编辑角色", "role", "update"),
    ("role:delete", "删除角色", "role", "delete"),
    ("menu:view", "查看菜单", "menu", "view"),
    ("menu:create", "创建菜单", "menu", "create"),
    ("menu:update", "更新菜单", "menu", "update"),
    ("menu:delete", "删除菜单", "menu", "delete"),
    ("dept:view", "查看部门", "dept", "view"),
    ("dept:create", "创建部门", "dept", "create"),
    ("dept:update", "更新部门", "dept", "update"),
    ("dept:delete", "删除部门", "dept", "delete"),
    ("dict:type:view", "查看字典类型", "dict_type", "view"),
    ("dict:type:update", "编辑字典类型", "dict_type", "update"),
    ("dict:item:view", "查看字典项", "dict_item", "view"),
    ("dict:item:update", "编辑字典项", "dict_item", "update"),
    ("dashboard:view", "查看驾驶舱", "dashboard", "view"),
    # 下列接口权限暂无对应页面按钮，仅供 API；菜单 BUTTON 以 pageAuth 为准
    ("dashboard:create", "创建驾驶舱", "dashboard", "create"),
    ("dashboard:update", "更新驾驶舱", "dashboard", "update"),
    ("dashboard:delete", "删除驾驶舱", "dashboard", "delete"),
    ("ai:query", "AI 助手发送", "ai", "query"),
    ("tool:execute", "执行 Tool", "tool", "execute"),
    ("tool:execute:query_metric", "执行指标查询", "tool", "execute"),
    ("skill:execute", "执行 Skill", "skill", "execute"),
    ("skill:execute:production_anomaly_analysis", "执行异常分析", "skill", "execute"),
    ("file:view", "查看文件", "file", "view"),
    ("file:upload", "上传文件", "file", "upload"),
    ("file:delete", "删除文件", "file", "delete"),
    ("audit:operation:view", "查看操作审计", "audit_operation", "view"),
    ("audit:login:view", "查看登录审计", "audit_login", "view"),
    ("config:view", "查看配置", "config", "view"),
    ("config:create", "新建配置", "config", "create"),
    ("config:update", "更新配置", "config", "update"),
    ("config:delete", "删除配置", "config", "delete"),
    ("ops_tool:view", "查看工具箱", "ops_tool", "view"),
    ("ops_tool:capacity:view", "查看容量测算", "ops_tool_capacity", "view"),
]

# 仅目录/菜单；页面按钮由 frontend pageAuth → export:auth → sync_page_auth 同步
# (id, parent_id, name, path, component, type, sort, icon, permission_code)
MENUS = [
    (1, None, "系统管理", None, None, "CATALOG", 100, "SettingOutlined", None),
    (2, 1, "账号管理", "/system/users", "system/Users", "MENU", 1, "UserOutlined", None),
    (3, 1, "角色管理", "/system/roles", "system/Roles", "MENU", 2, "TeamOutlined", None),
    (4, 1, "菜单管理", "/system/menus", "system/Menus", "MENU", 3, "MenuOutlined", None),
    (5, None, "驾驶舱", "/dashboards", "dashboard-list/DashboardList", "MENU", 10, "DashboardOutlined", None),
    (6, None, "AI 助手", "/ai-assistant", "ai-assistant/Assistant", "MENU", 20, "RobotOutlined", None),
    (7, None, "配置中心", "/configs", "system/Configs", "MENU", 30, "ControlOutlined", None),
    (8, None, "文件中心", "/files", "system/Files", "MENU", 40, "FolderOutlined", None),
    (9, 1, "审计日志", "/system/audit", "system/Audit", "MENU", 4, "FileSearchOutlined", None),
    (10, 1, "部门管理", "/system/depts", "system/Depts", "MENU", 5, "ApartmentOutlined", None),
    (11, 1, "字典管理", "/system/dicts", "system/Dicts", "MENU", 6, "BookOutlined", None),
    (12, None, "Demo 范本", None, None, "CATALOG", 50, "AppstoreOutlined", None),
    (13, 12, "总览范本", "/demo/overview", "demo/OverviewTemplate", "MENU", 1, "FundOutlined", None),
    (14, 12, "查询表范本", "/demo/query-table", "demo/QueryTableTemplate", "MENU", 2, "TableOutlined", None),
    (15, None, "运维工具", None, None, "CATALOG", 45, "ToolOutlined", None),
    (16, 15, "工具箱", "/tools", "tools/ToolsHub", "MENU", 1, "AppstoreOutlined", None),
    (17, 15, "容量测算", "/tools/capacity", "tools/CapacityPlanner", "MENU", 2, "CalculatorOutlined", None),
]

# 示例部门树（固定 id，便于挂用户）
DEPTS = [
    # (id, parent_id, name, code, sort)
    (1, None, "总部", "HQ", 1),
    (2, 1, "生产部", "PROD", 1),
    (3, 1, "技术部", "TECH", 2),
    (4, 2, "一车间", "PROD-1", 1),
    (5, 2, "二车间", "PROD-2", 2),
]

DICT_TYPES = [
    # (code, name, description)
    ("user_status", "用户状态", "用户启用/禁用状态"),
    ("common_status", "通用状态", "通用启用/禁用"),
]

DICT_ITEMS = [
    # (type_code, label, value, sort)
    ("user_status", "启用", "active", 1),
    ("user_status", "禁用", "disabled", 2),
    ("common_status", "启用", "active", 1),
    ("common_status", "禁用", "disabled", 2),
]


BRANDING_CONFIGS = [
    ("app.title", settings.app_title, "系统标题（登录页、浏览器标题）"),
    ("app.subtitle", settings.app_subtitle, "系统副标题"),
    ("app.sidebar_title", settings.app_sidebar_title, "侧栏品牌名"),
    ("app.logo_url", settings.app_logo_url, "Logo 地址"),
    ("app.theme", settings.app_theme, "主题预设：light | dark（Gentelella）"),
]


async def _upsert_branding_configs(session) -> None:
    for key, value, description in BRANDING_CONFIGS:
        result = await session.execute(
            select(SysConfig).where(
                SysConfig.config_key == key,
                SysConfig.scope_type == "SYSTEM",
                SysConfig.scope_id.is_(None),
            )
        )
        config = result.scalar_one_or_none()
        if config is None:
            session.add(
                SysConfig(
                    scope_type="SYSTEM",
                    config_key=key,
                    config_value=value,
                    value_type="string",
                    description=description,
                )
            )
        else:
            config.config_value = value
            config.description = description


DEMO_WIDGETS = [
    {
        "widget_code": "today_output",
        "type": "number",
        "position_json": '{"x":0,"y":0,"w":4,"h":2}',
        "config_json": (
            '{"title":"今日产量","refresh_seconds":60,'
            '"data_source":{"mode":"api","target":"/api/v1/metrics/daily_output",'
            '"params":{"metric_code":"daily_output"}}}'
        ),
    },
    {
        "widget_code": "device_uptime",
        "type": "number",
        "position_json": '{"x":4,"y":0,"w":4,"h":2}',
        "config_json": (
            '{"title":"设备稼动率","refresh_seconds":60,'
            '"data_source":{"mode":"api","target":"/api/v1/metrics/device_uptime",'
            '"params":{"metric_code":"device_uptime"}}}'
        ),
    },
    {
        "widget_code": "alarm_count",
        "type": "number",
        "position_json": '{"x":8,"y":0,"w":4,"h":2}',
        "config_json": (
            '{"title":"告警次数","refresh_seconds":60,'
            '"data_source":{"mode":"api","target":"/api/v1/metrics/alarm_count",'
            '"params":{"metric_code":"alarm_count"}}}'
        ),
    },
    {
        "widget_code": "output_trend",
        "type": "line",
        "position_json": '{"x":0,"y":2,"w":8,"h":4}',
        "config_json": (
            '{"title":"产量趋势","refresh_seconds":60,'
            '"data_source":{"mode":"api","target":"/api/v1/metrics/daily_output",'
            '"params":{"metric_code":"daily_output"}}}'
        ),
    },
    {
        "widget_code": "metric_table",
        "type": "table",
        "position_json": '{"x":8,"y":2,"w":4,"h":4}',
        "config_json": (
            '{"title":"指标明细","refresh_seconds":60,'
            '"data_source":{"mode":"api","target":"/api/v1/metrics/daily_output",'
            '"params":{"metric_code":"daily_output"}}}'
        ),
    },
]


async def _sync_demo_dashboard(session) -> None:
    """同步演示驾驶舱三类 Widget（已有库也会升级布局）。"""
    result = await session.execute(
        select(Dashboard).where(Dashboard.code == "production_overview", Dashboard.is_deleted.is_(False))
    )
    dashboard = result.scalar_one_or_none()
    if dashboard is None:
        return

    existing = await session.execute(
        select(DashboardWidget).where(DashboardWidget.dashboard_id == dashboard.id)
    )
    for row in existing.scalars().all():
        await session.delete(row)

    for widget in DEMO_WIDGETS:
        session.add(
            DashboardWidget(
                dashboard_id=dashboard.id,
                widget_code=widget["widget_code"],
                type=widget["type"],
                position_json=widget["position_json"],
                config_json=widget["config_json"],
            )
        )

    for code, name, component in [
        ("today_output", "今日产量", "NumberWidget"),
        ("output_trend", "产量趋势", "LineWidget"),
        ("metric_table", "指标明细", "TableWidget"),
    ]:
        def_result = await session.execute(
            select(WidgetDefinition).where(WidgetDefinition.code == code)
        )
        if def_result.scalar_one_or_none() is None:
            session.add(
                WidgetDefinition(
                    code=code,
                    name=name,
                    component=component,
                    schema_json="{}",
                )
            )


async def _sync_depts_and_dicts(session) -> None:
    """增量同步示例部门树与字典。"""
    for did, parent_id, name, code, sort in DEPTS:
        exists = (await session.execute(select(SysDept).where(SysDept.id == did))).scalar_one_or_none()
        if exists is None:
            session.add(
                SysDept(id=did, parent_id=parent_id, name=name, code=code, sort=sort, status="active")
            )
        else:
            exists.parent_id = parent_id
            exists.name = name
            exists.code = code
            exists.sort = sort
            exists.is_deleted = False
    await session.flush()

    type_id_by_code: dict[str, int] = {}
    for code, name, description in DICT_TYPES:
        exists = (
            await session.execute(
                select(SysDictType).where(SysDictType.code == code, SysDictType.is_deleted.is_(False))
            )
        ).scalar_one_or_none()
        if exists is None:
            row = SysDictType(code=code, name=name, description=description, status="active")
            session.add(row)
            await session.flush()
            type_id_by_code[code] = row.id  # type: ignore[assignment]
        else:
            exists.name = name
            exists.description = description
            type_id_by_code[code] = exists.id  # type: ignore[assignment]

    for type_code, label, value, sort in DICT_ITEMS:
        type_id = type_id_by_code[type_code]
        exists = (
            await session.execute(
                select(SysDictItem).where(
                    SysDictItem.type_id == type_id,
                    SysDictItem.value == value,
                    SysDictItem.is_deleted.is_(False),
                )
            )
        ).scalar_one_or_none()
        if exists is None:
            session.add(
                SysDictItem(type_id=type_id, label=label, value=value, sort=sort, status="active")
            )
        else:
            exists.label = label
            exists.sort = sort


async def _ensure_role_links(
    session,
    role: SysRole,
    menu_ids: set[int],
    perm_codes: set[str],
) -> None:
    for mid in menu_ids:
        linked = (
            await session.execute(
                select(SysRoleMenu).where(SysRoleMenu.role_id == role.id, SysRoleMenu.menu_id == mid)
            )
        ).scalar_one_or_none()
        if linked is None:
            session.add(SysRoleMenu(role_id=role.id, menu_id=mid))

    for code in perm_codes:
        perm = (
            await session.execute(select(SysPermission).where(SysPermission.code == code))
        ).scalar_one_or_none()
        if perm is None:
            continue
        linked = (
            await session.execute(
                select(SysRolePermission).where(
                    SysRolePermission.role_id == role.id,
                    SysRolePermission.permission_id == perm.id,
                )
            )
        ).scalar_one_or_none()
        if linked is None:
            session.add(SysRolePermission(role_id=role.id, permission_id=perm.id))


async def _sync_org_scope_demo(session) -> None:
    """G1 演示：生产部经理（ORG）+ 一车间账号，便于验证数据范围。"""
    plant_role = (
        await session.execute(select(SysRole).where(SysRole.code == "plant_mgr", SysRole.is_deleted.is_(False)))
    ).scalar_one_or_none()
    if plant_role is None:
        plant_role = SysRole(name="生产部经理", code="plant_mgr", data_scope="ORG")
        session.add(plant_role)
        await session.flush()
    else:
        plant_role.data_scope = "ORG"
        plant_role.is_deleted = False

    await _ensure_role_links(
        session,
        plant_role,
        menu_ids={1, 2, 10},
        perm_codes={"user:view", "dept:view", "dashboard:view"},
    )

    plant = (await session.execute(select(SysUser).where(SysUser.username == "plant"))).scalar_one_or_none()
    if plant is None:
        plant = SysUser(
            username="plant",
            password_hash=hash_password("plant123"),
            display_name="生产部经理",
            status="active",
            dept_id=2,
        )
        session.add(plant)
        await session.flush()
    else:
        plant.dept_id = plant.dept_id or 2
        plant.is_deleted = False
        plant.status = "active"

    linked = (
        await session.execute(
            select(SysUserRole).where(SysUserRole.user_id == plant.id, SysUserRole.role_id == plant_role.id)
        )
    ).scalar_one_or_none()
    if linked is None:
        session.add(SysUserRole(user_id=plant.id, role_id=plant_role.id))

    line1 = (await session.execute(select(SysUser).where(SysUser.username == "line1"))).scalar_one_or_none()
    if line1 is None:
        session.add(
            SysUser(
                username="line1",
                password_hash=hash_password("line123"),
                display_name="一车间员",
                status="active",
                dept_id=4,
            )
        )


async def _sync_menus_and_permissions(session) -> None:
    """增量同步菜单与权限，并挂到 admin 角色。"""
    admin_role = (
        await session.execute(select(SysRole).where(SysRole.code == "admin", SysRole.is_deleted.is_(False)))
    ).scalar_one_or_none()
    if admin_role is None:
        return

    for code, name, resource, action in PERMISSIONS:
        exists = (
            await session.execute(select(SysPermission).where(SysPermission.code == code))
        ).scalar_one_or_none()
        if exists is None:
            perm = SysPermission(code=code, name=name, resource=resource, action=action)
            session.add(perm)
            await session.flush()
            session.add(SysRolePermission(role_id=admin_role.id, permission_id=perm.id))
        else:
            linked = (
                await session.execute(
                    select(SysRolePermission).where(
                        SysRolePermission.role_id == admin_role.id,
                        SysRolePermission.permission_id == exists.id,
                    )
                )
            ).scalar_one_or_none()
            if linked is None:
                session.add(SysRolePermission(role_id=admin_role.id, permission_id=exists.id))

    for mid, parent_id, name, path, component, mtype, sort, icon, permission_code in MENUS:
        exists = (
            await session.execute(select(SysMenu).where(SysMenu.id == mid))
        ).scalar_one_or_none()
        # BUTTON 不进侧栏导航
        visible = mtype != "BUTTON"
        if exists is None:
            menu = SysMenu(
                id=mid,
                parent_id=parent_id,
                name=name,
                path=path,
                component=component,
                type=mtype,
                sort=sort,
                icon=icon,
                visible=visible,
                permission_code=permission_code,
            )
            session.add(menu)
            await session.flush()
            session.add(SysRoleMenu(role_id=admin_role.id, menu_id=mid))
        else:
            exists.name = name
            exists.parent_id = parent_id
            exists.path = path
            exists.component = component
            exists.icon = icon
            exists.sort = sort
            exists.type = mtype
            exists.visible = visible
            exists.permission_code = permission_code
            exists.is_deleted = False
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


async def seed() -> None:
    await init_db()
    async with async_session_factory() as session:
        existing = await session.execute(select(SysUser).where(SysUser.username == settings.default_admin_username))
        if existing.scalar_one_or_none():
            await _upsert_branding_configs(session)
            await _sync_demo_dashboard(session)
            await _sync_menus_and_permissions(session)
            await _sync_depts_and_dicts(session)
            await _sync_org_scope_demo(session)
            from scripts.sync_page_auth import sync_page_auth

            await sync_page_auth(session)
            admin = (
                await session.execute(
                    select(SysUser).where(SysUser.username == settings.default_admin_username)
                )
            ).scalar_one_or_none()
            if admin and admin.dept_id is None:
                admin.dept_id = 1
            await session.commit()
            print("种子数据已存在，已同步品牌配置、演示驾驶舱、菜单、pageAuth 按钮、部门与字典、组织范围演示账号")
            return

        permissions: list[SysPermission] = []
        for code, name, resource, action in PERMISSIONS:
            perm = SysPermission(code=code, name=name, resource=resource, action=action)
            session.add(perm)
            permissions.append(perm)
        await session.flush()

        admin_role = SysRole(name="系统管理员", code="admin", data_scope="ALL")
        viewer_role = SysRole(name="只读用户", code="viewer", data_scope="SELF_ORG")
        session.add_all([admin_role, viewer_role])
        await session.flush()

        menus: list[SysMenu] = []
        for mid, parent_id, name, path, component, mtype, sort, icon, permission_code in MENUS:
            menu = SysMenu(
                id=mid,
                parent_id=parent_id,
                name=name,
                path=path,
                component=component,
                type=mtype,
                sort=sort,
                icon=icon,
                visible=mtype != "BUTTON",
                permission_code=permission_code,
            )
            session.add(menu)
            menus.append(menu)
        await session.flush()

        await _sync_depts_and_dicts(session)

        admin = SysUser(
            username=settings.default_admin_username,
            password_hash=hash_password(settings.default_admin_password),
            display_name="系统管理员",
            status="active",
            dept_id=1,
        )
        session.add(admin)
        await session.flush()

        session.add(SysUserRole(user_id=admin.id, role_id=admin_role.id))

        for menu in menus:
            session.add(SysRoleMenu(role_id=admin_role.id, menu_id=menu.id))
        for perm in permissions:
            session.add(SysRolePermission(role_id=admin_role.id, permission_id=perm.id))

        viewer_menu_ids = [5, 6]
        viewer_perm_codes = {
            "dashboard:view",
            "ai:query",
            "tool:execute",
            "tool:execute:query_metric",
            "skill:execute",
            "skill:execute:production_anomaly_analysis",
        }
        for menu in menus:
            if menu.id in viewer_menu_ids:
                session.add(SysRoleMenu(role_id=viewer_role.id, menu_id=menu.id))
        for perm in permissions:
            if perm.code in viewer_perm_codes:
                session.add(SysRolePermission(role_id=viewer_role.id, permission_id=perm.id))

        await _sync_org_scope_demo(session)

        widget_def = WidgetDefinition(
            code="today_output",
            name="今日产量",
            component="NumberWidget",
            schema_json='{"type":"number","unit":"吨"}',
        )
        session.add(widget_def)

        dashboard = Dashboard(
            name="生产驾驶舱",
            code="production_overview",
            type="production",
            description="展示今日产量与关键指标",
            status="online",
            created_by=admin.id,
        )
        session.add(dashboard)
        await session.flush()

        session.add(
            DashboardLayout(
                dashboard_id=dashboard.id,
                version=1,
                layout_json='{"columns":12,"rows":6}',
                status="online",
            )
        )
        for widget in DEMO_WIDGETS:
            session.add(
                DashboardWidget(
                    dashboard_id=dashboard.id,
                    widget_code=widget["widget_code"],
                    type=widget["type"],
                    position_json=widget["position_json"],
                    config_json=widget["config_json"],
                )
            )

        await _upsert_branding_configs(session)
        session.add(
            SysConfig(
                scope_type="SYSTEM",
                config_key="dashboard.refresh_interval",
                config_value="60",
                value_type="number",
                description="驾驶舱默认刷新间隔（秒）",
            )
        )

        from scripts.sync_page_auth import sync_page_auth

        await sync_page_auth(session)

        await session.commit()
        print(f"种子数据初始化完成。管理员: {settings.default_admin_username} / {settings.default_admin_password}")


if __name__ == "__main__":
    asyncio.run(seed())
