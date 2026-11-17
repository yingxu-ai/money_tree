import { Tabs } from "antd";
import { useCallback, useEffect, useMemo } from "react";
import {
  fetchLoginLogs,
  fetchOperationLogs,
  type LoginLogItem,
  type OperationLogItem,
} from "@/api/files";
import { DataTable, PageHeader, StatusTag } from "@/components/kit";
import { usePagination } from "@/hooks/usePagination";
import { useRequest } from "@/hooks/useRequest";
import { perm } from "@/auth/types";
import { usePermission } from "@/permissions";
import { pageAuth } from "@/pages/system/AuditPage.auth";

export default function AuditPage() {
  const { hasPermission } = usePermission();
  const canOps = hasPermission(perm(pageAuth, "operation.view"));
  const canLogin = hasPermission(perm(pageAuth, "login.view"));

  const opPager = usePagination({ pageSize: 20 });
  const loginPager = usePagination({ pageSize: 20 });

  const opFetcher = useCallback(
    () => fetchOperationLogs(opPager.page, opPager.pageSize),
    [opPager.page, opPager.pageSize],
  );
  const loginFetcher = useCallback(
    () => fetchLoginLogs(loginPager.page, loginPager.pageSize),
    [loginPager.page, loginPager.pageSize],
  );

  const {
    data: opData,
    loading: opLoading,
    run: runOps,
  } = useRequest(opFetcher, { immediate: false, notifyOnError: canOps });
  const {
    data: loginData,
    loading: loginLoading,
    run: runLogins,
  } = useRequest(loginFetcher, { immediate: false, notifyOnError: canLogin });

  useEffect(() => {
    if (!canOps) return;
    void runOps().then((result) => {
      if (result) opPager.setFromResult(result);
    });
  }, [canOps, runOps, opPager.setFromResult]);

  useEffect(() => {
    if (!canLogin) return;
    void runLogins().then((result) => {
      if (result) loginPager.setFromResult(result);
    });
  }, [canLogin, runLogins, loginPager.setFromResult]);

  const tabItems = useMemo(() => {
    const items = [];
    if (canOps) {
      items.push({
        key: "operations",
        label: "操作审计",
        children: (
          <DataTable<OperationLogItem>
            rowKey="id"
            loading={opLoading}
            dataSource={opData?.items ?? []}
            pagination={opPager.tablePagination}
            columns={[
              { title: "用户", dataIndex: "user_id", width: 80 },
              { title: "资源", dataIndex: "resource", width: 120 },
              { title: "动作", dataIndex: "action", width: 90 },
              {
                title: "结果",
                dataIndex: "result",
                width: 90,
                render: (v) => <StatusTag value={v} />,
              },
              {
                title: "请求摘要",
                dataIndex: "request",
                ellipsis: true,
              },
              { title: "Trace", dataIndex: "trace_id", width: 160, ellipsis: true },
              { title: "时间", dataIndex: "created_at", width: 180 },
            ]}
          />
        ),
      });
    }
    if (canLogin) {
      items.push({
        key: "logins",
        label: "登录日志",
        children: (
          <DataTable<LoginLogItem>
            rowKey="id"
            loading={loginLoading}
            dataSource={loginData?.items ?? []}
            pagination={loginPager.tablePagination}
            columns={[
              { title: "用户名", dataIndex: "username" },
              { title: "用户ID", dataIndex: "user_id", width: 90 },
              { title: "IP", dataIndex: "ip", width: 140 },
              {
                title: "结果",
                dataIndex: "result",
                width: 100,
                render: (v) => <StatusTag value={v} />,
              },
              { title: "时间", dataIndex: "created_at", width: 180 },
            ]}
          />
        ),
      });
    }
    return items;
  }, [
    canOps,
    canLogin,
    opLoading,
    loginLoading,
    opData,
    loginData,
    opPager.tablePagination,
    loginPager.tablePagination,
  ]);

  return (
    <div>
      <PageHeader title="审计日志" />
      {tabItems.length ? (
        <Tabs items={tabItems} />
      ) : (
        <div style={{ color: "#888", padding: 24 }}>当前角色无权查看审计日志</div>
      )}
    </div>
  );
}
