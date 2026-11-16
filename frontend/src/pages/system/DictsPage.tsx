import { BookOutlined } from "@ant-design/icons";
import { Card, Form, Input, InputNumber, Select, Space, Tree, Typography } from "antd";
import type { DataNode } from "antd/es/tree";
import { useEffect, useMemo, useState } from "react";
import {
  createDictItem,
  createDictType,
  deleteDictItem,
  deleteDictType,
  fetchDictItems,
  fetchDictTypes,
  updateDictItem,
  updateDictType,
} from "@/api/system";
import {
  AuthButton,
  DataTable,
  DeleteAction,
  EditAction,
  EmptyState,
  FormModal,
  PageHeader,
  StatusTag,
  notifySuccess,
} from "@/components/kit";
import { perm } from "@/auth/types";
import { pageAuth } from "@/pages/system/DictsPage.auth";
import { usePermission } from "@/permissions";
import type { DictItemRow, DictTypeItem } from "@/types";

export default function DictsPage() {
  const { hasPermission } = usePermission();
  const canViewType = hasPermission(perm(pageAuth, "type.view"));
  const canViewItem = hasPermission(perm(pageAuth, "item.view"));
  const [loading, setLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [types, setTypes] = useState<DictTypeItem[]>([]);
  const [items, setItems] = useState<DictItemRow[]>([]);
  const [selectedTypeId, setSelectedTypeId] = useState<number | null>(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [editingType, setEditingType] = useState<DictTypeItem | null>(null);
  const [editingItem, setEditingItem] = useState<DictItemRow | null>(null);
  const [typeForm] = Form.useForm();
  const [itemForm] = Form.useForm();

  const selectedType = useMemo(
    () => types.find((t) => t.id === selectedTypeId) ?? null,
    [types, selectedTypeId],
  );

  const treeData: DataNode[] = useMemo(
    () =>
      types.map((t) => ({
        key: String(t.id),
        title: (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <BookOutlined />
            <span>
              <Typography.Text strong>{t.name}</Typography.Text>
              <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                {t.code}
              </Typography.Text>
            </span>
          </span>
        ),
        isLeaf: true,
      })),
    [types],
  );

  const loadTypes = async () => {
    if (!canViewType) {
      setTypes([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchDictTypes();
      setTypes(data);
      if (selectedTypeId == null && data.length) {
        setSelectedTypeId(data[0].id);
      } else if (selectedTypeId != null && !data.some((t) => t.id === selectedTypeId)) {
        setSelectedTypeId(data[0]?.id ?? null);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadItems = async (typeId: number | null) => {
    if (!canViewItem || typeId == null) {
      setItems([]);
      return;
    }
    setItemsLoading(true);
    try {
      setItems(await fetchDictItems({ type_id: typeId }));
    } finally {
      setItemsLoading(false);
    }
  };

  useEffect(() => {
    void loadTypes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewType]);

  useEffect(() => {
    void loadItems(selectedTypeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTypeId, canViewItem]);

  const closeType = () => {
    setTypeOpen(false);
    setEditingType(null);
    typeForm.resetFields();
  };

  const closeItem = () => {
    setItemOpen(false);
    setEditingItem(null);
    itemForm.resetFields();
  };

  return (
    <div>
      <PageHeader
        title="字典管理"
        subtitle="左侧选类型，右侧维护该类型下的选项（如启用/禁用）"
      />
      <div style={{ display: "grid", gridTemplateColumns: "300px 1fr", gap: 16, minHeight: 480 }}>
        <Card
          size="small"
          title="字典类型"
          extra={
            <AuthButton
              type="link"
              size="small"
              permission={perm(pageAuth, "type.create")}
              onClick={() => {
                setEditingType(null);
                typeForm.resetFields();
                setTypeOpen(true);
              }}
            >
              新增
            </AuthButton>
          }
          styles={{ body: { padding: 12, minHeight: 400 } }}
        >
          {!canViewType ? (
            <EmptyState description="无查看类型权限" />
          ) : loading ? (
            <EmptyState description="加载中…" />
          ) : types.length === 0 ? (
            <EmptyState description="暂无类型，请先新增" />
          ) : (
            <>
              <Tree
                blockNode
                selectedKeys={selectedTypeId != null ? [String(selectedTypeId)] : []}
                treeData={treeData}
                onSelect={(keys) => {
                  const key = keys[0];
                  setSelectedTypeId(key != null ? Number(key) : null);
                }}
              />
              {selectedType && (
                <Space style={{ marginTop: 12 }} wrap>
                  <EditAction
                    permission={perm(pageAuth, "type.update")}
                    onClick={() => {
                      setEditingType(selectedType);
                      typeForm.setFieldsValue(selectedType);
                      setTypeOpen(true);
                    }}
                  />
                  <DeleteAction
                    permission={perm(pageAuth, "type.delete")}
                    title="确认删除字典类型？"
                    content={`将删除「${selectedType.name}」，请先清空字典项。`}
                    onConfirm={async () => {
                      await deleteDictType(selectedType.id);
                      setSelectedTypeId(null);
                      await loadTypes();
                    }}
                  >
                    删类型
                  </DeleteAction>
                </Space>
              )}
            </>
          )}
        </Card>

        <Card
          size="small"
          title={
            selectedType
              ? `字典项 · ${selectedType.name}`
              : "字典项"
          }
          extra={
            selectedType ? (
              <Space>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  编码 {selectedType.code}
                </Typography.Text>
                <AuthButton
                  type="primary"
                  size="small"
                  permission={perm(pageAuth, "item.create")}
                  onClick={() => {
                    setEditingItem(null);
                    itemForm.resetFields();
                    setItemOpen(true);
                  }}
                >
                  新增选项
                </AuthButton>
              </Space>
            ) : null
          }
          styles={{ body: { padding: 12, minHeight: 400 } }}
        >
          {!selectedType ? (
            <EmptyState description="请先在左侧选择一个字典类型" />
          ) : !canViewItem ? (
            <EmptyState description="无查看字典项权限" />
          ) : (
            <DataTable<DictItemRow>
              rowKey="id"
              loading={itemsLoading}
              dataSource={items}
              emptyText="该类型下暂无选项，可点击右上角新增"
              columns={[
                { title: "显示名称", dataIndex: "label" },
                { title: "存储值", dataIndex: "value" },
                { title: "排序", dataIndex: "sort", width: 80 },
                {
                  title: "状态",
                  dataIndex: "status",
                  width: 100,
                  render: (v) => <StatusTag value={v} typeCode="common_status" />,
                },
                {
                  title: "操作",
                  width: 140,
                  render: (_, record) => (
                    <Space>
                      <EditAction
                        permission={perm(pageAuth, "item.update")}
                        onClick={() => {
                          setEditingItem(record);
                          itemForm.setFieldsValue(record);
                          setItemOpen(true);
                        }}
                      />
                      <DeleteAction
                        permission={perm(pageAuth, "item.delete")}
                        title="确认删除字典项？"
                        content={`将删除「${record.label}」。`}
                        onConfirm={async () => {
                          await deleteDictItem(record.id);
                          await loadItems(selectedTypeId);
                        }}
                      />
                    </Space>
                  ),
                },
              ]}
            />
          )}
        </Card>
      </div>

      <FormModal
        title={editingType ? "编辑字典类型" : "新增字典类型"}
        open={typeOpen}
        form={typeForm}
        onCancel={closeType}
        onOk={async () => {
          const values = await typeForm.validateFields();
          if (editingType) {
            await updateDictType(editingType.id, values);
            notifySuccess("更新成功");
          } else {
            await createDictType(values);
            notifySuccess("创建成功");
          }
          closeType();
          await loadTypes();
        }}
      >
        {!editingType && (
          <Form.Item
            name="code"
            label="编码"
            rules={[{ required: true }]}
            extra="程序引用用，如 user_status，创建后一般不改"
          >
            <Input placeholder="例如 user_status" />
          </Form.Item>
        )}
        <Form.Item name="name" label="名称" rules={[{ required: true }]}>
          <Input placeholder="例如 用户状态" />
        </Form.Item>
        <Form.Item name="description" label="说明">
          <Input.TextArea rows={2} placeholder="用途说明，方便同事理解" />
        </Form.Item>
        <Form.Item name="status" label="状态" initialValue="active">
          <Select
            options={[
              { value: "active", label: "启用" },
              { value: "disabled", label: "禁用" },
            ]}
          />
        </Form.Item>
      </FormModal>

      <FormModal
        title={editingItem ? "编辑字典项" : `新增选项${selectedType ? ` · ${selectedType.name}` : ""}`}
        open={itemOpen}
        form={itemForm}
        onCancel={closeItem}
        onOk={async () => {
          const values = await itemForm.validateFields();
          if (editingItem) {
            await updateDictItem(editingItem.id, values);
            notifySuccess("更新成功");
          } else {
            await createDictItem({ ...values, type_id: selectedTypeId });
            notifySuccess("创建成功");
          }
          closeItem();
          await loadItems(selectedTypeId);
        }}
      >
        <Form.Item name="label" label="显示名称" rules={[{ required: true }]} extra="界面上给人看的文字">
          <Input placeholder="例如 启用" />
        </Form.Item>
        <Form.Item name="value" label="存储值" rules={[{ required: true }]} extra="写入数据库的值，如 active">
          <Input placeholder="例如 active" />
        </Form.Item>
        <Form.Item name="sort" label="排序" initialValue={0}>
          <InputNumber style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input />
        </Form.Item>
        <Form.Item name="status" label="状态" initialValue="active">
          <Select
            options={[
              { value: "active", label: "启用" },
              { value: "disabled", label: "禁用" },
            ]}
          />
        </Form.Item>
      </FormModal>
    </div>
  );
}
