import { definePageAuth } from "@/auth/types";

/** 驾驶舱列表页目前仅支持查看进入详情，无新建/编辑/删除/导出按钮 */
export const pageAuth = definePageAuth({
  path: "/dashboards",
  name: "驾驶舱",
  buttons: [{ key: "view", name: "查看", code: "dashboard:view" }],
});
