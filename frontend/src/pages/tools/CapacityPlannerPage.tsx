import { Alert, Card, Col, Divider, Form, InputNumber, Radio, Row, Select, Space, Typography } from "antd";
import { useMemo, useState } from "react";
import { EmptyState, PageHeader } from "@/components/kit";
import { perm } from "@/auth/types";
import { pageAuth } from "@/pages/tools/CapacityPlannerPage.auth";
import {
  ACCESS_OPTIONS,
  BYTE_UNITS,
  RESOLUTION_PRESETS,
  calcCapacity,
  formatBytes,
  formatMbps,
  type AccessMode,
  type ByteUnit,
  type CapacityInput,
  type ResolutionKey,
  type WorkMode,
} from "@/pages/tools/capacityMath";
import { usePermission } from "@/permissions";

const defaultInput: CapacityInput = {
  workMode: "snapshot",
  accessMode: "http",
  cameraCount: 400,
  resolution: "1080p",
  customJpegBytes: 500,
  customJpegUnit: "KB",
  customBitrateMbps: 4,
  intervalSec: 60,
  retainDays: 30,
  redundancy: 1.3,
  overrideImageSize: false,
  imageSizeValue: 450,
  imageSizeUnit: "KB",
  useManualCount: false,
  manualImageCount: 0,
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {label}
      </Typography.Text>
      <div style={{ fontSize: 22, fontWeight: 650, lineHeight: 1.3 }}>{value}</div>
      {hint ? (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {hint}
        </Typography.Text>
      ) : null}
    </div>
  );
}

