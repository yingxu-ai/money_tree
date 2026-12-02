import {
  Button,
  Card,
  Col,
  Collapse,
  Drawer,
  Progress,
  Row,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LineChart, PieChart } from "@/charts";
import { PageHeader } from "@/components/kit";
import { useRequest } from "@/hooks/useRequest";
import {
  fetchExecCockpit,
  fetchExecCockpitOrders,
  type ExecCockpitOrderRow,
  type ExecCockpitProductRow,
  type ExecCockpitRiskItem,
  type ExecGranularity,
  type ExecProductionMode,
} from "@/modules/production-progress/api/progress";

function modeLabel(mode?: string | null) {
  return mode === "line" ? "流水线" : "离散工序";
}

function modeTag(mode?: string | null) {
  return mode === "line" ? <Tag color="blue">流水线</Tag> : <Tag>离散工序</Tag>;
}

function KpiCell({
  title,
  value,
  suffix,
  danger,
  active,
  onClick,
}: {
  title: string;
  value: ReactNode;
  suffix?: string;
  danger?: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  const color = danger ? "#b91c1c" : "#0f172a";
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: "100%",
        textAlign: "left",
        cursor: onClick ? "pointer" : "default",
        background: danger ? "#fef2f2" : "#fff",
        border: `1px solid ${active ? (danger ? "#b91c1c" : "#94a3b8") : danger ? "#fecaca" : "#e2e8f0"}`,
        borderRadius: 10,
        padding: "16px 18px",
        minHeight: 104,
      }}
    >
      <div style={{ fontSize: 13, color: "#64748b", marginBottom: 8 }}>{title}</div>
      <div style={{ fontSize: 32, fontWeight: 750, color, lineHeight: 1.1 }}>
        {value}
        {suffix ? (
          <span style={{ fontSize: 14, fontWeight: 500, marginLeft: 6, color: "#64748b" }}>
            {suffix}
          </span>
        ) : null}
      </div>
    </button>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography.Title level={5} style={{ margin: "0 0 12px" }}>
      {children}
    </Typography.Title>
  );
}

