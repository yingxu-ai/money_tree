import { Empty, Table, type TablePaginationConfig, type TableProps } from "antd";
import { DEFAULT_TABLE_PAGINATION } from "@/hooks/usePagination";

export { DEFAULT_TABLE_PAGINATION };

export type DataTableProps<T extends object> = TableProps<T> & {
  /** 空态文案 */
  emptyText?: string;
};

/**
 * 轻量通用表：统一空态与全局分页。
 * - 默认启用 DEFAULT_TABLE_PAGINATION（前端切页）
 * - 服务端分页：传入 usePagination().tablePagination
 * - 树表 / 明细内嵌表：显式 pagination={false}
 */
export default function DataTable<T extends object>({
  emptyText = "暂无数据",
  locale,
  pagination,
  ...rest
}: DataTableProps<T>) {
  const resolvedPagination: TablePaginationConfig | false =
    pagination === undefined
      ? DEFAULT_TABLE_PAGINATION
      : pagination === false
        ? false
        : { ...DEFAULT_TABLE_PAGINATION, ...pagination };

  return (
    <Table<T>
      {...rest}
      pagination={resolvedPagination}
      locale={{
        emptyText: <Empty description={emptyText} image={Empty.PRESENTED_IMAGE_SIMPLE} />,
        ...locale,
      }}
    />
  );
}
