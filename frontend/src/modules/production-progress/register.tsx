import type { ModuleRegistration } from "@/platform/modules/types";
import BaseInfoPage from "./pages/BaseInfoPage";
import WorkOrdersPage from "./pages/WorkOrdersPage";
import DailyReportPage from "./pages/DailyReportPage";
import ProgressAnalysisPage from "./pages/ProgressAnalysisPage";
// import CockpitPage from "./pages/CockpitPage"; // 全局看板暂隐
import ExecCockpitPage from "./pages/ExecCockpitPage";
import ManageCockpitPage from "./pages/ManageCockpitPage";

export const productionProgressModule: ModuleRegistration = {
  moduleId: "production-progress",
  routes: [
    // 全局看板暂隐（菜单已退役）；路由保留便于直链/回滚
    // {
    //   moduleId: "production-progress",
    //   path: "/production-progress/cockpit",
    //   element: <CockpitPage />,
    // },
    {
      moduleId: "production-progress",
      path: "/production-progress/exec",
      element: <ExecCockpitPage />,
    },
    {
      moduleId: "production-progress",
      path: "/production-progress/manage",
      element: <ManageCockpitPage />,
    },
    {
      moduleId: "production-progress",
      path: "/production-progress/master",
      element: <BaseInfoPage />,
    },
    {
      moduleId: "production-progress",
      path: "/production-progress/orders",
      element: <WorkOrdersPage />,
    },
    {
      moduleId: "production-progress",
      path: "/production-progress/daily",
      element: <DailyReportPage />,
    },
    {
      moduleId: "production-progress",
      path: "/production-progress/analysis",
      element: <ProgressAnalysisPage />,
    },
  ],
};

export {
  ExecCockpitPage,
  ManageCockpitPage,
  BaseInfoPage,
  WorkOrdersPage,
  DailyReportPage,
  ProgressAnalysisPage,
};