export default function CapacityPlannerPage() {
  const { hasPermission } = usePermission();
  const canView = hasPermission(perm(pageAuth, "view"));
  const [input, setInput] = useState<CapacityInput>(defaultInput);
  const [displayUnit, setDisplayUnit] = useState<ByteUnit>("TB");

  const result = useMemo(() => calcCapacity(input), [input]);

  const patch = (partial: Partial<CapacityInput>) => setInput((prev) => ({ ...prev, ...partial }));

  if (!canView) {
    return (
      <div>
        <PageHeader title="容量测算" />
        <EmptyState description="无查看权限" />
      </div>
    );
  }

  const resOptions = [
    ...Object.entries(RESOLUTION_PRESETS).map(([value, meta]) => ({
      value: value as ResolutionKey,
      label: `${meta.label}（约 ${formatBytes(meta.jpegBytes, "KB", 0)} / ${meta.h264Mbps} Mbps）`,
    })),
    { value: "custom" as ResolutionKey, label: "自定义" },
  ];

  return (
    <div>
      <PageHeader
        title="容量测算"
        subtitle="估算抓拍/码流场景下的磁盘、带宽与服务器配置；结果为工程经验值，落地前请按实测校准"
        extra={
          <Space>
            <Typography.Text type="secondary">总大小单位</Typography.Text>
            <Select
              style={{ width: 100 }}
              value={displayUnit}
              options={BYTE_UNITS.filter((u) => u !== "B").map((u) => ({ value: u, label: u }))}
              onChange={(u) => setDisplayUnit(u)}
            />
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card title="输入参数" size="small">
            <Form layout="vertical">
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item label="工作模式" required>
                    <Radio.Group
                      value={input.workMode}
                      onChange={(e) => patch({ workMode: e.target.value as WorkMode })}
                      optionType="button"
                      buttonStyle="solid"
                      options={[
                        { value: "snapshot", label: "定时抓拍" },
                        { value: "stream", label: "持续码流" },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="摄像头接入方式" required>
                    <Select
                      value={input.accessMode}
                      options={ACCESS_OPTIONS.map((a) => ({ value: a.value, label: a.label }))}
                      onChange={(v: AccessMode) => patch({ accessMode: v })}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="摄像头路数" required>
                    <InputNumber
                      min={0}
                      style={{ width: "100%" }}
                      value={input.cameraCount}
                      onChange={(v) => patch({ cameraCount: Number(v) || 0 })}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="分辨率" required>
                    <Select
                      value={input.resolution}
                      options={resOptions}
                      onChange={(v: ResolutionKey) => patch({ resolution: v })}
                    />
                  </Form.Item>
                </Col>

                {input.resolution === "custom" && (
                  <>
                    <Col xs={24} md={12}>
                      <Form.Item label="自定义单图大小">
                        <Space.Compact style={{ width: "100%" }}>
                          <InputNumber
                            min={0}
                            style={{ width: "70%" }}
                            value={input.customJpegBytes}
                            onChange={(v) => patch({ customJpegBytes: Number(v) || 0 })}
                          />
                          <Select
                            style={{ width: "30%" }}
                            value={input.customJpegUnit}
                            options={BYTE_UNITS.filter((u) => u !== "PB").map((u) => ({ value: u, label: u }))}
                            onChange={(u: ByteUnit) => patch({ customJpegUnit: u })}
                          />
                        </Space.Compact>
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item label="自定义码流码率 (Mbps)">
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          value={input.customBitrateMbps}
                          onChange={(v) => patch({ customBitrateMbps: Number(v) || 0 })}
                        />
                      </Form.Item>
                    </Col>
                  </>
                )}

                <Col xs={24} md={12}>
                  <Form.Item label="覆盖单图大小（可选）">
                    <Radio.Group
                      value={input.overrideImageSize}
                      onChange={(e) => patch({ overrideImageSize: e.target.value as boolean })}
                      options={[
                        { value: false, label: "跟分辨率" },
                        { value: true, label: "手动指定" },
                      ]}
                    />
                  </Form.Item>
                </Col>
                {input.overrideImageSize && (
                  <Col xs={24} md={12}>
                    <Form.Item label="单图大小">
                      <Space.Compact style={{ width: "100%" }}>
                        <InputNumber
                          min={0}
                          style={{ width: "70%" }}
                          value={input.imageSizeValue}
                          onChange={(v) => patch({ imageSizeValue: Number(v) || 0 })}
                        />
                        <Select
                          style={{ width: "30%" }}
                          value={input.imageSizeUnit}
                          options={BYTE_UNITS.filter((u) => u !== "PB" && u !== "B").map((u) => ({
                            value: u,
                            label: u,
                          }))}
                          onChange={(u: ByteUnit) => patch({ imageSizeUnit: u })}
                        />
                      </Space.Compact>
                    </Form.Item>
                  </Col>
                )}

                {input.workMode === "snapshot" && (
                  <Col xs={24} md={12}>
                    <Form.Item label="抓拍间隔（秒）" required>
                      <InputNumber
                        min={1}
                        style={{ width: "100%" }}
                        value={input.intervalSec}
                        onChange={(v) => patch({ intervalSec: Number(v) || 60 })}
                      />
                    </Form.Item>
                  </Col>
                )}

                <Col xs={24} md={12}>
                  <Form.Item label="保留天数" required>
                    <InputNumber
                      min={0}
                      style={{ width: "100%" }}
                      value={input.retainDays}
                      onChange={(v) => patch({ retainDays: Number(v) || 0 })}
                      disabled={input.useManualCount}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="冗余系数（RAID/备份）" tooltip="1.3 表示额外预留约 30%">
                    <InputNumber
                      min={1}
                      step={0.1}
                      style={{ width: "100%" }}
                      value={input.redundancy}
                      onChange={(v) => patch({ redundancy: Number(v) || 1 })}
                    />
                  </Form.Item>
                </Col>

                <Col span={24}>
                  <Form.Item label="图片数量来源">
                    <Radio.Group
                      value={input.useManualCount}
                      onChange={(e) => patch({ useManualCount: e.target.value as boolean })}
                      options={[
                        { value: false, label: "按路数 × 频率 × 天数" },
                        { value: true, label: "直接输入总张数" },
                      ]}
                    />
                  </Form.Item>
                </Col>
                {input.useManualCount && (
                  <Col xs={24} md={12}>
                    <Form.Item label="总图片数量">
                      <InputNumber
                        min={0}
                        style={{ width: "100%" }}
                        value={input.manualImageCount}
                        onChange={(v) => patch({ manualImageCount: Number(v) || 0 })}
                      />
                    </Form.Item>
                  </Col>
                )}
              </Row>
            </Form>
          </Card>
        </Col>

        <Col xs={24} xl={10}>
          <Card title="测算结果" size="small" style={{ marginBottom: 16 }}>
            <Stat
              label="单图大小"
              value={formatBytes(result.imageBytes, displayUnit === "PB" ? "MB" : undefined)}
            />
            <Stat
              label="总图片数"
              value={result.totalImages.toLocaleString()}
              hint={
                input.useManualCount
                  ? "手动张数"
                  : `约 ${result.imagesPerDay.toLocaleString(undefined, { maximumFractionDigits: 0 })} 张/天`
              }
            />
            <Stat
              label="原始占用"
              value={formatBytes(result.rawStorageBytes, displayUnit)}
            />
            <Stat
              label="含冗余总占用"
              value={formatBytes(result.storageWithRedundancyBytes, displayUnit)}
              hint={`冗余系数 ×${input.redundancy}`}
            />
            <Divider style={{ margin: "8px 0 16px" }} />
            <Stat
              label="载荷带宽"
              value={formatMbps(result.payloadMbps)}
              hint={
                input.workMode === "stream"
                  ? `持续码流合计 ${formatMbps(result.streamMbps)}`
                  : `抓拍日均约 ${formatMbps(result.snapshotAvgMbps)}（峰值可能更高）`
              }
            />
            <Stat label="日流量" value={formatBytes(result.dailyTrafficBytes, displayUnit)} />
          </Card>

          <Card title="服务器配置建议" size="small">
            <Stat label="磁盘" value={result.diskHint} />
            <Stat label="网络" value={result.nicHint} />
            <Stat label="CPU" value={result.cpuHint} />
            <Stat label="内存" value={result.memHint} />
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 8 }}
              message="说明"
              description={
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {result.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                  <li>未含数据库、日志、模型权重与系统盘；生产请另加余量。</li>
                </ul>
              }
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
