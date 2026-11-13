import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/configs",
  name: "配置中心",
  buttons: [
    { key: "view", name: "查看", code: "config:view" },
    { key: "create", name: "新建", code: "config:create" },
    { key: "update", name: "编辑", code: "config:update" },
    { key: "delete", name: "删除", code: "config:delete" },
  ],
});
