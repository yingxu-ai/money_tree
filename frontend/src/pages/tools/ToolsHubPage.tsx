import {
  ApartmentOutlined,
  CalculatorOutlined,
  CloudServerOutlined,
  RightOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { Card, Col, Row, Tag, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { EmptyState, PageHeader } from "@/components/kit";
import { perm } from "@/auth/types";
import { pageAuth } from "@/pages/tools/ToolsHubPage.auth";
import { TOOLS_CATALOG, type ToolCardDef } from "@/pages/tools/toolsCatalog";
import { usePermission } from "@/permissions";

const iconMap: Record<string, React.ReactNode> = {
  CalculatorOutlined: <CalculatorOutlined />,
  CloudServerOutlined: <CloudServerOutlined />,
  ThunderboltOutlined: <ThunderboltOutlined />,
  ApartmentOutlined: <ApartmentOutlined />,
};

function ToolCard({ tool, onOpen }: { tool: ToolCardDef; onOpen: () => void }) {
  const ready = tool.status === "ready";
  return (
    <Card
      hoverable={ready}
      onClick={ready ? onOpen : undefined}
      style={{
        height: "100%",
        opacity: ready ? 1 : 0.72,
        cursor: ready ? "pointer" : "default",
      }}
    >
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            display: "grid",
            placeItems: "center",
            background: "var(--app-primary-soft, #eef3ff)",
            color: "var(--app-primary, #3b6fd8)",
            fontSize: 18,
            flexShrink: 0,
          }}
        >
          {iconMap[tool.icon] ?? <CalculatorOutlined />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <Typography.Text strong>{tool.name}</Typography.Text>
            <Tag color={ready ? "blue" : "default"}>{ready ? "可用" : "预留"}</Tag>
            {ready && <RightOutlined style={{ marginLeft: "auto", color: "#98a2b3" }} />}
          </div>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
            {tool.description}
          </Typography.Paragraph>
          <div>
            {(tool.tags ?? []).map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function ToolsHubPage() {
  const navigate = useNavigate();
  const { hasPermission } = usePermission();
  const canView = hasPermission(perm(pageAuth, "view"));

  if (!canView) {
    return (
      <div>
        <PageHeader title="工具箱" subtitle="运维测算与扩容辅助" />
        <EmptyState description="无查看权限" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="工具箱"
        subtitle="服务器与接入容量相关测算；灰色卡片为扩展预留位，后续可继续挂工具"
      />
      <Row gutter={[16, 16]}>
        {TOOLS_CATALOG.map((tool) => (
          <Col key={tool.key} xs={24} md={12} xl={8}>
            <ToolCard
              tool={tool}
              onOpen={() => {
                if (tool.path) navigate(tool.path);
              }}
            />
          </Col>
        ))}
      </Row>
    </div>
  );
}
