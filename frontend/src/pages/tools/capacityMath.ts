/** 容量 / 带宽测算纯函数（前端本地计算，便于扩展其它工具复用） */

export type ByteUnit = "B" | "KB" | "MB" | "GB" | "TB" | "PB";
export type ResolutionKey = "720p" | "1080p" | "4k" | "custom";
export type AccessMode = "rtsp" | "nvr" | "http" | "other";
export type WorkMode = "snapshot" | "stream";

export const BYTE_UNITS: ByteUnit[] = ["B", "KB", "MB", "GB", "TB", "PB"];

const UNIT_POW: Record<ByteUnit, number> = {
  B: 0,
  KB: 1,
  MB: 2,
  GB: 3,
  TB: 4,
  PB: 5,
};

/** 典型 JPEG 单帧体积（字节） */
export const RESOLUTION_PRESETS: Record<
  Exclude<ResolutionKey, "custom">,
  { label: string; width: number; height: number; jpegBytes: number; h264Mbps: number }
> = {
  "720p": { label: "720P", width: 1280, height: 720, jpegBytes: 200 * 1024, h264Mbps: 2 },
  "1080p": { label: "1080P", width: 1920, height: 1080, jpegBytes: 450 * 1024, h264Mbps: 4 },
  "4k": { label: "4K", width: 3840, height: 2160, jpegBytes: 1.5 * 1024 * 1024, h264Mbps: 15 },
};

export const ACCESS_OPTIONS: { value: AccessMode; label: string; hint: string }[] = [
  { value: "rtsp", label: "RTSP", hint: "直连码流，带宽按持续码率估算" },
  { value: "nvr", label: "NVR", hint: "经录像机转发，局域网压力相对集中" },
  { value: "http", label: "HTTP", hint: "多为定时抓拍/拉图，按张数算日流量" },
  { value: "other", label: "其它", hint: "自定义接入，按所选工作模式估算" },
];

export function toBytes(value: number, unit: ByteUnit): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value * 1024 ** UNIT_POW[unit];
}

export function fromBytes(bytes: number, unit: ByteUnit): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return bytes / 1024 ** UNIT_POW[unit];
}

/** 自动选一个可读单位 */
export function autoUnit(bytes: number): ByteUnit {
  if (bytes <= 0) return "MB";
  let unit: ByteUnit = "B";
  for (const u of BYTE_UNITS) {
    if (fromBytes(bytes, u) >= 1) unit = u;
    if (fromBytes(bytes, u) < 1024) break;
  }
  return unit;
}

export function formatBytes(bytes: number, unit?: ByteUnit, digits = 2): string {
  const u = unit ?? autoUnit(bytes);
  const v = fromBytes(bytes, u);
  return `${v.toFixed(digits)} ${u}`;
}

