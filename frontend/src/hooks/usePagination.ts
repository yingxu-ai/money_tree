import { useCallback, useMemo, useState } from "react";
import type { TablePaginationConfig } from "antd";

export interface PaginationState {
  page: number;
  pageSize: number;
  total: number;
}

export interface UsePaginationOptions {
  page?: number;
  pageSize?: number;
}

/** 全局表格分页默认项（前端切页 / 服务端分页共用外观） */
export const DEFAULT_TABLE_PAGINATION: TablePaginationConfig = {
  defaultPageSize: 20,
  pageSizeOptions: ["10", "20", "50", "100"],
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
};

/**
 * 服务端分页状态：配合 PageResult 与 DataTable 的 pagination={tablePagination}
 */
export function usePagination(options: UsePaginationOptions = {}) {
  const [page, setPage] = useState(options.page ?? 1);
  const [pageSize, setPageSize] = useState(options.pageSize ?? 20);
  const [total, setTotal] = useState(0);

  const setFromResult = useCallback((result: { page?: number; page_size?: number; total: number }) => {
    if (result.page != null) setPage(result.page);
    if (result.page_size != null) setPageSize(result.page_size);
    setTotal(result.total);
  }, []);

  const onChange = useCallback(
    (nextPage: number, nextSize?: number) => {
      if (nextSize != null && nextSize !== pageSize) {
        setPageSize(nextSize);
        setPage(1);
        return;
      }
      setPage(nextPage);
    },
    [pageSize],
  );

  const tablePagination = useMemo(
    () => ({
      ...DEFAULT_TABLE_PAGINATION,
      current: page,
      pageSize,
      total,
      onChange,
    }),
    [page, pageSize, total, onChange],
  );

  return {
    page,
    pageSize,
    total,
    setPage,
    setPageSize,
    setTotal,
    setFromResult,
    onChange,
    tablePagination,
  };
}
