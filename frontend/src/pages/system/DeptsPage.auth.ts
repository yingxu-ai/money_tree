import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/system/depts",
  name: "部门管理",
  buttons: [
    { key: "view", name: "查看", code: "dept:view" },
    { key: "create", name: "新建", code: "dept:create" },
    { key: "update", name: "编辑", code: "dept:update" },
    { key: "delete", name: "删除", code: "dept:delete" },
  ],
});
