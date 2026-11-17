import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/tools",
  name: "工具箱",
  buttons: [{ key: "view", name: "查看", code: "ops_tool:view" }],
});