/** 经营驾驶舱：多产品统一汇总，模式统一呈现，风险优先。 */
export default function ExecCockpitPage() {
  const navigate = useNavigate();
  const [granularity, setGranularity] = useState<ExecGranularity>("day");
  const [trendMetric, setTrendMetric] = useState<"efficiency" | "standard">("efficiency");
  const [focusRisk, setFocusRisk] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState("订单列表");
  const [orderFilter, setOrderFilter] = useState<{
    product_id?: string;
    production_mode?: ExecProductionMode | string;
    risk_only?: boolean;
  }>({});

  const { data, loading, refresh } = useRequest(
    () => fetchExecCockpit({ granularity }),
    { immediate: true, deps: [granularity] },
  );

  const {
    data: orderData,
    loading: orderLoading,
    refresh: refreshOrders,
  } = useRequest(
    () =>
      drawerOpen
        ? fetchExecCockpitOrders(orderFilter)
        : Promise.resolve({ as_of: "", items: [], total: 0 }),
    { immediate: true, deps: [drawerOpen, orderFilter] },
  );

  const kpi = data?.kpi;
  const products = data?.products ?? [];
  const risks = data?.delivery_risks ?? [];
  const shownRisks = focusRisk ? risks.filter((r) => r.level === "high") : risks;
  const quality = data?.quality;
  const modeDist = data?.mode_distribution;
  const nearDays = data?.config?.near_days ?? 3;

  const trendPoints = useMemo(() => {
    const points = data?.efficiency_trend?.points ?? [];
    return points.map((p) => ({
      label: p.label || p.bucket,
      value:
        trendMetric === "efficiency"
          ? Number(p.efficiency_pct ?? 0)
          : Number(p.standard_hours ?? 0),
    }));
  }, [data?.efficiency_trend?.points, trendMetric]);

  const modePieData = useMemo(() => {
    const discrete = modeDist?.discrete_orders ?? 0;
    const line = modeDist?.line_orders ?? 0;
    return [
      { label: "离散工序", value: discrete },
      { label: "流水线", value: line },
    ].filter((p) => p.value > 0);
  }, [modeDist]);

  const openOrders = (opts: {
    title: string;
    product_id?: string;
    production_mode?: ExecProductionMode | string;
    risk_only?: boolean;
  }) => {
    setDrawerTitle(opts.title);
    setOrderFilter({
      product_id: opts.product_id,
      production_mode: opts.production_mode,
      risk_only: opts.risk_only,
    });
    setDrawerOpen(true);
  };

  const goOrderDetail = (row: ExecCockpitOrderRow | ExecCockpitRiskItem) => {
    const mode = "production_mode" in row ? row.production_mode : undefined;
    const orderId = row.order_id;
    const path =
      "detail_path" in row && row.detail_path
        ? row.detail_path
        : mode === "line"
          ? `/production-progress/daily?product=${encodeURIComponent(
              ("product_name" in row && row.product_name) || "",
            )}`
          : `/production-progress/analysis?focus=order&id=${encodeURIComponent(orderId)}`;
    navigate(path);
  };

  return (
    <div>
      <PageHeader
        title="经营驾驶舱"
        subtitle={`全厂 · 经营概况${data?.as_of ? `（${data.as_of}）` : ""}`}
        extra={
          <Space wrap>
            <Button onClick={() => refresh()} loading={loading}>
              刷新
            </Button>
            <Link to="/production-progress/manage">生产驾驶舱</Link>
          </Space>
        }
      />

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}>
          <KpiCell
            title="进行中订单"
            value={kpi?.in_progress_orders ?? "—"}
            onClick={() => openOrders({ title: "进行中订单" })}
          />
        </Col>
        <Col xs={12} md={6}>
          <KpiCell
            title="延期风险订单"
            value={kpi?.delay_risk_orders ?? "—"}
            danger={(kpi?.delay_risk_orders ?? 0) > 0}
            active={focusRisk}
            onClick={() => {
              setFocusRisk(true);
              openOrders({ title: "延期风险订单", risk_only: true });
            }}
          />
        </Col>
        <Col xs={12} md={6}>
          <KpiCell
            title={`临期订单（${nearDays} 日内）`}
            value={kpi?.near_orders ?? "—"}
            danger={(kpi?.near_orders ?? 0) > 0}
            onClick={() => openOrders({ title: "临期相关订单", risk_only: true })}
          />
        </Col>
        <Col xs={12} md={6}>
          <KpiCell
            title="进度落后占比"
            value={kpi?.behind_order_pct != null ? kpi.behind_order_pct : "—"}
            suffix="%"
            danger={(kpi?.behind_orders ?? 0) > 0}
            onClick={() => openOrders({ title: "进度落后订单", risk_only: true })}
          />
        </Col>
      </Row>

      <Card size="small" style={{ marginBottom: 16 }} loading={loading}>
        <SectionTitle>一、各产品生产情况</SectionTitle>
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          已完成/进度按质检合格口径；点击产品查看其全部订单。
        </Typography.Paragraph>
        <Table<ExecCockpitProductRow>
          rowKey={(r) => `${r.product_id}-${r.production_mode}`}
          size="small"
          pagination={false}
          dataSource={products}
          onRow={(row) => ({
            style: { cursor: "pointer" },
            onClick: () =>
              openOrders({
                title: `${row.product_name} · 生产订单`,
                product_id: row.product_id,
              }),
          })}
          columns={[
            {
              title: "产品",
              dataIndex: "product_name",
              render: (v, row) => (
                <Space>
                  <Typography.Link>{v}</Typography.Link>
                  {modeTag(row.production_mode)}
                </Space>
              ),
            },
            { title: "计划", dataIndex: "plan_qty", width: 100 },
            { title: "已完成", dataIndex: "done_qty", width: 100 },
            {
              title: "进度",
              dataIndex: "progress_pct",
              width: 180,
              render: (v) =>
                v == null ? (
                  "—"
                ) : (
                  <Space>
                    <Progress
                      percent={Number(v)}
                      size="small"
                      style={{ width: 100, margin: 0 }}
                    />
                    <span>{v}%</span>
                  </Space>
                ),
            },
            {
              title: "订单数",
              dataIndex: "order_count",
              width: 80,
              render: (v) => v ?? "—",
            },
          ]}
          locale={{ emptyText: "暂无进行中产品" }}
        />
      </Card>

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={24} md={10}>
          <Card size="small" loading={loading} style={{ height: "100%" }}>
            <SectionTitle>二、生产模式分布</SectionTitle>
            <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
              按进行中订单数看结构；点下方标签筛选订单，不进入第二套看板。
            </Typography.Paragraph>
            {modePieData.length === 0 ? (
              <Typography.Text type="secondary">暂无进行中订单</Typography.Text>
            ) : (
              <>
                <PieChart data={modePieData} height={220} loading={loading} />
                <Space wrap style={{ marginTop: 8 }}>
                  <Button
                    size="small"
                    onClick={() =>
                      openOrders({
                        title: "离散工序生产 · 订单",
                        production_mode: "discrete",
                      })
                    }
                  >
                    离散 {modeDist?.discrete_orders ?? 0}
                  </Button>
                  <Button
                    size="small"
                    onClick={() =>
                      openOrders({
                        title: "流水线生产 · 订单",
                        production_mode: "line",
                      })
                    }
                  >
                    流水线 {modeDist?.line_orders ?? 0}
                  </Button>
                </Space>
              </>
            )}
          </Card>
        </Col>
        <Col xs={24} md={14}>
          <Card size="small" loading={loading} style={{ height: "100%" }}>
            <SectionTitle>三、订单交付风险</SectionTitle>
            <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
              含逾期、临期落后、停滞等；点订单进入对应模式详情。
            </Typography.Paragraph>
            {shownRisks.length === 0 ? (
              <Typography.Text type="secondary">暂无交付风险</Typography.Text>
            ) : (
              <Space direction="vertical" style={{ width: "100%" }} size={10}>
                {shownRisks.map((r) => (
                  <button
                    key={`${r.order_id}-${r.level}`}
                    type="button"
                    onClick={() => goOrderDetail(r)}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "10px 12px",
                      border: "1px solid #e2e8f0",
                      borderRadius: 8,
                      background: r.level === "high" ? "#fef2f2" : "#fff7ed",
                      cursor: "pointer",
                    }}
                  >
                    <Space wrap>
                      <Tag color={r.level === "high" ? "red" : "orange"}>
                        {r.level === "high" ? "高风险" : "关注"}
                      </Tag>
                      {modeTag(r.production_mode)}
                      <Typography.Text strong>
                        {r.order_code || r.order_id}
                      </Typography.Text>
                      <Typography.Text type="secondary">
                        {r.reason || "—"}
                      </Typography.Text>
                    </Space>
                  </button>
                ))}
              </Space>
            )}
          </Card>
        </Col>
      </Row>

      <Card size="small" style={{ marginBottom: 16 }} loading={loading}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 8,
          }}
        >
          <SectionTitle>四、生产效率趋势</SectionTitle>
          <Space wrap size={8}>
            <Segmented
              size="small"
              value={granularity}
              onChange={(v) => setGranularity(v as ExecGranularity)}
              options={[
                { label: "按日", value: "day" },
                { label: "按周", value: "week" },
                { label: "按月", value: "month" },
              ]}
            />
            <Segmented
              size="small"
              value={trendMetric}
              onChange={(v) => setTrendMetric(v as "efficiency" | "standard")}
              options={[
                { label: "效率%", value: "efficiency" },
                { label: "标准工作量", value: "standard" },
              ]}
            />
          </Space>
        </div>
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          「按日 / 按周 / 按月」只切换本图横轴；看走势，不看混算的今日件数/人时。
          全厂先加总标准与实际再算比值；流水线标准按合格×单件标准工时，实际为人工工时。
        </Typography.Paragraph>
        <LineChart
          data={trendPoints}
          unit={trendMetric === "efficiency" ? "%" : "h"}
          height={260}
          loading={loading}
        />
      </Card>

      <Collapse
        style={{ marginBottom: 16 }}
        items={[
          {
            key: "quality",
            label: "五、质量情况（参考，默认折叠）",
            children: (
              <>
                <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
                  全厂混算的「今日」质量仅作参考；多产品工厂请下钻到产品/订单再看。
                  数据不足时可能为空。
                </Typography.Paragraph>
                <Row gutter={12}>
                  <Col span={8}>
                    <div style={{ color: "#64748b", fontSize: 13 }}>今日合格率</div>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>
                      {quality?.pass_rate != null ? `${quality.pass_rate}%` : "—"}
                    </div>
                  </Col>
                  <Col span={8}>
                    <div style={{ color: "#64748b", fontSize: 13 }}>今日不良数量</div>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>
                      {quality?.defect_qty ?? "—"}
                    </div>
                  </Col>
                  <Col span={8}>
                    <div style={{ color: "#64748b", fontSize: 13 }}>今日返工数量</div>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>
                      {quality?.rework_qty ?? "—"}
                    </div>
                  </Col>
                </Row>
              </>
            ),
          },
        ]}
      />

      <Drawer
        title={drawerTitle}
        width={720}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        extra={
          <Button size="small" onClick={() => refreshOrders()} loading={orderLoading}>
            刷新
          </Button>
        }
      >
        <Table<ExecCockpitOrderRow>
          rowKey="order_id"
          size="small"
          loading={orderLoading}
          dataSource={orderData?.items ?? []}
          pagination={{ pageSize: 10 }}
          onRow={(row) => ({
            style: { cursor: "pointer" },
            onClick: () => goOrderDetail(row),
          })}
          columns={[
            {
              title: "订单",
              dataIndex: "order_code",
              render: (v, row) => (
                <div>
                  <div>{v || row.order_id}</div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {row.order_name}
                  </Typography.Text>
                </div>
              ),
            },
            {
              title: "模式",
              dataIndex: "production_mode",
              width: 100,
              render: (v) => modeTag(v),
            },
            {
              title: "计划/完成",
              width: 110,
              render: (_, row) => `${row.plan_qty ?? "—"} / ${row.done_qty ?? "—"}`,
            },
            {
              title: "进度",
              dataIndex: "progress_pct",
              width: 90,
              render: (v) => (v == null ? "—" : `${v}%`),
            },
            {
              title: "交期",
              dataIndex: "due_date",
              width: 110,
              render: (v, row) => (
                <div>
                  <div>{v || "—"}</div>
                  {typeof row.days_to_due === "number" ? (
                    <Typography.Text
                      type={row.days_to_due < 0 ? "danger" : "secondary"}
                      style={{ fontSize: 12 }}
                    >
                      {row.days_to_due < 0
                        ? `逾 ${-row.days_to_due} 天`
                        : `剩 ${row.days_to_due} 天`}
                    </Typography.Text>
                  ) : null}
                </div>
              ),
            },
            {
              title: "风险",
              dataIndex: "risk_level",
              width: 90,
              render: (v, row) =>
                v === "high" ? (
                  <Tag color="red">高风险</Tag>
                ) : v === "watch" ? (
                  <Tag color="orange">关注</Tag>
                ) : (
                  <Typography.Text type="secondary">{row.risk_reason || "—"}</Typography.Text>
                ),
            },
          ]}
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
          点击订单进入对应详情：{modeLabel("discrete")}走进度分析，流水线走日报/质检。
        </Typography.Paragraph>
      </Drawer>
    </div>
  );
}
