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
        { key: "create", name: "新建", code: "dict:type:create" },
        { key: "update", name: "编辑", code: "dict:type:update" },
        { key: "delete", name: "删除", code: "dict:type:delete" },
      ],
    },
    {
      key: "item",
      name: "字典项",
      children: [
        { key: "view", name: "查看", code: "dict:item:view" },
        { key: "create", name: "新建", code: "dict:item:create" },
        { key: "update", name: "编辑", code: "dict:item:update" },
        { key: "delete", name: "删除", code: "dict:item:delete" },
      ],
    },
  ],
});
