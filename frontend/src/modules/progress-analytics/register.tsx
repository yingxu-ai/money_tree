import type { ModuleRegistration } from "@/platform/modules/types";
import WorkbenchPage from "./pages/WorkbenchPage";

export const progressAnalyticsModule: ModuleRegistration = {
  moduleId: "progress-analytics",
  // 多维分析暂隐（菜单已退役）；路由注释便于回滚
  routes: [
    // {
    //   moduleId: "progress-analytics",
    //   path: "/progress-analytics",
    //   element: <WorkbenchPage />,
    // },
  ],
};

export { WorkbenchPage }; // 页面保留，便于回滚启用
