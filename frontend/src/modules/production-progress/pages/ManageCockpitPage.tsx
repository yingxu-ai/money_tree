import {
  Button,
  Card,
  Col,
  Drawer,
  Progress,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/kit";
import { useRequest } from "@/hooks/useRequest";
import {
  fetchManageCockpit,
  fetchManageLineDetail,
  fetchShopFloorProgressDetail,
  type ManageCockpitExceptionGroup,
  type ManageCockpitExceptionItem,
  type ManageCockpitOrderRow,
  type ManageCockpitProductRow,
} from "@/modules/production-progress/api/progress";

function modeTag(mode?: string | null) {
  return mode === "line" ? <Tag color="blue">流水线</Tag> : <Tag>离散</Tag>;
}

function levelColor(level?: string) {
  if (level === "high") return "#b91c1c";
  if (level === "pending") return "#1d4ed8";
  return "#b45309";
}

function levelBg(level?: string) {
  if (level === "high") return "#fef2f2";
  if (level === "pending") return "#eff6ff";
  return "#fffbeb";
}

function KpiCell({
  title,
  value,
  suffix,
  note,
}: {
  title: string;
  value: ReactNode;
  suffix?: string;
  note?: string;
}) {
  return (
    <div
      style={{
        width: "100%",
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 10,
        padding: "16px 18px",
        minHeight: 108,
      }}
    >
      <div style={{ fontSize: 13, color: "#64748b", marginBottom: 8 }}>{title}</div>
      <div style={{ fontSize: 30, fontWeight: 750, color: "#0f172a", lineHeight: 1.1 }}>
        {value}
        {suffix ? (
          <span style={{ fontSize: 14, fontWeight: 500, marginLeft: 6, color: "#64748b" }}>
            {suffix}
          </span>
        ) : null}
      </div>
      {note ? (
        <Typography.Text type="secondary" style={{ fontSize: 11, display: "block", marginTop: 6 }}>
          {note}
        </Typography.Text>
      ) : null}
    </div>
  );
}

function SectionTitle({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 12,
        marginBottom: 12,
        flexWrap: "wrap",
      }}
    >
      <Typography.Title level={5} style={{ margin: 0 }}>
        {children}
      </Typography.Title>
      {extra}
    </div>
  );
}

