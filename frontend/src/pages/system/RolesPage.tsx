import { Form, Input, Select, Space, Tag, Tree } from "antd";
import type { DataNode } from "antd/es/tree";
import { useMemo, useState } from "react";
import { createRole, deleteRole, fetchMenus, fetchRoles, updateRole } from "@/api/system";
import {
  AuthButton,
  DataTable,
  DeleteAction,
  EditAction,
  EmptyState,
  FormModal,
  PageHeader,
  StatusTag,
} from "@/components/kit";
import { useMutation } from "@/hooks/useMutation";
import { useRequest } from "@/hooks/useRequest";
import { perm } from "@/auth/types";
import { pageAuth } from "@/pages/system/RolesPage.auth";
import { usePermission } from "@/permissions";
import type { MenuItem, RoleItem } from "@/types";

const TYPE_COLOR: Record<string, string> = {
  CATALOG: "blue",
  MENU: "green",
  BUTTON: "orange",
};

function toPermissionTree(items: MenuItem[]): DataNode[] {
  return items.map((item) => {
    const isGroup =
      item.type === "BUTTON" &&
      (!!item.children?.length || !!item.permission_code?.startsWith("group:"));
    const tag = isGroup ? "分组" : item.type;
    const color = isGroup ? "purple" : TYPE_COLOR[item.type] || "default";
    const codeHint =
      item.type === "BUTTON" && item.permission_code && !item.permission_code.startsWith("group:")
        ? ` (${item.permission_code})`
        : "";
    return {
      key: item.id,
      title: (
        <span>
          <Tag color={color} style={{ marginRight: 6 }}>
            {tag}
          </Tag>
          {item.name}
          {codeHint}
        </span>
      ),
      children: item.children?.length ? toPermissionTree(item.children) : undefined,
    };
  });
}

export default function RolesPage() {
  const { hasPermission } = usePermission();
  const canView = hasPermission(perm(pageAuth, "view"));
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RoleItem | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<number[]>([]);
  const [form] = Form.useForm();

  const { data: roles = [], loading, refresh } = useRequest(fetchRoles, { immediate: canView });
  const { data: menus = [], refresh: refreshMenus } = useRequest(fetchMenus);

  const treeData = useMemo(() => toPermissionTree(menus), [menus]);

  const close = () => {
    setOpen(false);
    setEditing(null);
    setCheckedKeys([]);
    form.resetFields();
  };

  const openCreate = async () => {
    await refreshMenus();
    setEditing(null);
    form.resetFields();
    setCheckedKeys([]);
    setOpen(true);
  };

  const openEdit = async (record: RoleItem) => {
    await refreshMenus();
    setEditing(record);
    form.setFieldsValue(record);
    // checkStrictly：逐节点回显；祖先补齐由后端 _resolve_from_menus 处理
    setCheckedKeys(record.menu_ids || []);
    setOpen(true);
  };

  const { mutate: saveRole, loading: saving } = useMutation(
    async (values: Record<string, unknown>) => {
      const payload = { ...values, menu_ids: checkedKeys };
      if (editing) return updateRole(editing.id, payload);
      return createRole(payload);
    },
    {
      successMessage: () => (editing ? "更新成功" : "创建成功"),
      onSuccess: async () => {
        close();
        await refresh();
      },
    },
  );

  return (
    <div>
      <PageHeader
        title="角色管理"
        extra={
          <AuthButton
            type="primary"
            permission={perm(pageAuth, "create")}
            onClick={() => void openCreate()}
          >
            新增角色
          </AuthButton>
        }
      />
      {!canView ? (
        <EmptyState description="无查看权限" />
      ) : (
      <DataTable<RoleItem>
        rowKey="id"
        loading={loading}
        dataSource={roles}
        columns={[
          { title: "名称", dataIndex: "name" },
          { title: "编码", dataIndex: "code" },
          { title: "数据范围", dataIndex: "data_scope" },
          {
            title: "状态",
            dataIndex: "status",
            render: (v) => <StatusTag value={v} typeCode="common_status" />,
          },
          {
            title: "操作",
            render: (_, record) => (
              <Space>
                <EditAction permission={perm(pageAuth, "update")} onClick={() => void openEdit(record)} />
                <DeleteAction
                  permission={perm(pageAuth, "delete")}
                  title="确认删除角色？"
                  content={`将删除角色「${record.name}」。`}
                  onConfirm={async () => {
                    await deleteRole(record.id);
                    await refresh();
                  }}
                />
              </Space>
            ),
          },
        ]}
      />
      )}

      <FormModal
        title={editing ? "编辑角色" : "新增角色"}
        open={open}
        form={form}
        confirmLoading={saving}
        onCancel={close}
        width={720}
        onOk={async () => {
          const values = await form.validateFields();
          await saveRole(values);
        }}
      >
        <Form.Item name="name" label="名称" rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="code" label="编码" rules={[{ required: true }]}>
          <Input disabled={!!editing} />
        </Form.Item>
        <Form.Item name="data_scope" label="数据范围" initialValue="ALL">
          <Select
            options={[
              { value: "ALL", label: "全部" },
              { value: "ORG", label: "组织及下级" },
              { value: "SELF_ORG", label: "当前组织" },
              { value: "SELF", label: "仅本人" },
            ]}
          />
        </Form.Item>
        <Form.Item label="菜单与操作权限" required>
          <div
            style={{
              maxHeight: 360,
              overflow: "auto",
              border: "1px solid var(--ant-color-border, #d9d9d9)",
              borderRadius: 6,
              padding: 8,
            }}
          >
            <Tree
              checkable
              checkStrictly
              defaultExpandAll
              treeData={treeData}
              checkedKeys={checkedKeys}
              onCheck={(keys) => {
                const checked = (Array.isArray(keys) ? keys : keys.checked).map(Number);
                setCheckedKeys(checked);
              }}
            />
          </div>
          <div style={{ marginTop: 8, color: "#888", fontSize: 12 }}>
            树来自菜单管理（动态），新增页面/按钮后打开弹窗会刷新。勾选子操作时后端会自动补齐上级菜单。
          </div>
        </Form.Item>
      </FormModal>
    </div>
  );
}
