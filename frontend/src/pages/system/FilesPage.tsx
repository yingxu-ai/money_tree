import { Button, Space, Tooltip } from "antd";
import { useCallback, useEffect, useState } from "react";
import { deleteFile, fetchFiles, isFileAnalyzable, type FileItem } from "@/api/files";
import {
  DataTable,
  DeleteAction,
  EmptyState,
  FileDownloadButton,
  FileUploadButton,
  PageHeader,
  SearchBar,
} from "@/components/kit";
import { perm } from "@/auth/types";
import { usePagination } from "@/hooks/usePagination";
import { useRequest } from "@/hooks/useRequest";
import { pageAuth } from "@/pages/system/FilesPage.auth";
import { usePermission } from "@/permissions";
import FileAnalyzeModal from "./FileAnalyzeModal";

function formatSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export default function FilesPage() {
  const { hasPermission } = usePermission();
  const canView = hasPermission(perm(pageAuth, "view"));
  const [keyword, setKeyword] = useState("");
  const [analyzeFile, setAnalyzeFile] = useState<FileItem | null>(null);
  const { page, pageSize, setFromResult, tablePagination, setPage } = usePagination({
    pageSize: 20,
  });

  const fetcher = useCallback(
    () => fetchFiles(page, pageSize, keyword || undefined),
    [page, pageSize, keyword],
  );

  const { data, loading, run } = useRequest(fetcher, { immediate: false });

  useEffect(() => {
    if (!canView) return;
    void run().then((result) => {
      if (result) setFromResult(result);
    });
  }, [run, setFromResult, canView]);

  const reload = async () => {
    const result = await run();
    if (result) setFromResult(result);
  };

  return (
    <div>
      <PageHeader title="文件中心" />
      <SearchBar
        placeholder="搜索文件名"
        showReset
        onSearch={(v) => {
          setKeyword(v);
          setPage(1);
        }}
        extra={<FileUploadButton permission={perm(pageAuth, "upload")} onUploaded={reload} />}
      />

      {!canView ? (
        <EmptyState description="无查看权限" />
      ) : (
        <DataTable<FileItem>
          rowKey="id"
          loading={loading}
          dataSource={data?.items ?? []}
          pagination={tablePagination}
          columns={[
            { title: "文件名", dataIndex: "original_name" },
            { title: "类型", dataIndex: "mime_type", width: 180 },
            {
              title: "大小",
              dataIndex: "size",
              width: 100,
              render: (v: number) => formatSize(v),
            },
            { title: "上传时间", dataIndex: "created_at", width: 180 },
            {
              title: "操作",
              width: 260,
              render: (_, record) => {
                const canAnalyze = isFileAnalyzable(record);
                return (
                  <Space>
                    <FileDownloadButton
                      fileId={record.id}
                      filename={record.original_name}
                      permission={perm(pageAuth, "view")}
                    />
                    <Tooltip
                      title={
                        canAnalyze
                          ? undefined
                          : "暂仅支持 .xlsx / .csv，PDF / 图片 / 旧版 .xls 等暂不支持"
                      }
                    >
                      <span>
                        <Button
                          size="small"
                          disabled={!canAnalyze}
                          onClick={() => setAnalyzeFile(record)}
                        >
                          数据分析
                        </Button>
                      </span>
                    </Tooltip>
                    <DeleteAction
                      permission={perm(pageAuth, "delete")}
                      title="确认删除文件？"
                      content={`将删除「${record.original_name}」。`}
                      successMessage="已删除"
                      onConfirm={async () => {
                        await deleteFile(record.id);
                        await reload();
                      }}
                    />
                  </Space>
                );
              },
            },
          ]}
        />
      )}

      <FileAnalyzeModal
        file={analyzeFile}
        open={!!analyzeFile}
        onClose={() => setAnalyzeFile(null)}
      />
    </div>
  );
}
