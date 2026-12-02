import { definePageAuth } from "@/auth/types";

/** 经营驾驶舱（老板看板）：全厂统一经营结果 */
export const pageAuth = definePageAuth({
  path: "/production-progress/exec",
  name: "经营驾驶舱",
  buttons: [{ key: "view", name: "查看", code: "production_progress:view" }],
});
