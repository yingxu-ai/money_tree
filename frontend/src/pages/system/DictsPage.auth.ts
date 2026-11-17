import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/system/dicts",
  name: "字典管理",
  buttons: [
    {
      key: "type",
      name: "类型",
      children: [
        { key: "view", name: "查看", code: "dict:type:view" },
        { key: "update", name: "编辑", code: "dict:type:update" },
      ],
    },
    {
      key: "item",
      name: "字典项",
      children: [
        { key: "view", name: "查看", code: "dict:item:view" },
        { key: "update", name: "编辑", code: "dict:item:update" },
      ],
    },
  ],
});
