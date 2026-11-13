import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/system/roles",
  name: "角色管理",
  buttons: [
    { key: "view", name: "查看", code: "role:view" },
    { key: "create", name: "新建", code: "role:create" },
    { key: "update", name: "编辑", code: "role:update" },
    { key: "delete", name: "删除", code: "role:delete" },
  ],
});
