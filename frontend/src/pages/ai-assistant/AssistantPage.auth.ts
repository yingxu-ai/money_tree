import { definePageAuth } from "@/auth/types";

/** 页面只有「发送」；Tool/Skill 由后端 Pipeline 按用户已有权限路由，不在此页声明幽灵按钮 */
export const pageAuth = definePageAuth({
  path: "/ai-assistant",
  name: "AI 助手",
  buttons: [{ key: "query", name: "发送", code: "ai:query" }],
});
