import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/dashboards",
  name: "驾驶舱",
  buttons: [
    { key: "view", name: "查看", code: "dashboard:view" },
    { key: "create", name: "新建", code: "dashboard:create" },
    { key: "update", name: "编辑", code: "dashboard:update" },
    { key: "delete", name: "删除", code: "dashboard:delete" },
    { key: "export", name: "导出", code: "dashboard:export" },
  ],
});
