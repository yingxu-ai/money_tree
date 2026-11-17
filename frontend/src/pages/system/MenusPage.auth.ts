import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/system/menus",
  name: "菜单管理",
  buttons: [
    { key: "view", name: "查看", code: "menu:view" },
    { key: "create", name: "新建", code: "menu:create" },
    { key: "update", name: "编辑", code: "menu:update" },
    { key: "delete", name: "删除", code: "menu:delete" },
  ],
});
