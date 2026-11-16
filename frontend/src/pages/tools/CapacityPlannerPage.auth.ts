import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/tools/capacity",
  name: "容量测算",
  buttons: [{ key: "view", name: "查看", code: "ops_tool:capacity:view" }],
});
