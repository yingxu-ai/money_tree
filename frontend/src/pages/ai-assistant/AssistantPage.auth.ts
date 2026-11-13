import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/ai-assistant",
  name: "AI 助手",
  buttons: [
    {
      key: "tool",
      name: "Tool",
      children: [{ key: "execute", name: "执行", code: "tool:execute" }],
    },
    {
      key: "skill",
      name: "Skill",
      children: [{ key: "execute", name: "执行", code: "skill:execute" }],
    },
  ],
});