function OrderProgressBlock({ row }: { row: ManageCockpitOrderRow }) {
  const plan = row.plan_qty;
  const finished = row.finished_good_qty ?? 0;
  const finishedPct = row.finished_progress_pct;
  const processPct = row.process_progress_pct;
  const isLine = row.production_mode === "line";

  if (finishedPct != null) {
    return (
      <div>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {isLine ? "质检合格" : "成品完成"} {finished}
          {plan != null ? ` / ${plan} 件` : " 件"}
        </Typography.Text>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
          <Progress percent={Number(finishedPct)} size="small" style={{ flex: 1, margin: 0 }} />
          <span style={{ fontWeight: 600, minWidth: 48 }}>{finishedPct}%</span>
        </div>
      </div>
    );
  }

  if (processPct != null) {
    return (
      <div>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          成品完成 {finished}
          {plan != null ? ` / ${plan} 件` : " 件"}
        </Typography.Text>
        <div style={{ marginTop: 4 }}>
          <Typography.Text>
            工序进度 <Typography.Text strong>{processPct}%</Typography.Text>
          </Typography.Text>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        成品完成 {finished}
        {plan != null ? ` / ${plan} 件` : " 件"}
      </Typography.Text>
      <div style={{ marginTop: 4 }}>
        <Typography.Text type="secondary">
          {(row.process_qty || 0) > 0 ? `已有工序报工 ${row.process_qty}` : "暂无成品确认 / 工序进度"}
        </Typography.Text>
      </div>
    </div>
  );
}

/** 生产管理驾驶舱 v1.1 */
export default function ManageCockpitPage() {
  const navigate = useNavigate();
  const [productFilter, setProductFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [modeFilter, setModeFilter] = useState<string | undefined>();

  const [orderOpen, setOrderOpen] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [orderMode, setOrderMode] = useState<string>("discrete");

  const [productOpen, setProductOpen] = useState(false);
  const [productName, setProductName] = useState<string | null>(null);

  const [lineOpen, setLineOpen] = useState(false);
  const [lineId, setLineId] = useState<string | null>(null);

  const [excOpen, setExcOpen] = useState(false);
  const [excGroup, setExcGroup] = useState<ManageCockpitExceptionGroup | null>(null);

  const { data, loading, refresh } = useRequest(() => fetchManageCockpit(), {
    immediate: true,
  });

  const { data: orderDetail, loading: orderLoading } = useRequest(
    () =>
      orderOpen && orderId
        ? fetchShopFloorProgressDetail({ scope: "order", id: orderId })
        : Promise.resolve(null),
    { immediate: true, deps: [orderOpen, orderId] },
  );

  const { data: productDetail, loading: productLoading } = useRequest(
    () =>
      productOpen && productName
        ? fetchShopFloorProgressDetail({ scope: "product", id: productName })
        : Promise.resolve(null),
    { immediate: true, deps: [productOpen, productName] },
  );

  const { data: lineDetail, loading: lineLoading } = useRequest(
    () =>
      lineOpen && lineId
        ? fetchManageLineDetail(lineId, data?.as_of)
        : Promise.resolve(null),
    { immediate: true, deps: [lineOpen, lineId, data?.as_of] },
  );

  const kpi = data?.kpi;
  const products = data?.products ?? [];
  const allOrders = data?.orders ?? [];
  const processes = data?.discrete_processes ?? [];
  const lines = data?.lines ?? [];
  const workforce = data?.workforce;
  const groups = data?.exception_groups ?? [];
  const orderSummary = orderDetail?.summary;
  const productSummary = productDetail?.summary;

  const filteredOrders = useMemo(() => {
    return allOrders.filter((o) => {
      if (productFilter && o.product_name !== productFilter) return false;
      if (statusFilter && o.status !== statusFilter) return false;
      if (modeFilter && o.production_mode !== modeFilter) return false;
      return true;
    });
  }, [allOrders, productFilter, statusFilter, modeFilter]);

  const productOrders = useMemo(
    () => (productName ? allOrders.filter((o) => o.product_name === productName) : []),
    [allOrders, productName],
  );

  const openOrder = (row: ManageCockpitOrderRow) => {
    setOrderId(row.order_id);
    setOrderMode(row.production_mode || "discrete");
    setOrderOpen(true);
  };

  const openProduct = (row: ManageCockpitProductRow) => {
    setProductName(row.product_name);
    setProductOpen(true);
  };

  const openLine = (id: string) => {
    setLineId(id);
    setLineOpen(true);
  };

  const openException = (g: ManageCockpitExceptionGroup) => {
    if (g.link && (!g.items || g.items.length === 0)) {
      navigate(g.link);
      return;
    }
    setExcGroup(g);
    setExcOpen(true);
  };

  const onExceptionItem = (item: ManageCockpitExceptionItem) => {
    if (item.order_id) {
      setExcOpen(false);
      openOrder({
        order_id: item.order_id,
        production_mode: item.production_mode || "discrete",
        order_code: item.object_label,
      });
      return;
    }
    if (item.product_name) {
      setExcOpen(false);
      openProduct({ product_name: item.product_name, today_report_qty: 0 });
      return;
    }
    if (item.link) navigate(item.link);
  };

  return (
    <div>
      <PageHeader
        title="生产驾驶舱"
        subtitle={`全厂 · 今日${data?.as_of ? `（${data.as_of}）` : ""}`}
        extra={
          <Space wrap>
            <Button onClick={() => refresh()} loading={loading}>
              刷新
            </Button>
            <Link to="/production-progress/daily">每日报工</Link>
            <Link to="/production-progress/exec">经营驾驶舱</Link>
          </Space>
        }
      />

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}>
          <KpiCell title="进行中订单" value={kpi?.open_orders ?? "—"} />
        </Col>
        <Col xs={12} md={6}>
          <KpiCell
            title="今日报工人数"
            value={kpi?.today_report_persons ?? "—"}
            suffix="人"
            note="按当天实际参与生产去重"
          />
        </Col>
        <Col xs={12} md={6}>
          <KpiCell title="今日报工次数" value={kpi?.today_report_count ?? "—"} />
        </Col>
        <Col xs={12} md={6}>
          <KpiCell title="今日实际人工工时" value={kpi?.today_labor_hours ?? "—"} suffix="小时" />
        </Col>
      </Row>

      <Card size="small" style={{ marginBottom: 16 }} loading={loading}>
        <SectionTitle>一、各产品生产情况</SectionTitle>
        <Table<ManageCockpitProductRow>
          rowKey="product_name"
          size="small"
          pagination={false}
          dataSource={products}
          onRow={(row) => ({
            style: { cursor: "pointer" },
            onClick: () => openProduct(row),
          })}
          columns={[
            {
              title: "产品",
              dataIndex: "product_name",
              render: (v) => <Typography.Link>{v}</Typography.Link>,
            },
            {
              title: "今日报工产量",
              dataIndex: "today_report_qty",
              width: 140,
              render: (v) => (v != null ? v : "—"),
            },
            {
              title: "成品合格数",
              dataIndex: "today_good_qty",
              width: 140,
              render: (v, row) =>
                row.has_finished_today && v != null ? (
                  v
                ) : (
                  <Typography.Text type="secondary">—</Typography.Text>
                ),
            },
          ]}
          locale={{ emptyText: "今日暂无产品产出" }}
        />
        <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
          报工产量与成品合格分列；当日未做成品确认的产品不显示合格数。
        </Typography.Text>
      </Card>

      <Card size="small" style={{ marginBottom: 16 }} loading={loading}>
        <SectionTitle
          extra={
            <Space wrap>
              <Select
                allowClear
                placeholder="产品"
                style={{ minWidth: 140 }}
                value={productFilter}
                onChange={setProductFilter}
                options={(data?.filters?.products || []).map((p) => ({ label: p, value: p }))}
              />
              <Select
                allowClear
                placeholder="订单状态"
                style={{ minWidth: 120 }}
                value={statusFilter}
                onChange={setStatusFilter}
                options={(data?.filters?.statuses || []).map((s) => ({
                  label: allOrders.find((o) => o.status === s)?.status_label || s,
                  value: s,
                }))}
              />
              <Select
                allowClear
                placeholder="生产模式"
                style={{ minWidth: 120 }}
                value={modeFilter}
                onChange={setModeFilter}
                options={[
                  { label: "离散", value: "discrete" },
                  { label: "流水线", value: "line" },
                ]}
              />
            </Space>
          }
        >
          二、生产订单进度
        </SectionTitle>
        <Row gutter={[12, 12]}>
          {filteredOrders.map((row) => (
            <Col xs={24} md={12} xl={8} key={row.order_id}>
              <button
                type="button"
                onClick={() => openOrder(row)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  border: "1px solid #e2e8f0",
                  borderRadius: 10,
                  padding: "14px 16px",
                  background: "#fff",
                  cursor: "pointer",
                  minHeight: 128,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <div>
                    <Typography.Text strong>
                      {row.order_code || row.order_id} · {row.product_name}
                    </Typography.Text>
                    <div style={{ marginTop: 4 }}>
                      <Tag>{row.status_label || "生产中"}</Tag>
                      {modeTag(row.production_mode)}
                    </div>
                  </div>
                </div>
                <div style={{ marginTop: 12 }}>
                  <OrderProgressBlock row={row} />
                </div>
              </button>
            </Col>
          ))}
          {filteredOrders.length === 0 ? (
            <Col span={24}>
              <Typography.Text type="secondary">暂无符合筛选的订单</Typography.Text>
            </Col>
          ) : null}
        </Row>
        <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 10 }}>
          成品完成率与工序进度分列展示，不以工序综合进度冒充订单成品完成率。
        </Typography.Text>
      </Card>

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={24} md={12}>
          <Card size="small" loading={loading} style={{ height: "100%" }}>
            <SectionTitle>三、离散工序生产</SectionTitle>
            <Table
              rowKey="process_name"
              size="small"
              pagination={false}
              dataSource={processes}
              columns={[
                { title: "工序", dataIndex: "process_name" },
                {
                  title: "今日完成量",
                  dataIndex: "today_qty",
                  width: 110,
                  render: (v) => (v != null ? v : "—"),
                },
                {
                  title: "标准工作量",
                  dataIndex: "standard_hours",
                  width: 120,
                  render: (v) =>
                    v != null ? (
                      `${v} 小时`
                    ) : (
                      <Typography.Text type="secondary">—</Typography.Text>
                    ),
                },
              ]}
              locale={{ emptyText: "今日暂无离散工序报工" }}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
              标准工作量为当日已完成工作的定额工时，不是整单标准工时。
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card size="small" loading={loading} style={{ height: "100%" }}>
            <SectionTitle>三、流水线生产</SectionTitle>
            <Table
              rowKey="line_id"
              size="small"
              pagination={false}
              dataSource={lines}
              onRow={(row) => ({
                style: { cursor: "pointer" },
                onClick: () => openLine(row.line_id),
              })}
              columns={[
                {
                  title: "生产线",
                  dataIndex: "line_name",
                  render: (v) => <Typography.Link>{v}</Typography.Link>,
                },
                {
                  title: "循环次数",
                  dataIndex: "cycle_count",
                  width: 100,
                  render: (v) =>
                    v != null ? (
                      `${v} 圈`
                    ) : (
                      <Typography.Text type="secondary">—</Typography.Text>
                    ),
                },
                {
                  title: "合格数量",
                  dataIndex: "today_good_qty",
                  width: 100,
                  render: (v) => (v != null ? `${v} 件` : "—"),
                },
              ]}
              locale={{ emptyText: "暂无流水线产出（v1 按班组）" }}
            />
          </Card>
        </Col>
      </Row>

      <Card size="small" style={{ marginBottom: 16 }} loading={loading}>
        <SectionTitle
          extra={
            <Button type="link" onClick={() => navigate("/production-progress/daily")}>
              查看人员/报工详情
            </Button>
          }
        >
          四、人员与设备情况
        </SectionTitle>
        <Row gutter={[16, 16]}>
          <Col xs={24} md={12}>
            <Typography.Text type="secondary">人员情况</Typography.Text>
            <Row gutter={12} style={{ marginTop: 8 }}>
              <Col span={12}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>
                  {workforce?.today_report_persons ?? "—"}
                  <span style={{ fontSize: 13, fontWeight: 500, color: "#64748b", marginLeft: 6 }}>
                    今日报工人数
                  </span>
                </div>
              </Col>
              <Col span={12}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>
                  {workforce?.today_labor_hours ?? "—"}
                  <span style={{ fontSize: 13, fontWeight: 500, color: "#64748b", marginLeft: 6 }}>
                    实际人工工时
                  </span>
                </div>
              </Col>
            </Row>
          </Col>
          <Col xs={24} md={12}>
            <Typography.Text type="secondary">设备情况</Typography.Text>
            <Row gutter={12} style={{ marginTop: 8 }}>
              <Col span={8}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{workforce?.equipment_total ?? "—"}</div>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  设备总数
                </Typography.Text>
              </Col>
              <Col span={8}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>
                  {workforce?.equipment_active ?? "—"}
                </div>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  有生产记录
                </Typography.Text>
              </Col>
              <Col span={8}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{workforce?.equipment_idle ?? "—"}</div>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  无生产记录
                </Typography.Text>
              </Col>
            </Row>
            <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
              {workforce?.equipment_note || "无生产记录不等于设备故障"}
            </Typography.Text>
          </Col>
        </Row>
      </Card>

      <Card size="small" loading={loading}>
        <SectionTitle>五、生产异常与待处理事项</SectionTitle>
        <Row gutter={[12, 12]}>
          {groups.map((g) => (
            <Col xs={12} md={6} key={g.type}>
              <button
                type="button"
                onClick={() => openException(g)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  border: `1px solid ${levelColor(g.level)}33`,
                  background: levelBg(g.level),
                  borderRadius: 10,
                  padding: "14px 16px",
                  cursor: "pointer",
                  minHeight: 100,
                }}
              >
                <Tag color={g.level === "high" ? "red" : g.level === "pending" ? "blue" : "orange"}>
                  {g.level === "high" ? "高" : g.level === "pending" ? "待处理" : "中"}
                </Tag>
                <div style={{ marginTop: 8, fontWeight: 600 }}>{g.title}</div>
                <div style={{ fontSize: 28, fontWeight: 750, marginTop: 4 }}>
                  {g.count}
                  <span style={{ fontSize: 13, fontWeight: 500, marginLeft: 4 }}>项</span>
                </div>
              </button>
            </Col>
          ))}
        </Row>
      </Card>

      {/* 订单详情 */}
      <Drawer
        title={orderSummary?.title || (orderMode === "line" ? "流水线订单详情" : "离散订单详情")}
        width={720}
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        destroyOnHidden
      >
        {orderLoading ? (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        ) : orderSummary ? (
          <Space direction="vertical" style={{ width: "100%" }} size={16}>
            <div>
              {modeTag(orderMode)}
              <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                {orderMode === "line" ? "流水线模式" : "离散工序模式"}
              </Typography.Text>
            </div>
            <Card size="small">
              <Typography.Text type="secondary">成品 / 质检进度（合格÷计划）</Typography.Text>
              <div style={{ fontSize: 36, fontWeight: 750, marginTop: 4 }}>
                {orderSummary.progress_pct != null ? `${orderSummary.progress_pct}%` : "—"}
              </div>
              <Typography.Text type="secondary">
                合格 {orderSummary.finished_good_qty ?? orderSummary.finished_confirmed_qty ?? "—"} /
                计划 {orderSummary.plan_qty ?? "—"}
              </Typography.Text>
            </Card>
            {orderMode === "line" ? (
              <Row gutter={12}>
                <Col span={8}>
                  <Card size="small">
                    <Typography.Text type="secondary">合格产量</Typography.Text>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>
                      {orderSummary.finished_good_qty ?? orderSummary.finished_confirmed_qty ?? "—"}
                    </div>
                  </Card>
                </Col>
                <Col span={8}>
                  <Card size="small">
                    <Typography.Text type="secondary">不良数量</Typography.Text>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>
                      {orderSummary.finished_defect_qty ?? "—"}
                    </div>
                  </Card>
                </Col>
                <Col span={8}>
                  <Card size="small">
                    <Typography.Text type="secondary">总产出</Typography.Text>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>
                      {orderSummary.finished_output_qty ?? "—"}
                    </div>
                  </Card>
                </Col>
              </Row>
            ) : (
              <Table
                size="small"
                pagination={false}
                rowKey="process_name"
                dataSource={orderSummary.processes || []}
                columns={[
                  { title: "工序", dataIndex: "process_name" },
                  { title: "完成", dataIndex: "qty", width: 100 },
                  {
                    title: "工时",
                    dataIndex: "hours",
                    width: 100,
                    render: (v) => (v != null ? `${v}` : "—"),
                  },
                ]}
                locale={{ emptyText: "暂无工序报工" }}
              />
            )}
            <Button
              type="link"
              style={{ paddingLeft: 0 }}
              onClick={() =>
                navigate(
                  `/production-progress/analysis?focus=order&id=${encodeURIComponent(orderId || "")}`,
                )
              }
            >
              打开完整进度分析
            </Button>
          </Space>
        ) : (
          <Typography.Text type="secondary">暂无详情</Typography.Text>
        )}
      </Drawer>

      {/* 产品详情 */}
      <Drawer
        title={productName ? `产品 · ${productName}` : "产品详情"}
        width={720}
        open={productOpen}
        onClose={() => setProductOpen(false)}
        destroyOnHidden
      >
        {productLoading ? (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        ) : (
          <Space direction="vertical" style={{ width: "100%" }} size={16}>
            <Card size="small">
              <Row gutter={12}>
                <Col span={8}>
                  <Typography.Text type="secondary">合格 / 计划</Typography.Text>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>
                    {productSummary?.finished_good_qty ?? "—"} / {productSummary?.plan_qty ?? "—"}
                  </div>
                </Col>
                <Col span={8}>
                  <Typography.Text type="secondary">实际投入工时</Typography.Text>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>
                    {(productDetail?.lines || []).reduce((s, l) => s + Number(l.hours || 0), 0).toFixed(1)}{" "}
                    h
                  </div>
                </Col>
                <Col span={8}>
                  <Typography.Text type="secondary">进度</Typography.Text>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>
                    {productSummary?.progress_pct != null ? `${productSummary.progress_pct}%` : "—"}
                  </div>
                </Col>
              </Row>
            </Card>
            <SectionTitle>对应生产订单</SectionTitle>
            <Table
              size="small"
              pagination={false}
              rowKey="order_id"
              dataSource={productOrders}
              onRow={(row) => ({
                style: { cursor: "pointer" },
                onClick: () => {
                  setProductOpen(false);
                  openOrder(row);
                },
              })}
              columns={[
                {
                  title: "订单",
                  dataIndex: "order_code",
                  render: (v, row) => (
                    <Typography.Link>
                      {v || row.order_id} {modeTag(row.production_mode)}
                    </Typography.Link>
                  ),
                },
                {
                  title: "成品进度",
                  dataIndex: "finished_progress_pct",
                  width: 100,
                  render: (v) => (v != null ? `${v}%` : "—"),
                },
                {
                  title: "工序进度",
                  dataIndex: "process_progress_pct",
                  width: 100,
                  render: (v) => (v != null ? `${v}%` : "—"),
                },
              ]}
              locale={{ emptyText: "无进行中订单" }}
            />
            <SectionTitle>各工序完成情况</SectionTitle>
            <Table
              size="small"
              pagination={false}
              rowKey="process_name"
              dataSource={productSummary?.processes || []}
              columns={[
                { title: "工序", dataIndex: "process_name" },
                { title: "完成量", dataIndex: "qty", width: 100 },
                {
                  title: "工时",
                  dataIndex: "hours",
                  width: 100,
                  render: (v) => (v != null ? `${v}` : "—"),
                },
              ]}
              locale={{ emptyText: "暂无工序数据" }}
            />
            <Button
              type="link"
              style={{ paddingLeft: 0 }}
              onClick={() =>
                navigate(
                  `/production-progress/analysis?focus=product&id=${encodeURIComponent(productName || "")}`,
                )
              }
            >
              查看历史生产趋势
            </Button>
          </Space>
        )}
      </Drawer>

      {/* 产线详情 */}
      <Drawer
        title={lineDetail?.line_name || "产线人机"}
        width={640}
        open={lineOpen}
        onClose={() => setLineOpen(false)}
        destroyOnHidden
      >
        {lineLoading ? (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        ) : lineDetail ? (
          <Space direction="vertical" style={{ width: "100%" }} size={16}>
            <Typography.Text type="secondary">
              {lineDetail.as_of} · 在册 {lineDetail.person_count ?? "—"} 人
            </Typography.Text>
            <SectionTitle>各人员实际工时</SectionTitle>
            <Table
              size="small"
              pagination={false}
              rowKey="person_id"
              dataSource={lineDetail.today_person_hours || []}
              columns={[
                { title: "人员", dataIndex: "person_name" },
                { title: "工时", dataIndex: "hours", width: 90, render: (v) => `${v} h` },
                { title: "产量", dataIndex: "qty", width: 90 },
              ]}
              locale={{ emptyText: "今日暂无报工" }}
            />
            <SectionTitle>设备利用</SectionTitle>
            <Table
              size="small"
              pagination={false}
              rowKey="equipment_name"
              dataSource={lineDetail.today_equipment_hours || []}
              columns={[
                { title: "设备", dataIndex: "equipment_name" },
                { title: "工时", dataIndex: "hours", width: 90, render: (v) => `${v} h` },
              ]}
              locale={{ emptyText: "今日暂无设备报工" }}
            />
          </Space>
        ) : (
          <Typography.Text type="secondary">暂无数据</Typography.Text>
        )}
      </Drawer>

      {/* 异常明细 */}
      <Drawer
        title={excGroup?.title || "异常明细"}
        width={520}
        open={excOpen}
        onClose={() => setExcOpen(false)}
        destroyOnHidden
      >
        {(excGroup?.items || []).length === 0 ? (
          <Typography.Text type="secondary">
            {excGroup?.count ? `共 ${excGroup.count} 项，点击下方进入处理` : "暂无明细"}
          </Typography.Text>
        ) : (
          <Space direction="vertical" style={{ width: "100%" }} size={8}>
            {(excGroup?.items || []).map((item, i) => (
              <button
                key={`${item.object_label}-${i}`}
                type="button"
                onClick={() => onExceptionItem(item)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "10px 12px",
                  border: "1px solid #e2e8f0",
                  borderRadius: 8,
                  background: "#fff",
                  cursor: "pointer",
                }}
              >
                <Typography.Text strong>{item.object_label}</Typography.Text>
                <div>
                  <Typography.Text type="secondary">{item.hint}</Typography.Text>
                </div>
              </button>
            ))}
          </Space>
        )}
        {excGroup?.link ? (
          <Button
            type="link"
            style={{ paddingLeft: 0, marginTop: 12 }}
            onClick={() => navigate(excGroup.link!)}
          >
            去处理
          </Button>
        ) : null}
      </Drawer>
    </div>
  );
}
