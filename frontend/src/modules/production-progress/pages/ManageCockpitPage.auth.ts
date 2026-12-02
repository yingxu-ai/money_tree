import { definePageAuth } from "@/auth/types";

/** 生产驾驶舱：全厂调度，订单详情分模式 */
export const pageAuth = definePageAuth({
  path: "/production-progress/manage",
  name: "生产驾驶舱",
  buttons: [{ key: "view", name: "查看", code: "production_progress:view" }],
});
