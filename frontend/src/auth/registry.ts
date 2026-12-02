import type { PageAuthModule } from "@/auth/types";
import { pageAuth as assistant } from "@/pages/ai-assistant/AssistantPage.auth";
import { pageAuth as dashboards } from "@/pages/dashboard-list/DashboardListPage.auth";
import { pageAuth as audit } from "@/pages/system/AuditPage.auth";
import { pageAuth as configs } from "@/pages/system/ConfigsPage.auth";
import { pageAuth as depts } from "@/pages/system/DeptsPage.auth";
import { pageAuth as dicts } from "@/pages/system/DictsPage.auth";
import { pageAuth as files } from "@/pages/system/FilesPage.auth";
import { pageAuth as menus } from "@/pages/system/MenusPage.auth";
import { pageAuth as roles } from "@/pages/system/RolesPage.auth";
import { pageAuth as users } from "@/pages/system/UsersPage.auth";
import { pageAuth as toolsHub } from "@/pages/tools/ToolsHubPage.auth";
import { pageAuth as capacityPlanner } from "@/pages/tools/CapacityPlannerPage.auth";
import { pageAuth as execCockpit } from "@/modules/production-progress/pages/ExecCockpitPage.auth";
import { pageAuth as manageCockpit } from "@/modules/production-progress/pages/ManageCockpitPage.auth";

/**
 * 页面权限注册表（手改各页 `.auth.ts`，此处只做汇总）。
 * 新增页面：1) 写 XxxPage.auth.ts  2) 在此 import 并加入数组  3) npm run export:auth && 后端 sync
 */
export const pageAuthRegistry: PageAuthModule[] = [
  users,
  roles,
  menus,
  depts,
  dicts,
  audit,
  configs,
  files,
  dashboards,
  assistant,
  toolsHub,
  capacityPlanner,
  execCockpit,
  manageCockpit,
];

export function serializePageAuthRegistry() {
  return pageAuthRegistry.map(({ path, name, buttons }) => ({ path, name, buttons }));
}
