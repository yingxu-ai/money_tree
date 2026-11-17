import { definePageAuth } from "@/auth/types";

export const pageAuth = definePageAuth({
  path: "/files",
  name: "文件中心",
  buttons: [
    { key: "view", name: "查看/下载", code: "file:view" },
    { key: "upload", name: "上传", code: "file:upload" },
    { key: "delete", name: "删除", code: "file:delete" },
  ],
});
