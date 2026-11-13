import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/system/users",
  name: "账号管理",
  buttons: [
    { key: "view", name: "查看", code: "user:view" },
    { key: "create", name: "新建", code: "user:create" },
    { key: "update", name: "编辑", code: "user:update" },
    { key: "delete", name: "删除", code: "user:delete" },
  ],
});
