import { definePageAuth } from "@/auth/types";

/** 列表页仅支持查看并进入详情 */
export const pageAuth = definePageAuth({
  path: "/dashboards",
  name: "驾驶舱",
  buttons: [{ key: "view", name: "查看", code: "dashboard:view" }],
});
