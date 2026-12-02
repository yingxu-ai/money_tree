import type { ModuleRegistration } from "@/platform/modules/types";
import CalciumRoiPage from "./pages/calcium-roi/CalciumRoiPage";
import UnitConverterPage from "./pages/unit-converter/UnitConverterPage";
import ToolsHubPage from "@/pages/tools/ToolsHubPage";
import CapacityPlannerPage from "@/pages/tools/CapacityPlannerPage";

export const toolboxModule: ModuleRegistration = {
  moduleId: "toolbox",
  routes: [
    { moduleId: "toolbox", path: "/tools", element: <ToolsHubPage /> },
    { moduleId: "toolbox", path: "/tools/capacity", element: <CapacityPlannerPage /> },
    { moduleId: "toolbox", path: "/tools/calcium-roi", element: <CalciumRoiPage /> },
    { moduleId: "toolbox", path: "/tools/unit-converter", element: <UnitConverterPage /> },
  ],
};

export { CalciumRoiPage, UnitConverterPage };
