import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/system/audit",
  name: "审计日志",
  buttons: [
    {
      key: "operation",
      name: "操作审计",
      children: [{ key: "view", name: "查看", code: "audit:operation:view" }],
    },
    {
      key: "login",
      name: "登录日志",
      children: [{ key: "view", name: "查看", code: "audit:login:view" }],
    },
  ],
});
