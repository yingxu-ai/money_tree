/**
 * 运维工具目录（扩展位）：新增工具时在此登记，并补路由 / 菜单 / pageAuth。
 */
export type ToolStatus = "ready" | "planned";

export interface ToolCardDef {
  key: string;
  name: string;
  description: string;
  path?: string;
  status: ToolStatus;
  /** Ant Design 图标名，与 MainLayout iconMap 对齐时可再挂 */
  icon: string;
  tags?: string[];
}

export const TOOLS_CATALOG: ToolCardDef[] = [
  {
    key: "capacity",
    name: "容量测算",
    description: "按图片体积、路数与分辨率估算磁盘占用、带宽载荷与服务器配置建议。",
    path: "/tools/capacity",
    status: "ready",
    icon: "CalculatorOutlined",
    tags: ["存储", "带宽", "服务器"],
  },
  {
    key: "snapshot-retention",
    name: "抓拍保留策略",
    description: "按保留天数与压缩策略估算归档容量（预留）。",
    status: "planned",
    icon: "CloudServerOutlined",
    tags: ["存储"],
  },
  {
    key: "gpu-batch",
    name: "推理吞吐估算",
    description: "按模型与批次估算 GPU/CPU 推理能力（预留）。",
    status: "planned",
    icon: "ThunderboltOutlined",
    tags: ["算力"],
  },
  {
    key: "network-topo",
    name: "接入拓扑清单",
    description: "RTSP / NVR / HTTP 接入清单与交换机口规划（预留）。",
    status: "planned",
    icon: "ApartmentOutlined",
    tags: ["网络"],
  },
];