export function formatMbps(mbps: number, digits = 2): string {
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(digits)} Gbps`;
  return `${mbps.toFixed(digits)} Mbps`;
}

export interface CapacityInput {
  workMode: WorkMode;
  accessMode: AccessMode;
  cameraCount: number;
  resolution: ResolutionKey;
  customJpegBytes: number;
  customJpegUnit: ByteUnit;
  customBitrateMbps: number;
  /** 抓拍间隔（秒），snapshot 模式 */
  intervalSec: number;
  /** 保留天数 */
  retainDays: number;
  /** 冗余系数，如 RAID/备份，1.2 = +20% */
  redundancy: number;
  /** 手动覆盖单图大小；不启用则跟分辨率预设 */
  overrideImageSize: boolean;
  imageSizeValue: number;
  imageSizeUnit: ByteUnit;
  /** 或直接给总张数（优先于 路数×频率×天数） */
  useManualCount: boolean;
  manualImageCount: number;
}

export interface CapacityResult {
  imageBytes: number;
  imagesPerDay: number;
  totalImages: number;
  rawStorageBytes: number;
  storageWithRedundancyBytes: number;
  /** 抓拍日均上行（Mbps） */
  snapshotAvgMbps: number;
  /** 持续码流总带宽（Mbps） */
  streamMbps: number;
  /** 对外展示用的「载荷带宽」 */
  payloadMbps: number;
  dailyTrafficBytes: number;
  nicHint: string;
  diskHint: string;
  cpuHint: string;
  memHint: string;
  notes: string[];
}

function imageBytesOf(input: CapacityInput): number {
  if (input.overrideImageSize) {
    return toBytes(input.imageSizeValue, input.imageSizeUnit);
  }
  if (input.resolution === "custom") {
    return toBytes(input.customJpegBytes, input.customJpegUnit);
  }
  return RESOLUTION_PRESETS[input.resolution].jpegBytes;
}

function bitrateMbpsOf(input: CapacityInput): number {
  if (input.resolution === "custom") return Math.max(0, input.customBitrateMbps);
  return RESOLUTION_PRESETS[input.resolution].h264Mbps;
}

export function calcCapacity(input: CapacityInput): CapacityResult {
  const cameras = Math.max(0, Math.floor(input.cameraCount) || 0);
  const interval = Math.max(1, input.intervalSec || 60);
  const days = Math.max(0, input.retainDays || 0);
  const redundancy = Math.max(1, input.redundancy || 1);
  const imageBytes = imageBytesOf(input);
  const bitrate = bitrateMbpsOf(input);

  const imagesPerCamPerDay = (24 * 3600) / interval;
  const imagesPerDay = cameras * imagesPerCamPerDay;
  const totalImages = input.useManualCount
    ? Math.max(0, input.manualImageCount || 0)
    : imagesPerDay * days;

  const rawStorageBytes = totalImages * imageBytes;
  const storageWithRedundancyBytes = rawStorageBytes * redundancy;

  // 抓拍平均带宽：每秒字节 * 8 / 1e6
  const snapshotAvgMbps = ((imagesPerDay * imageBytes) / 86400) * 8 / 1e6;
  const streamMbps = cameras * bitrate;
  const payloadMbps = input.workMode === "stream" ? streamMbps : snapshotAvgMbps;
  const dailyTrafficBytes =
    input.workMode === "stream"
      ? (streamMbps * 1e6 / 8) * 86400
      : imagesPerDay * imageBytes;

  const notes: string[] = [];
  const access = ACCESS_OPTIONS.find((a) => a.value === input.accessMode);
  if (access) notes.push(`接入方式：${access.label} — ${access.hint}`);

  if (input.workMode === "snapshot") {
    notes.push(`抓拍间隔 ${interval}s，约 ${imagesPerCamPerDay.toFixed(0)} 张/路·天`);
  } else {
    notes.push(`持续码流按 H.264 典型码率估算（可按现场码率改自定义）`);
  }

  if (input.accessMode === "http" && input.workMode === "stream") {
    notes.push("HTTP 接入通常更适合抓拍模式；持续流请核对是否走 WebSocket/私有协议");
  }
  if (input.accessMode === "rtsp" && input.workMode === "snapshot") {
    notes.push("RTSP 也可抽帧落图；带宽峰值仍可能接近码流瞬时值");
  }

  return {
    imageBytes,
    imagesPerDay,
    totalImages,
    rawStorageBytes,
    storageWithRedundancyBytes,
    snapshotAvgMbps,
    streamMbps,
    payloadMbps,
    dailyTrafficBytes,
    nicHint: suggestNic(payloadMbps, input.workMode),
    diskHint: suggestDisk(storageWithRedundancyBytes),
    cpuHint: suggestCpu(cameras, input.workMode),
    memHint: suggestMem(cameras, input.workMode),
    notes,
  };
}

function suggestNic(mbps: number, mode: WorkMode): string {
  const headroom = mbps * (mode === "stream" ? 1.5 : 2);
  if (headroom <= 80) return "千兆网卡 ×1（建议预留 50% 余量）";
  if (headroom <= 400) return "千兆网卡 ×2 或 2.5G（分流/聚合）";
  if (headroom <= 800) return "10GbE 接入交换机上行";
  return "多口 10GbE / 专网分区，避免与业务网争用";
}

function suggestDisk(bytes: number): string {
  const tb = fromBytes(bytes, "TB");
  if (tb <= 0.5) return "系统盘外挂 ≥ 1 TB SSD（热数据）即可起步";
  if (tb <= 4) return `建议可用容量 ≥ ${Math.ceil(tb * 1.3)} TB（含文件系统余量）`;
  if (tb <= 20) return `建议磁盘阵列可用 ≥ ${Math.ceil(tb * 1.3)} TB，冷热分层`;
  return `规模较大：可用 ≥ ${Math.ceil(tb * 1.3)} TB，考虑对象存储/归档分级`;
}

function suggestCpu(cameras: number, mode: WorkMode): string {
  if (cameras <= 0) return "—";
  if (mode === "snapshot") {
    if (cameras <= 100) return "8 核级即可支撑定时抓拍与轻量推理网关";
    if (cameras <= 400) return "16 核级；识人推理建议独立 GPU/推理节点";
    return "32 核+，采集与推理分离部署";
  }
  if (cameras <= 32) return "8～16 核（含轻量解码）";
  if (cameras <= 128) return "16～32 核，解码与业务进程隔离";
  return "多节点分流解码；单机不建议硬扛全部码流";
}

function suggestMem(cameras: number, mode: WorkMode): string {
  if (cameras <= 0) return "—";
  const base = mode === "stream" ? 16 : 8;
  const extra = Math.ceil(cameras / (mode === "stream" ? 32 : 80)) * 8;
  const gb = Math.min(256, base + extra);
  return `建议内存 ≥ ${gb} GB（含 OS/缓存余量）`;
}
