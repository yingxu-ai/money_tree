import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Col,
  DatePicker,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tag,
  TimePicker,
  Tooltip,
  Typography,
  message,
} from "antd";
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FormOutlined,
  PlusOutlined,
  RedoOutlined,
} from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { useMemo, useState } from "react";
import {
  confirmShopFloorFinished,
  correctShopFloorReport,
  deleteShopFloorReport,
  fetchShopFloorReports,
  fetchShopFloorShiftHint,
  fetchShopFloorStats,
  resubmitShopFloorReport,
  reviewShopFloorReport,
  reviewShopFloorReportsBatch,
  submitShopFloorReportsBatch,
  updateShopFloorSettings,
  type ShopFloorAuditEntry,
  type ShopFloorReportItem,
} from "@/modules/production-progress/api/progress";
import { BarChart, PieChart } from "@/charts";
import { KpiRow } from "@/components/blocks";
import { AuthButton, DataTable, FormModal, PageHeader, StatusTag } from "@/components/kit";
import { useDict } from "@/hooks/useDict";
import { useMutation } from "@/hooks/useMutation";
import { useRequest } from "@/hooks/useRequest";
import {
  SHOP_FLOOR_DICT,
  SHOP_FLOOR_STATUS_COLOR,
} from "@/modules/production-progress/shopFloorDict";
import { usePermission } from "@/permissions";
import { useAuthStore } from "@/stores/authStore";

const PERM_REPORT = "production_progress:report";
const PERM_REVIEW = "production_progress:review";

type FinishedRow = {
  work_date: string;
  product: string;
  suggested_qty: number;
  day_suggested_qty?: number;
  last_process?: string;
  confirmed_qty?: number | null;
  /** 质检合格数量 */
  qualified_qty?: number | null;
  day_confirmed_qty?: number | null;
  status?: string | null;
  shift_name?: string;
  shift_family_id?: string | null;
  shift_count?: number;
  applicant_names?: string | null;
  submitted_by?: string | null;
  submitted_at?: string | null;
  first_submitted_at?: string | null;
  confirmed_by?: string | null;
  confirmed_at?: string | null;
  reject_note?: string | null;
  confirm_id?: string | null;
  history?: ShopFloorAuditEntry[];
};

function auditValSame(a: unknown, b: unknown) {
  return String(a ?? "") === String(b ?? "");
}

/** 说明列：成品/质检/数量变更；相同或首次写入只展示现值，不写「由 12 改为 12」 */
function formatAuditField(label: string, raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "object" && raw !== null && "from" in raw && "to" in raw) {
    const c = raw as { from: unknown; to: unknown };
    const toText = String(c.to ?? "—");
    // 首次写入或未变更：只展示当前值
    if (c.from == null || c.from === "" || auditValSame(c.from, c.to)) {
      return `${label} ${toText}`;
    }
    return `${label} ${String(c.from)} → ${toText}`;
  }
  if (typeof raw === "number" || typeof raw === "string") {
    return `${label} ${raw}`;
  }
  return null;
}

function formatAuditNote(entry: ShopFloorAuditEntry): string {
  const note = (entry.note || "").trim();
  const changes = entry.changes;
  const parts: string[] = [];

  if (changes && typeof changes === "object") {
    const finished = formatAuditField("成品", changes.confirmed_qty);
    const qualified = formatAuditField("质检合格", changes.qualified_qty);
    const qty = formatAuditField("数量", changes.qty);
    const proc = formatAuditField("工序", changes.process_name);
    // 成品确认优先展示成品+质检；工序报工用数量
    if (finished || qualified) {
      if (finished) parts.push(finished);
      if (qualified) parts.push(qualified);
    } else if (qty) {
      parts.push(qty);
    }
    if (proc) parts.push(proc);
  }

  if (note) {
    if (entry.action === "reject") {
      parts.push(`原因：${note}`);
    } else {
      parts.push(note);
    }
  }

  return parts.length ? parts.join(" · ") : "—";
}

type FinishAction = "apply" | "confirm" | "modify";

function formatDateTime(v?: string | null) {
  if (!v) return "—";
  return v.length >= 16 ? `${v.slice(0, 10)} ${v.slice(11, 16)}` : v;
}

/** 同日同产品合并：返回每行 rowSpan（后续同行 0） */
function buildDateProductRowSpans(rows: FinishedRow[]) {
  const dateSpan = Array(rows.length).fill(0);
  const productSpan = Array(rows.length).fill(0);
  const dayQtySpan = Array(rows.length).fill(0);
  let i = 0;
  while (i < rows.length) {
    const date = rows[i]?.work_date || "";
    let j = i + 1;
    while (j < rows.length && (rows[j]?.work_date || "") === date) j += 1;
    dateSpan[i] = j - i;
    let k = i;
    while (k < j) {
      const product = rows[k]?.product || "";
      let m = k + 1;
      while (m < j && (rows[m]?.product || "") === product) m += 1;
      productSpan[k] = m - k;
      dayQtySpan[k] = m - k;
      k = m;
    }
    i = j;
  }
  return { dateSpan, productSpan, dayQtySpan };
}

const { RangePicker } = DatePicker;

type LinkType = "work_order" | "product";

type BatchRow = {
  link_type: LinkType;
  link_value?: string;
  process_name?: string;
  template_id?: string;
  equipment_value?: string;
  qty?: number;
  start_time?: Dayjs | null;
  end_time?: Dayjs | null;
  note?: string;
};

function emptyRow(defaults?: { start?: Dayjs | null; end?: Dayjs | null }): BatchRow {
  return {
    link_type: "work_order",
    link_value: undefined,
    process_name: undefined,
    template_id: undefined,
    equipment_value: undefined,
    qty: 1,
    start_time: defaults?.start ?? null,
    end_time: defaults?.end ?? null,
    note: undefined,
  };
}

function parseHm(v?: string | null): Dayjs | null {
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  return dayjs().hour(Number(m[1])).minute(Number(m[2])).second(0).millisecond(0);
}

/**
 * 每日报工：筛选 + 应报/未报 + 工序/设备图 + 成品确认；下班提交与主任审明细。
 */
export default function DailyReportPage() {
  const today = dayjs();
  const [range, setRange] = useState<[Dayjs, Dayjs]>([today, today]);
  const [statusFilter, setStatusFilter] = useState<string | undefined>("pending");
  const [resourceId, setResourceId] = useState<string | undefined>();
  const [processName, setProcessName] = useState<string | undefined>();
  const [equipmentKey, setEquipmentKey] = useState<string | undefined>();
  const [shiftFamilyId, setShiftFamilyId] = useState<string | undefined>();
  const [submitOpen, setSubmitOpen] = useState(false);
  const [unreportedOpen, setUnreportedOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectIds, setRejectIds] = useState<string[]>([]);
  const [rejectNote, setRejectNote] = useState("");
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishAction, setFinishAction] = useState<FinishAction>("confirm");
  const [finishRow, setFinishRow] = useState<FinishedRow | null>(null);
  const [finishQty, setFinishQty] = useState<number>(0);
  const [finishQualifiedQty, setFinishQualifiedQty] = useState<number>(0);
  const [finishDate, setFinishDate] = useState<Dayjs>(() => dayjs());
  const [finishProduct, setFinishProduct] = useState<string | undefined>();
  /** 从表格行进入时锁定产品，避免错行改到别的产品 */
  const [finishProductLocked, setFinishProductLocked] = useState(false);
  const [finishShiftFamilyId, setFinishShiftFamilyId] = useState<string | undefined>();
  /** 打开弹窗时的原数量，用于覆盖提示 */
  const [finishBaseline, setFinishBaseline] = useState<{
    qty: number | null;
    qualified: number | null;
    hasWritten: boolean;
  } | null>(null);
  const [finishRejectOpen, setFinishRejectOpen] = useState(false);
  const [finishRejectRow, setFinishRejectRow] = useState<FinishedRow | null>(null);
  const [finishRejectNote, setFinishRejectNote] = useState("");
  const [shiftHintText, setShiftHintText] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [graceMinutes, setGraceMinutes] = useState(30);
  const [backfillDays, setBackfillDays] = useState(7);
  const [submitWorkDate, setSubmitWorkDate] = useState<Dayjs>(() => dayjs());
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailReport, setDetailReport] = useState<ShopFloorReportItem | null>(null);
  const [detailFinished, setDetailFinished] = useState<FinishedRow | null>(null);
  const [resubmitOpen, setResubmitOpen] = useState(false);
  const [resubmitRow, setResubmitRow] = useState<ShopFloorReportItem | null>(null);
  const [resubmitQty, setResubmitQty] = useState(0);
  const [resubmitProcess, setResubmitProcess] = useState("");
  const [resubmitNote, setResubmitNote] = useState("");
  const [correctOpen, setCorrectOpen] = useState(false);
  const [correctRow, setCorrectRow] = useState<ShopFloorReportItem | null>(null);
  const [correctQty, setCorrectQty] = useState(0);
  const [correctNote, setCorrectNote] = useState("");
  const [form] = Form.useForm<{ person_id?: string; rows: BatchRow[] }>();
  const { hasPermission } = usePermission();
  const canReview = hasPermission(PERM_REVIEW);
  const canReport = hasPermission(PERM_REPORT);
  const { options: statusDictOptions, items: statusDictItems } = useDict(
    SHOP_FLOOR_DICT.reportStatus,
  );
  const { items: auditActionItems } = useDict(SHOP_FLOOR_DICT.auditAction);
  const { options: linkTypeOptions, items: linkTypeItems } = useDict(SHOP_FLOOR_DICT.linkType);
  const statusLabelOf = (code?: string | null) =>
    statusDictItems.find((i) => i.value === code && i.status === "active")?.label || code || "—";
  const linkTypeLabelOf = (code?: string | null) =>
    linkTypeItems.find((i) => i.value === code && i.status === "active")?.label || code || "—";
  const actionLabelOf = (entry: ShopFloorAuditEntry) =>
    auditActionItems.find((i) => i.value === entry.action && i.status === "active")?.label ||
    entry.action_label ||
    entry.action;
  const authUser = useAuthStore((s) => s.user);
  const actorName =
    (authUser?.display_name || "").trim() ||
    (authUser?.username || "").trim() ||
    "现场";

  const dateFrom = range[0].format("YYYY-MM-DD");
  const dateTo = range[1].format("YYYY-MM-DD");
  const submitDateStr = submitWorkDate.format("YYYY-MM-DD");
  const isSingleDay = dateFrom === dateTo;

  const { data, loading, refresh } = useRequest(
    () => fetchShopFloorReports({ date_from: dateFrom, date_to: dateTo }),
    { immediate: true, deps: [dateFrom, dateTo] },
  );

  const {
    data: stats,
    loading: statsLoading,
    refresh: refreshStats,
  } = useRequest(
    () =>
      fetchShopFloorStats({
        date_from: dateFrom,
        date_to: dateTo,
        resource_id: resourceId,
        process_name: processName,
        equipment_key: equipmentKey,
        shift_family_id: shiftFamilyId,
      }),
    {
      immediate: true,
      deps: [dateFrom, dateTo, resourceId, processName, equipmentKey, shiftFamilyId],
    },
  );

  const refreshAll = () => {
    refresh();
    refreshStats();
  };

  const todayStr = data?.today || dayjs().format("YYYY-MM-DD");
  const isToday = isSingleDay && dateFrom === todayStr;
  const submitIsToday = submitDateStr === todayStr;
  const settings = stats?.settings || data?.settings;
  const grace = settings?.off_shift_grace_minutes ?? 30;
  const historyDays = settings?.history_backfill_days ?? 7;

  const dayItems = data?.items ?? [];
  const items = useMemo(() => {
    let rows = dayItems;
    if (statusFilter) rows = rows.filter((r) => r.status === statusFilter);
    if (processName) rows = rows.filter((r) => (r.process_name || "") === processName);
    if (equipmentKey) {
      rows = rows.filter(
        (r) =>
          (r.equipment_name || "") === equipmentKey || (r.equipment_id || "") === equipmentKey,
      );
    }
    if (resourceId) {
      const pids = new Set(
        (data?.persons ?? []).filter((p) => p.resource_id === resourceId).map((p) => p.id),
      );
      rows = rows.filter((r) => pids.has(r.person_id));
    }
    return rows;
  }, [dayItems, statusFilter, processName, equipmentKey, resourceId, data?.persons]);

  const att = stats?.attendance;
  const pendingN = dayItems.filter((r) => r.status === "pending").length;
  const confirmedN = dayItems.filter((r) => r.status === "confirmed").length;
  const rejectedN = dayItems.filter((r) => r.status === "rejected").length;
  const dayKpis = useMemo(() => {
    const expected = att?.expected ?? 0;
    const reported = att?.reported ?? 0;
    const unreported = att?.unreported ?? 0;
    const rate =
      expected > 0 ? `${Math.round((reported / expected) * 1000) / 10}%` : undefined;
    return [
      {
        title: "人日报工",
        value: reported,
        parts: [
          { label: "应报", value: expected },
          { label: "已报", value: reported },
          { label: "未报", value: unreported },
        ],
        ratio: rate
          ? `${reported}/${expected}（${rate}）· 宽限${grace}分后催`
          : `下班+宽限${grace}分后才计入应报`,
      },
      {
        title: "报工状态",
        value: pendingN,
        parts: [
          {
            label:
              statusDictOptions.find((o) => o.value === "rejected")?.label || "已驳回",
            value: rejectedN,
          },
          {
            label:
              statusDictOptions.find((o) => o.value === "pending")?.label || "待确认",
            value: pendingN,
          },
          {
            label:
              statusDictOptions.find((o) => o.value === "confirmed")?.label || "已确认",
            value: confirmedN,
          },
        ],
      },
      {
        title: "工序合计",
        value: stats?.process_total_qty ?? 0,
      },
      {
        title: "成品已确认",
        value: stats?.finished?.confirmed_qty ?? 0,
        ratio: stats?.finished?.note?.slice(0, 24),
      },
    ];
  }, [att, stats, pendingN, confirmedN, rejectedN, statusDictOptions, grace]);

  const processChart = useMemo(
    () => (stats?.by_process ?? []).map((p) => ({ label: p.name, value: p.qty })),
    [stats?.by_process],
  );
  const equipmentChart = useMemo(
    () => (stats?.by_equipment ?? []).map((p) => ({ label: p.name, value: p.qty })),
    [stats?.by_equipment],
  );
  const shiftAttChart = useMemo(
    () =>
      (att?.by_shift ?? []).map((s) => ({
        label: s.shift_name || "班次",
        value: s.reported,
      })),
    [att?.by_shift],
  );

  const workOrderOptions = useMemo(
    () =>
      (data?.work_orders ?? []).map((w) => ({
        value: `${w.code} · ${w.name}`,
        label: `${w.code} · ${w.name}`,
        id: w.id,
      })),
    [data?.work_orders],
  );

  const productOptions = useMemo(
    () => (data?.product_options ?? []).map((p) => ({ value: p, label: p })),
    [data?.product_options],
  );

  const processOptions = useMemo(
    () =>
      (data?.templates ?? []).map((t) => ({
        value: t.name,
        label: t.name,
        id: t.id,
      })),
    [data?.templates],
  );

  const processFilterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const t of data?.templates ?? []) if (t.name) names.add(t.name);
    for (const r of dayItems) if (r.process_name) names.add(r.process_name);
    for (const p of stats?.by_process ?? []) if (p.name) names.add(p.name);
    return [...names].sort().map((n) => ({ value: n, label: n }));
  }, [data?.templates, dayItems, stats?.by_process]);

  const equipmentOptions = useMemo(
    () =>
      (data?.equipments ?? [])
        .filter((e) => e.status !== "disabled")
        .map((e) => ({
          value: `${e.name}（${e.code}）`,
          label: `${e.name}（${e.code}）`,
          id: e.id,
          name: e.name,
        })),
    [data?.equipments],
  );

  const equipmentFilterOptions = useMemo(() => {
    const opts = (data?.equipments ?? [])
      .filter((e) => e.status !== "disabled")
      .map((e) => ({ value: e.name, label: `${e.name}（${e.code}）` }));
    const names = new Set(opts.map((o) => o.value));
    for (const r of dayItems) {
      const n = (r.equipment_name || "").trim();
      if (n && !names.has(n)) {
        names.add(n);
        opts.push({ value: n, label: n });
      }
    }
    return opts;
  }, [data?.equipments, dayItems]);

  const resourceOptions = useMemo(
    () =>
      (data?.resources ?? [])
        .filter((r) => r.status !== "disabled")
        .map((r) => ({ value: r.id, label: r.name })),
    [data?.resources],
  );

  const shiftOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: Array<{ value: string; label: string }> = [];
    for (const s of data?.shifts ?? []) {
      const fid = s.family_id;
      if (!fid || seen.has(fid)) continue;
      seen.add(fid);
      opts.push({ value: fid, label: s.name || fid });
    }
    return opts;
  }, [data?.shifts]);

  const applyShiftHint = async (personId: string, workDate?: string) => {
    if (!personId) {
      setShiftHintText(null);
      return { start: null as Dayjs | null, end: null as Dayjs | null };
    }
    try {
      const hint = await fetchShopFloorShiftHint(
        personId,
        workDate || submitWorkDate.format("YYYY-MM-DD"),
      );
      if (hint.found && hint.start_time && hint.end_time) {
        const start = parseHm(hint.start_time);
        const end = parseHm(hint.end_time);
        setShiftHintText(
          hint.shift_name
            ? `已带入班次「${hint.shift_name}」${hint.start_time}-${hint.end_time}，可改时分`
            : `已带入班次 ${hint.start_time}-${hint.end_time}，可改时分`,
        );
        return { start, end };
      }
      setShiftHintText(hint.message || "未找到当日班次，请自行填写起止时间");
      return { start: null, end: null };
    } catch {
      setShiftHintText("无法获取班次，请自行填写起止时间");
      return { start: null, end: null };
    }
  };

  const openSubmit = () => {
    form.resetFields();
    form.setFieldsValue({ person_id: undefined, rows: [emptyRow()] });
    setShiftHintText(null);
    setSubmitWorkDate(isSingleDay ? range[0] : dayjs(todayStr));
    setSubmitOpen(true);
  };

  const openSettings = () => {
    setGraceMinutes(grace);
    setBackfillDays(historyDays);
    setSettingsOpen(true);
  };

  const { mutate: doSaveSettings, loading: savingSettings } = useMutation(
    () =>
      updateShopFloorSettings({
        off_shift_grace_minutes: graceMinutes,
        history_backfill_days: backfillDays,
      }),
    {
      successMessage: "口径已保存",
      onSuccess: () => {
        setSettingsOpen(false);
        refreshAll();
      },
    },
  );

  const { mutate: doSubmit, loading: submitting } = useMutation(
    async (values: { person_id: string; rows: BatchRow[] }) => {
      const rows = (values.rows || []).map((row) => {
        const linkType = row.link_type || "work_order";
        const linkValue = (row.link_value || "").trim();
        const processNameRow = (row.process_name || "").trim();
        const tpl = processOptions.find(
          (t) => t.value === processNameRow || t.id === row.template_id,
        );
        const eqOpt = equipmentOptions.find(
          (e) => e.value === row.equipment_value || e.name === row.equipment_value,
        );
        const payload: {
          link_type: LinkType;
          process_name: string;
          template_id?: string;
          qty: number;
          start_time?: string;
          end_time?: string;
          work_order_id?: string;
          work_order_label?: string;
          product?: string;
          equipment_id?: string;
          equipment_name?: string;
          note?: string;
        } = {
          link_type: linkType,
          process_name: processNameRow,
          template_id: tpl?.id,
          qty: Number(row.qty) || 0,
          start_time: row.start_time ? row.start_time.format("HH:mm") : undefined,
          end_time: row.end_time ? row.end_time.format("HH:mm") : undefined,
          note: row.note,
        };
        if (linkType === "work_order") {
          const wo = workOrderOptions.find((w) => w.value === linkValue || w.id === linkValue);
          if (wo) payload.work_order_id = wo.id;
          else payload.work_order_label = linkValue;
        } else {
          payload.product = linkValue;
        }
        if (eqOpt) {
          payload.equipment_id = eqOpt.id;
          payload.equipment_name = eqOpt.name;
        } else if ((row.equipment_value || "").trim()) {
          payload.equipment_name = (row.equipment_value || "").trim();
        }
        return payload;
      });
      return submitShopFloorReportsBatch({
        person_id: values.person_id,
        work_date: submitDateStr,
        submitted_by: actorName,
        submitted_by_user_id: authUser?.id,
        rows,
      });
    },
    {
      successMessage: submitIsToday ? "已提交，等待确认" : "历史补报已提交，等待确认",
      onSuccess: () => {
        setSubmitOpen(false);
        form.resetFields();
        refreshAll();
      },
    },
  );

  const pendingIds = useMemo(
    () => items.filter((r) => r.status === "pending").map((r) => r.id),
    [items],
  );

  const { mutate: doReview, loading: reviewing } = useMutation(
    async (payload: {
      id?: string;
      ids?: string[];
      action: "confirm" | "reject";
      note?: string;
    }) => {
      const ids = payload.ids?.length
        ? payload.ids
        : payload.id
          ? [payload.id]
          : [];
      if (ids.length === 0) throw new Error("没有待处理的报工");
      if (ids.length === 1) {
        return reviewShopFloorReport(ids[0], {
          action: payload.action,
          reviewer: actorName,
          reviewer_user_id: authUser?.id,
          note: payload.note,
        });
      }
      return reviewShopFloorReportsBatch({
        ids,
        action: payload.action,
        reviewer: actorName,
        reviewer_user_id: authUser?.id,
        note: payload.note,
      });
    },
    {
      successMessage: "已处理",
      onSuccess: () => {
        setRejectOpen(false);
        setRejectIds([]);
        setRejectNote("");
        refreshAll();
      },
    },
  );

  const openReject = (id: string) => {
    setRejectIds([id]);
    setRejectNote("");
    setRejectOpen(true);
  };

  const openRejectAll = () => {
    if (!pendingIds.length) {
      message.info("当前筛选下没有待确认报工");
      return;
    }
    setRejectIds(pendingIds);
    setRejectNote("");
    setRejectOpen(true);
  };

  const confirmAllPending = () => {
    if (!pendingIds.length) {
      message.info("当前筛选下没有待确认报工");
      return;
    }
    Modal.confirm({
      title: `全部确认 ${pendingIds.length} 条？`,
      content: "仅处理当前筛选条件下的待确认报工，确认后会计入进度统计。",
      okText: "全部确认",
      onOk: () => doReview({ ids: pendingIds, action: "confirm" }),
    });
  };

  const { mutate: doDelete } = useMutation(
    (id: string) => deleteShopFloorReport(id),
    {
      successMessage: "已删除",
      onSuccess: () => refreshAll(),
    },
  );

  const openDetailReport = (row: ShopFloorReportItem) => {
    setDetailFinished(null);
    setDetailReport(row);
    setDetailOpen(true);
  };

  const openDetailFinished = (row: FinishedRow) => {
    setDetailReport(null);
    setDetailFinished(row);
    setDetailOpen(true);
  };

  const openResubmit = (row: ShopFloorReportItem) => {
    setResubmitRow(row);
    setResubmitQty(Number(row.qty) || 0);
    setResubmitProcess(row.process_name || "");
    setResubmitNote(row.note || "");
    setResubmitOpen(true);
  };

  const openCorrect = (row: ShopFloorReportItem) => {
    setCorrectRow(row);
    setCorrectQty(Number(row.qty) || 0);
    setCorrectNote("");
    setCorrectOpen(true);
  };

  const { mutate: doResubmit, loading: resubmitting } = useMutation(
    async () => {
      if (!resubmitRow) throw new Error("无重报记录");
      return resubmitShopFloorReport(resubmitRow.id, {
        qty: resubmitQty,
        process_name: resubmitProcess.trim(),
        note: resubmitNote.trim(),
        submitted_by: actorName,
      });
    },
    {
      successMessage: "已重报，等待确认",
      onSuccess: () => {
        setResubmitOpen(false);
        setResubmitRow(null);
        refreshAll();
      },
    },
  );

  const { mutate: doCorrect, loading: correcting } = useMutation(
    async () => {
      if (!correctRow) throw new Error("无修正记录");
      const reason = correctNote.trim();
      if (!reason) throw new Error("请填写修正原因");
      return correctShopFloorReport(correctRow.id, {
        qty: correctQty,
        note: reason,
        reviewed_by: actorName,
      });
    },
    {
      successMessage: "已修正，等待再确认",
      onSuccess: () => {
        setCorrectOpen(false);
        setCorrectRow(null);
        setCorrectNote("");
        refreshAll();
      },
    },
  );

  const finishProductOptions = useMemo(() => {
    const byValue = new Map<
      string,
      { value: string; label: string; last_process?: string }
    >();
    const push = (value?: string, label?: string, last_process?: string) => {
      const v = (value || "").trim();
      if (!v || byValue.has(v)) return;
      byValue.set(v, {
        value: v,
        label: (label || v).trim() || v,
        last_process: last_process || undefined,
      });
    };
    for (const p of stats?.finished?.product_options ?? []) {
      push(p.product, p.code ? `${p.product}（${p.code}）` : p.product, p.last_process);
    }
    for (const p of data?.product_options ?? []) {
      push(p, p);
    }
    for (const row of stats?.finished?.suggested ?? []) {
      push(row.product, row.product, row.last_process);
    }
    return Array.from(byValue.values());
  }, [stats?.finished?.product_options, stats?.finished?.suggested, data?.product_options]);

  const finishedRows = stats?.finished?.suggested ?? [];
  const finishedSpans = useMemo(
    () => buildDateProductRowSpans(finishedRows),
    [finishedRows],
  );

  const resolveFinishShift = (row?: FinishedRow | null) => {
    const shiftFamilyId =
      finishShiftFamilyId || row?.shift_family_id || undefined;
    const shiftName =
      shiftOptions.find((s) => s.value === shiftFamilyId)?.label ||
      (row?.shift_name && row.shift_name !== "—" ? row.shift_name : undefined);
    return { shiftFamilyId, shiftName };
  };

  const { mutate: doFinishConfirm, loading: finishing } = useMutation(
    async () => {
      const isApply = finishAction === "apply";
      const workDate = isApply
        ? finishDate.format("YYYY-MM-DD")
        : finishRow?.work_date;
      const product = isApply ? (finishProduct || "").trim() : finishRow?.product;
      if (!workDate || !product) throw new Error("请选择日期与产品");
      const { shiftFamilyId, shiftName } = resolveFinishShift(finishRow);
      if (!shiftFamilyId && !shiftName) {
        throw new Error("请选择班次");
      }
      const suggested = isApply ? 0 : Number(finishRow?.suggested_qty) || 0;
      const messages: Record<FinishAction, string> = {
        apply: "已提交本班成品申请",
        confirm: "本班成品已确认",
        modify: "本班数量已修改",
      };
      const result = await confirmShopFloorFinished({
        work_date: workDate,
        product,
        confirmed_qty: finishQty,
        qualified_qty: finishQualifiedQty,
        suggested_qty: suggested,
        action: finishAction,
        confirmed_by: actorName,
        submitted_by:
          finishAction === "apply"
            ? actorName
            : finishRow?.submitted_by ||
              finishRow?.applicant_names?.split("、")[0] ||
              actorName,
        shift_name: shiftName || null,
        shift_family_id: shiftFamilyId || null,
      });
      return { result, tip: messages[finishAction] };
    },
    {
      successMessage: (data) => data.tip,
      onSuccess: () => {
        setFinishOpen(false);
        setFinishRow(null);
        setFinishShiftFamilyId(undefined);
        setFinishProductLocked(false);
        setFinishBaseline(null);
        refreshAll();
      },
    },
  );

  const { mutate: doFinishReject, loading: finishRejecting } = useMutation(
    async () => {
      const row = finishRejectRow;
      if (!row) throw new Error("请选择要驳回的行");
      const note = finishRejectNote.trim();
      if (!note) throw new Error("请写明驳回原因");
      const fam =
        row.shift_family_id ||
        shiftOptions.find((s) => s.label === row.shift_name)?.value;
      const shiftName =
        row.shift_name && row.shift_name !== "—"
          ? row.shift_name
          : shiftOptions.find((s) => s.value === fam)?.label;
      if (!fam && !shiftName) throw new Error("缺少班次，无法驳回");
      const finished = Number(row.confirmed_qty ?? row.suggested_qty ?? 0);
      return confirmShopFloorFinished({
        work_date: row.work_date,
        product: row.product,
        confirmed_qty: finished,
        qualified_qty:
          row.qualified_qty != null ? Number(row.qualified_qty) : finished,
        suggested_qty: Number(row.suggested_qty) || 0,
        action: "reject",
        confirmed_by: actorName,
        submitted_by: row.submitted_by || actorName,
        note,
        shift_name: shiftName || null,
        shift_family_id: fam || null,
      });
    },
    {
      successMessage: "已驳回本班成品",
      onSuccess: () => {
        setFinishRejectOpen(false);
        setFinishRejectRow(null);
        setFinishRejectNote("");
        refreshAll();
      },
    },
  );

  const openFinish = (row: FinishedRow, action: FinishAction) => {
    setFinishAction(action);
    setFinishRow(row);
    setFinishDate(dayjs(row.work_date));
    setFinishProduct(row.product);
    setFinishProductLocked(true);
    const fam =
      row.shift_family_id ||
      shiftOptions.find((s) => s.label === row.shift_name)?.value;
    setFinishShiftFamilyId(fam || undefined);
    const suggested = Number(row.suggested_qty);
    const hasWritten =
      row.confirmed_qty != null ||
      row.qualified_qty != null ||
      row.status === "confirmed" ||
      row.status === "pending";
    const finished =
      row.confirmed_qty != null && row.confirmed_qty !== undefined
        ? Number(row.confirmed_qty)
        : Number.isFinite(suggested)
          ? suggested
          : 0;
    const qualified =
      row.qualified_qty != null && row.qualified_qty !== undefined
        ? Number(row.qualified_qty)
        : finished;
    setFinishQty(finished);
    setFinishQualifiedQty(qualified);
    setFinishBaseline({
      qty: row.confirmed_qty != null ? Number(row.confirmed_qty) : null,
      qualified: row.qualified_qty != null ? Number(row.qualified_qty) : null,
      hasWritten,
    });
    setFinishOpen(true);
  };

  /** 手工登记；若从某行进入则预填并锁定产品 */
  const openFinishCreate = (fromRow?: FinishedRow) => {
    setFinishAction("apply");
    setFinishRow(fromRow || null);
    if (fromRow) {
      setFinishDate(dayjs(fromRow.work_date));
      setFinishProduct(fromRow.product);
      setFinishProductLocked(true);
      const fam =
        fromRow.shift_family_id ||
        shiftOptions.find((s) => s.label === fromRow.shift_name)?.value;
      setFinishShiftFamilyId(fam || undefined);
      const suggested = Number(fromRow.suggested_qty) || 0;
      const finished =
        fromRow.confirmed_qty != null ? Number(fromRow.confirmed_qty) : suggested;
      const qualified =
        fromRow.qualified_qty != null ? Number(fromRow.qualified_qty) : finished;
      setFinishQty(finished);
      setFinishQualifiedQty(qualified);
      setFinishBaseline({
        qty: fromRow.confirmed_qty != null ? Number(fromRow.confirmed_qty) : null,
        qualified: fromRow.qualified_qty != null ? Number(fromRow.qualified_qty) : null,
        hasWritten:
          fromRow.confirmed_qty != null ||
          fromRow.qualified_qty != null ||
          fromRow.status === "confirmed" ||
          fromRow.status === "pending",
      });
    } else {
      setFinishDate(range[1] || dayjs());
      setFinishProduct(undefined);
      setFinishProductLocked(false);
      setFinishShiftFamilyId(undefined);
      setFinishQty(0);
      setFinishQualifiedQty(0);
      setFinishBaseline(null);
    }
    setFinishOpen(true);
  };

  const findExistingFinishSlot = () => {
    const workDate = finishDate.format("YYYY-MM-DD");
    const product = (finishProduct || "").trim();
    const { shiftFamilyId, shiftName } = resolveFinishShift(finishRow);
    if (!workDate || !product) return null;
    return (
      finishedRows.find((r) => {
        if ((r.work_date || "") !== workDate) return false;
        if ((r.product || "") !== product) return false;
        const sameFam =
          shiftFamilyId && r.shift_family_id && r.shift_family_id === shiftFamilyId;
        const sameName =
          shiftName && r.shift_name && r.shift_name !== "—" && r.shift_name === shiftName;
        return Boolean(sameFam || sameName);
      }) || null
    );
  };

  /** 已有数据改写时二次确认；取消则保持原弹窗打开 */
  const submitFinishWithOverwriteGuard = () =>
    new Promise<void>((resolve, reject) => {
      const proceed = async () => {
        try {
          await doFinishConfirm();
          resolve();
        } catch (e) {
          reject(e);
        }
      };
      if (finishAction === "apply") {
        const existing = findExistingFinishSlot();
        const written =
          existing &&
          (existing.status === "confirmed" ||
            existing.status === "pending" ||
            existing.confirmed_qty != null);
        if (written) {
          Modal.confirm({
            title: "覆盖已有成品记录？",
            content: `「${existing!.work_date} · ${existing!.product} · ${
              existing!.shift_name || "班次"
            }」已有${
              existing!.status === "confirmed" ? "已确认" : "待确认"
            }数量（成品 ${existing!.confirmed_qty ?? "—"} / 合格 ${
              existing!.qualified_qty ?? existing!.confirmed_qty ?? "—"
            }）。继续将按本次填写覆盖，是否继续？`,
            okText: "覆盖并提交",
            cancelText: "取消",
            onOk: proceed,
            onCancel: () => reject(),
          });
          return;
        }
      } else if (
        finishBaseline?.hasWritten &&
        (finishBaseline.qty != null || finishBaseline.qualified != null) &&
        (finishQty !== (finishBaseline.qty ?? finishQty) ||
          finishQualifiedQty !== (finishBaseline.qualified ?? finishQualifiedQty))
      ) {
        Modal.confirm({
          title: "覆盖已填数量？",
          content: `原成品 ${finishBaseline.qty ?? "—"} / 合格 ${
            finishBaseline.qualified ?? "—"
          }，将改为成品 ${finishQty} / 合格 ${finishQualifiedQty}。是否覆盖？`,
          okText: "覆盖",
          cancelText: "取消",
          onOk: proceed,
          onCancel: () => reject(),
        });
        return;
      }
      void proceed();
    });

  const openFinishReject = (row: FinishedRow) => {
    setFinishRejectRow(row);
    setFinishRejectNote("");
    setFinishRejectOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="每日报工"
        subtitle={`应报=下班+宽限（${grace} 分钟）后才催；支持近 ${historyDays} 天历史补报。进度见同级菜单。`}
        extra={
          <Space wrap>
            <RangePicker
              value={range}
              allowClear={false}
              onChange={(v) => {
                if (v?.[0] && v?.[1]) setRange([v[0], v[1]]);
              }}
            />
            {canReview ? (
              <Button onClick={openSettings}>报工口径</Button>
            ) : null}
            <AuthButton
              type="primary"
              icon={<PlusOutlined />}
              permission={PERM_REPORT}
              onClick={openSubmit}
            >
              下班提交 / 补报
            </AuthButton>
          </Space>
        }
      />

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={
          att?.note ||
          `应报仅统计有排班且已过下班+宽限的人×日；未开班不算欠报。产量归属班次日；申请人/确认人会写入报工记录。`
        }
      />

      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Select
            allowClear
            placeholder="班组"
            style={{ width: 140 }}
            value={resourceId}
            onChange={setResourceId}
            options={resourceOptions}
          />
          <Select
            allowClear
            placeholder="班次"
            style={{ width: 140 }}
            value={shiftFamilyId}
            onChange={setShiftFamilyId}
            options={shiftOptions}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="工序"
            style={{ width: 140 }}
            value={processName}
            onChange={setProcessName}
            options={processFilterOptions}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="设备"
            style={{ width: 160 }}
            value={equipmentKey}
            onChange={setEquipmentKey}
            options={equipmentFilterOptions}
          />
          {(att?.unreported ?? 0) > 0 ? (
            <Button onClick={() => setUnreportedOpen(true)}>
              未报名单（{att?.unreported}）
            </Button>
          ) : null}
        </Space>
      </Card>

      <KpiRow items={dayKpis} loading={(loading || statsLoading) && !data} />

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} md={8}>
          <Card size="small" title="各工序产量" loading={statsLoading && !stats}>
            {processChart.length ? (
              <BarChart data={processChart} height={240} unit="件" />
            ) : (
              <Typography.Text type="secondary">暂无报工产量</Typography.Text>
            )}
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small" title="设备产量" loading={statsLoading && !stats}>
            {equipmentChart.length ? (
              <PieChart data={equipmentChart} height={240} legendPosition="right" />
            ) : (
              <Typography.Text type="secondary">暂无设备数据</Typography.Text>
            )}
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small" title="各班已报人日" loading={statsLoading && !stats}>
            {shiftAttChart.length ? (
              <BarChart data={shiftAttChart} height={240} unit="人日" />
            ) : (
              <Typography.Text type="secondary">区间内无排班应报</Typography.Text>
            )}
          </Card>
        </Col>
      </Row>

      <Card
        size="small"
        title="成品确认"
        style={{ marginBottom: 16 }}
        extra={
          <Space wrap>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {stats?.finished?.note ||
                "同日同产品合并；按班确认/修改/驳回；日合计=各班已确认之和"}
            </Typography.Text>
            <AuthButton
              size="small"
              permission={PERM_REVIEW}
              onClick={() => openFinishCreate()}
            >
              手工登记
            </AuthButton>
          </Space>
        }
      >
        <Table
          size="small"
          rowKey={(r) =>
            `${r.work_date}-${r.product}-${r.shift_family_id || r.shift_name || "na"}`
          }
          pagination={{ pageSize: 15, hideOnSinglePage: true }}
          loading={statsLoading && !stats}
          dataSource={finishedRows}
          scroll={{ x: 1180 }}
          locale={{ emptyText: "暂无产品；请先在基础信息维护，或点「手工登记」" }}
          columns={[
            {
              title: "归属日",
              dataIndex: "work_date",
              width: 110,
              onCell: (_: FinishedRow, index?: number) => ({
                rowSpan: index == null ? 1 : finishedSpans.dateSpan[index] || 0,
              }),
            },
            {
              title: "产品",
              dataIndex: "product",
              width: 140,
              onCell: (_: FinishedRow, index?: number) => ({
                rowSpan: index == null ? 1 : finishedSpans.productSpan[index] || 0,
              }),
            },
            {
              title: "班次",
              dataIndex: "shift_name",
              width: 90,
              render: (v: string) => (v && v !== "—" ? <Tag>{v}</Tag> : "—"),
            },
            {
              title: "末道工序",
              dataIndex: "last_process",
              width: 90,
              onCell: (_: FinishedRow, index?: number) => ({
                rowSpan: index == null ? 1 : finishedSpans.productSpan[index] || 0,
              }),
              render: (v: string) => v || "—",
            },
            {
              title: "本班成品",
              dataIndex: "confirmed_qty",
              width: 100,
              render: (v: number | null | undefined, row: FinishedRow) => {
                if (row.status === "rejected") {
                  return (
                    <Tag
                      color={SHOP_FLOOR_STATUS_COLOR.rejected}
                      title={row.reject_note || undefined}
                    >
                      {statusLabelOf("rejected")}
                    </Tag>
                  );
                }
                if (row.status === "pending" && v != null) {
                  return (
                    <Tag color={SHOP_FLOOR_STATUS_COLOR.pending}>
                      {v}·{statusLabelOf("pending")}
                    </Tag>
                  );
                }
                if (v != null) return <Tag>{v}</Tag>;
                return <Tag>{statusLabelOf("pending")}</Tag>;
              },
            },
            {
              title: "质检合格",
              dataIndex: "qualified_qty",
              width: 100,
              render: (v: number | null | undefined, row: FinishedRow) => {
                if (row.status === "rejected") return "—";
                const show =
                  v != null
                    ? Number(v)
                    : row.confirmed_qty != null
                      ? Number(row.confirmed_qty)
                      : null;
                if (show == null) return "—";
                if (row.status === "confirmed") {
                  return <Tag color={SHOP_FLOOR_STATUS_COLOR.confirmed}>{show}</Tag>;
                }
                if (row.status === "pending") {
                  return (
                    <Tag color={SHOP_FLOOR_STATUS_COLOR.pending}>
                      {show}·{statusLabelOf("pending")}
                    </Tag>
                  );
                }
                return show;
              },
            },
            {
              title: "日合计(合格)",
              dataIndex: "day_confirmed_qty",
              width: 110,
              onCell: (_: FinishedRow, index?: number) => ({
                rowSpan: index == null ? 1 : finishedSpans.dayQtySpan[index] || 0,
              }),
              render: (v: number | null | undefined) =>
                v != null ? (
                  <Typography.Text type="secondary">{v}</Typography.Text>
                ) : (
                  "—"
                ),
            },
            {
              title: "申请人",
              width: 100,
              ellipsis: true,
              render: (_: unknown, row: FinishedRow) =>
                row.submitted_by || row.applicant_names || "—",
            },
            {
              title: "申请时间",
              width: 140,
              render: (_: unknown, row: FinishedRow) =>
                formatDateTime(row.submitted_at || row.first_submitted_at),
            },
            {
              title: "确认人",
              width: 100,
              ellipsis: true,
              render: (_: unknown, row: FinishedRow) => row.confirmed_by || "—",
            },
            {
              title: "确认时间",
              width: 140,
              render: (_: unknown, row: FinishedRow) => formatDateTime(row.confirmed_at),
            },
            {
              title: "操作",
              width: 136,
              fixed: "right",
              render: (_: unknown, row: FinishedRow) => {
                const detailBtn = (
                  <Tooltip title="详情">
                    <Button
                      type="link"
                      size="small"
                      aria-label="详情"
                      icon={<EyeOutlined />}
                      onClick={() => openDetailFinished(row)}
                    />
                  </Tooltip>
                );
                if (!canReview) {
                  return <Space size={0}>{detailBtn}</Space>;
                }
                const st = row.status;
                const noShift = !row.shift_name || row.shift_name === "—";
                if (noShift && !row.shift_family_id) {
                  return (
                    <Space size={0} wrap={false}>
                      {detailBtn}
                      <Tooltip title="去登记">
                        <Button
                          type="link"
                          size="small"
                          aria-label="去登记"
                          icon={<FormOutlined />}
                          onClick={() => openFinishCreate(row)}
                        />
                      </Tooltip>
                    </Space>
                  );
                }
                if (st === "confirmed") {
                  return (
                    <Space size={0} wrap={false}>
                      {detailBtn}
                      <Tooltip title="修改">
                        <Button
                          type="link"
                          size="small"
                          aria-label="修改"
                          icon={<EditOutlined />}
                          onClick={() => openFinish(row, "modify")}
                        />
                      </Tooltip>
                      <Tooltip title="驳回">
                        <Button
                          type="link"
                          size="small"
                          danger
                          aria-label="驳回"
                          icon={<CloseOutlined />}
                          onClick={() => openFinishReject(row)}
                        />
                      </Tooltip>
                    </Space>
                  );
                }
                if (st === "pending") {
                  return (
                    <Space size={0} wrap={false}>
                      {detailBtn}
                      <Tooltip title="确认">
                        <Button
                          type="link"
                          size="small"
                          aria-label="确认"
                          icon={<CheckOutlined />}
                          onClick={() => openFinish(row, "confirm")}
                        />
                      </Tooltip>
                      <Tooltip title="修改">
                        <Button
                          type="link"
                          size="small"
                          aria-label="修改"
                          icon={<EditOutlined />}
                          onClick={() => openFinish(row, "modify")}
                        />
                      </Tooltip>
                      <Tooltip title="驳回">
                        <Button
                          type="link"
                          size="small"
                          danger
                          aria-label="驳回"
                          icon={<CloseOutlined />}
                          onClick={() => openFinishReject(row)}
                        />
                      </Tooltip>
                    </Space>
                  );
                }
                if (st === "rejected") {
                  return (
                    <Space size={0} wrap={false}>
                      {detailBtn}
                      <Tooltip title="重新确认">
                        <Button
                          type="link"
                          size="small"
                          aria-label="重新确认"
                          icon={<CheckOutlined />}
                          onClick={() => openFinish(row, "confirm")}
                        />
                      </Tooltip>
                    </Space>
                  );
                }
                return (
                  <Space size={0} wrap={false}>
                    {detailBtn}
                    <Tooltip title="确认">
                      <Button
                        type="link"
                        size="small"
                        aria-label="确认"
                        icon={<CheckOutlined />}
                        onClick={() => openFinish(row, "confirm")}
                      />
                    </Tooltip>
                  </Space>
                );
              },
            },
          ]}
        />
      </Card>

      <DataTable<ShopFloorReportItem>
        rowKey="id"
        loading={loading}
        dataSource={items}
        scroll={{ x: 1480 }}
        title={() => (
          <Space wrap>
            <span style={{ fontWeight: 600 }}>报工明细</span>
            <Select
              allowClear
              placeholder="状态"
              style={{ width: 120 }}
              value={statusFilter}
              onChange={setStatusFilter}
              options={statusDictOptions}
            />
            {canReview ? (
              <>
                <Button
                  type="primary"
                  size="small"
                  icon={<CheckOutlined />}
                  disabled={!pendingIds.length}
                  loading={reviewing}
                  onClick={confirmAllPending}
                >
                  全部确认{pendingIds.length ? `（${pendingIds.length}）` : ""}
                </Button>
                <Button
                  danger
                  size="small"
                  icon={<CloseOutlined />}
                  disabled={!pendingIds.length}
                  loading={reviewing}
                  onClick={openRejectAll}
                >
                  全部驳回{pendingIds.length ? `（${pendingIds.length}）` : ""}
                </Button>
              </>
            ) : null}
          </Space>
        )}
        columns={[
          { title: "作业人", dataIndex: "person_name", width: 90 },
          {
            title: "归属日",
            dataIndex: "work_date",
            width: 120,
            render: (v: string, row) => (
              <Space size={4}>
                <span>{v}</span>
                {row.is_backfill ? <Tag>补报</Tag> : null}
              </Space>
            ),
          },
          {
            title: "所属班",
            width: 90,
            render: (_: unknown, row) => row.shift_name || "—",
          },
          {
            title: "状态",
            dataIndex: "status",
            width: 90,
            render: (v: string) => (
              <StatusTag
                value={v}
                typeCode={SHOP_FLOOR_DICT.reportStatus}
                colorMap={SHOP_FLOOR_STATUS_COLOR}
              />
            ),
          },
          {
            title: "申请人",
            width: 90,
            render: (_: unknown, row) => row.applicant_name || row.submitted_by || "—",
          },
          {
            title: "申请时间",
            width: 150,
            render: (_: unknown, row) => {
              const t = row.submitted_at;
              if (!t) return "—";
              return t.length >= 16 ? `${t.slice(0, 10)} ${t.slice(11, 16)}` : t;
            },
          },
          {
            title: "确认人",
            width: 90,
            render: (_: unknown, row) => {
              if (row.status === "pending") return "—";
              return row.confirmer_name || row.reviewed_by || "—";
            },
          },
          {
            title: "确认时间",
            width: 150,
            render: (_: unknown, row) => {
              if (row.status === "pending") return "—";
              const t = row.reviewed_at;
              if (!t) return "—";
              return t.length >= 16 ? `${t.slice(0, 10)} ${t.slice(11, 16)}` : t;
            },
          },
          {
            title: "工单 / 产品",
            width: 180,
            render: (_: unknown, row) => (
              <span>
                <Tag>{linkTypeLabelOf(row.link_type)}</Tag>
                {row.work_order_label || row.work_order_code || row.product_display || "—"}
              </span>
            ),
          },
          { title: "工序", dataIndex: "process_name", width: 100 },
          {
            title: "设备",
            dataIndex: "equipment_name",
            width: 100,
            render: (v) => v || "—",
          },
          {
            title: "数量",
            dataIndex: "qty",
            width: 80,
            render: (v: number) => <Typography.Text strong>{v}</Typography.Text>,
          },
          {
            title: "时段",
            width: 110,
            render: (_: unknown, row) =>
              row.start_time && row.end_time ? `${row.start_time}-${row.end_time}` : "—",
          },
          { title: "工时", dataIndex: "hours", width: 70 },
          {
            title: "报工备注",
            dataIndex: "note",
            width: 120,
            ellipsis: true,
            render: (v: string) => v || "—",
          },
          {
            title: "驳回原因",
            dataIndex: "review_note",
            width: 160,
            ellipsis: true,
            render: (v: string, row) => {
              if (row.status !== "rejected") {
                return v ? (
                  <Typography.Text type="secondary">{v}</Typography.Text>
                ) : (
                  "—"
                );
              }
              return v ? (
                <Typography.Text type="danger">{v}</Typography.Text>
              ) : (
                <Typography.Text type="secondary">未填写</Typography.Text>
              );
            },
          },
          {
            title: "操作",
            width: 168,
            fixed: "right",
            render: (_: unknown, row) => {
              const dayDiff = dayjs(todayStr).diff(dayjs(row.work_date), "day");
              const canDelete =
                dayDiff >= 0 &&
                dayDiff <= historyDays &&
                (row.status === "pending" || row.status === "rejected");
              return (
                <Space size={0} wrap={false}>
                  <Tooltip title="详情">
                    <Button
                      type="link"
                      size="small"
                      aria-label="详情"
                      icon={<EyeOutlined />}
                      onClick={() => openDetailReport(row)}
                    />
                  </Tooltip>
                  {row.status === "pending" ? (
                    <>
                      <Tooltip title="确认">
                        <span>
                          <AuthButton
                            type="link"
                            size="small"
                            aria-label="确认"
                            icon={<CheckOutlined />}
                            permission={PERM_REVIEW}
                            loading={reviewing}
                            onClick={() => doReview({ id: row.id, action: "confirm" })}
                          />
                        </span>
                      </Tooltip>
                      <Tooltip title="驳回">
                        <span>
                          <AuthButton
                            type="link"
                            size="small"
                            danger
                            aria-label="驳回"
                            icon={<CloseOutlined />}
                            permission={PERM_REVIEW}
                            loading={reviewing}
                            onClick={() => openReject(row.id)}
                          />
                        </span>
                      </Tooltip>
                    </>
                  ) : null}
                  {row.status === "rejected" && canReport ? (
                    <Tooltip title="重报">
                      <span>
                        <AuthButton
                          type="link"
                          size="small"
                          aria-label="重报"
                          icon={<RedoOutlined />}
                          permission={PERM_REPORT}
                          onClick={() => openResubmit(row)}
                        />
                      </span>
                    </Tooltip>
                  ) : null}
                  {row.status === "confirmed" && canReview ? (
                    <Tooltip title="修正">
                      <span>
                        <AuthButton
                          type="link"
                          size="small"
                          aria-label="修正"
                          icon={<EditOutlined />}
                          permission={PERM_REVIEW}
                          onClick={() => openCorrect(row)}
                        />
                      </span>
                    </Tooltip>
                  ) : null}
                  {canDelete ? (
                    <Tooltip title="删除">
                      <span>
                        <AuthButton
                          type="link"
                          size="small"
                          danger
                          aria-label="删除"
                          icon={<DeleteOutlined />}
                          permission={PERM_REPORT}
                          onClick={() => doDelete(row.id)}
                        />
                      </span>
                    </Tooltip>
                  ) : null}
                </Space>
              );
            },
          },
        ]}
      />

      <Drawer
        title="未报名单"
        open={unreportedOpen}
        onClose={() => setUnreportedOpen(false)}
        width={480}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={`以下为人×日：有排班、已过下班+宽限（${grace} 分钟）且未提交任何报工（待确认/已确认均算已报）；未开班不在此列。`}
        />
        <Table
          size="small"
          rowKey={(r) => `${r.work_date}-${r.person_id}`}
          pagination={{ pageSize: 20 }}
          dataSource={att?.unreported_list ?? []}
          columns={[
            { title: "日期", dataIndex: "work_date", width: 110 },
            { title: "人员", dataIndex: "person_name" },
            { title: "班次", dataIndex: "shift_name", width: 100 },
          ]}
        />
      </Drawer>

      <Drawer
        title={
          detailReport
            ? `报工详情 · ${detailReport.person_name || ""} · ${detailReport.work_date || ""}`
            : detailFinished
              ? `成品详情 · ${detailFinished.product || ""} · ${detailFinished.shift_name || ""}`
              : "审计详情"
        }
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetailReport(null);
          setDetailFinished(null);
        }}
        width={520}
      >
        {detailReport ? (
          <Space direction="vertical" style={{ width: "100%" }} size={12}>
            <div>
              <Typography.Text type="secondary">当前状态</Typography.Text>
              <div>
                <StatusTag
                  value={detailReport.status}
                  typeCode={SHOP_FLOOR_DICT.reportStatus}
                  colorMap={SHOP_FLOOR_STATUS_COLOR}
                />
              </div>
            </div>
            <Row gutter={12}>
              <Col span={12}>
                <Typography.Text type="secondary">数量</Typography.Text>
                <div>{detailReport.qty}</div>
              </Col>
              <Col span={12}>
                <Typography.Text type="secondary">工序</Typography.Text>
                <div>{detailReport.process_name || "—"}</div>
              </Col>
            </Row>
            {detailReport.status === "rejected" && detailReport.review_note ? (
              <Alert
                type="warning"
                showIcon
                message="驳回原因"
                description={detailReport.review_note}
              />
            ) : null}
            <Typography.Text strong>操作历史</Typography.Text>
            <Table
              size="small"
              pagination={false}
              rowKey={(r) => r.id}
              locale={{ emptyText: "暂无历史（旧数据可能无留痕）" }}
              dataSource={[...(detailReport.history || [])].reverse()}
              columns={[
                {
                  title: "时间",
                  dataIndex: "at",
                  width: 140,
                  render: (v: string) => formatDateTime(v),
                },
                {
                  title: "动作",
                  width: 110,
                  render: (_: unknown, r: ShopFloorAuditEntry) => actionLabelOf(r),
                },
                { title: "操作人", dataIndex: "actor", width: 80 },
                {
                  title: "说明",
                  render: (_: unknown, r: ShopFloorAuditEntry) => formatAuditNote(r),
                },
              ]}
            />
          </Space>
        ) : null}
        {detailFinished ? (
          <Space direction="vertical" style={{ width: "100%" }} size={12}>
            <div>
              <Typography.Text type="secondary">当前状态</Typography.Text>
              <div>
                <StatusTag
                  value={detailFinished.status || "pending"}
                  typeCode={SHOP_FLOOR_DICT.reportStatus}
                  colorMap={SHOP_FLOOR_STATUS_COLOR}
                />
              </div>
            </div>
            <Row gutter={12}>
              <Col span={8}>
                <Typography.Text type="secondary">本班成品</Typography.Text>
                <div>{detailFinished.confirmed_qty ?? "—"}</div>
              </Col>
              <Col span={8}>
                <Typography.Text type="secondary">质检合格</Typography.Text>
                <div>
                  {detailFinished.qualified_qty ?? detailFinished.confirmed_qty ?? "—"}
                </div>
              </Col>
              <Col span={8}>
                <Typography.Text type="secondary">归属日</Typography.Text>
                <div>{detailFinished.work_date}</div>
              </Col>
            </Row>
            {detailFinished.status === "rejected" && detailFinished.reject_note ? (
              <Alert
                type="warning"
                showIcon
                message="驳回原因"
                description={detailFinished.reject_note}
              />
            ) : null}
            <Typography.Text strong>操作历史</Typography.Text>
            <Table
              size="small"
              pagination={false}
              rowKey={(r) => r.id}
              locale={{ emptyText: "暂无历史（未确认或旧数据可能无留痕）" }}
              dataSource={[...(detailFinished.history || [])].reverse()}
              columns={[
                {
                  title: "时间",
                  dataIndex: "at",
                  width: 140,
                  render: (v: string) => formatDateTime(v),
                },
                {
                  title: "动作",
                  width: 110,
                  render: (_: unknown, r: ShopFloorAuditEntry) => actionLabelOf(r),
                },
                { title: "操作人", dataIndex: "actor", width: 80 },
                {
                  title: "说明",
                  render: (_: unknown, r: ShopFloorAuditEntry) => formatAuditNote(r),
                },
              ]}
            />
          </Space>
        ) : null}
      </Drawer>

      <Modal
        title={rejectIds.length > 1 ? `全部驳回（${rejectIds.length} 条）` : "驳回报工"}
        open={rejectOpen}
        destroyOnHidden
        confirmLoading={reviewing}
        okText="确认驳回"
        okButtonProps={{ danger: true }}
        onCancel={() => {
          setRejectOpen(false);
          setRejectIds([]);
          setRejectNote("");
        }}
        onOk={async () => {
          const note = rejectNote.trim();
          if (!note) {
            message.warning("请填写驳回原因");
            return;
          }
          if (!rejectIds.length) return;
          await doReview({ ids: rejectIds, action: "reject", note });
        }}
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          {rejectIds.length > 1
            ? "将使用同一原因驳回当前筛选下全部待确认报工，方便作业人改正后重报。"
            : "请说明哪里不对，方便作业人改正后重报。"}
        </Typography.Paragraph>
        <Input.TextArea
          rows={4}
          maxLength={200}
          showCount
          placeholder="例如：数量与实物不符、工序选错、设备填错…"
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
        />
      </Modal>

      <Modal
        title={`驳回后重报 · ${resubmitRow?.person_name || ""} · ${resubmitRow?.work_date || ""}`}
        open={resubmitOpen}
        destroyOnHidden
        confirmLoading={resubmitting}
        okText="提交重报"
        onCancel={() => {
          setResubmitOpen(false);
          setResubmitRow(null);
        }}
        onOk={async () => {
          if (resubmitQty <= 0) {
            message.warning("完成数量须大于 0");
            return;
          }
          if (!resubmitProcess.trim()) {
            message.warning("请填写工序");
            return;
          }
          await doResubmit();
        }}
      >
        {resubmitRow?.review_note ? (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="上次驳回原因"
            description={resubmitRow.review_note}
          />
        ) : null}
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>工序</Typography.Text>
            <Input
              value={resubmitProcess}
              onChange={(e) => setResubmitProcess(e.target.value)}
              placeholder="工序名称"
            />
          </div>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>数量</Typography.Text>
            <InputNumber
              min={0.01}
              style={{ width: "100%" }}
              value={resubmitQty}
              onChange={(v) => setResubmitQty(Number(v) || 0)}
            />
          </div>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>备注</Typography.Text>
            <Input.TextArea
              rows={3}
              maxLength={200}
              showCount
              value={resubmitNote}
              onChange={(e) => setResubmitNote(e.target.value)}
              placeholder="可选：说明改正内容"
            />
          </div>
        </Space>
      </Modal>

      <Modal
        title={`修正已确认报工 · ${correctRow?.person_name || ""} · ${correctRow?.work_date || ""}`}
        open={correctOpen}
        destroyOnHidden
        confirmLoading={correcting}
        okText="提交修正"
        onCancel={() => {
          setCorrectOpen(false);
          setCorrectRow(null);
          setCorrectNote("");
        }}
        onOk={async () => {
          if (correctQty <= 0) {
            message.warning("完成数量须大于 0");
            return;
          }
          if (!correctNote.trim()) {
            message.warning("修正请写明原因，便于审计");
            return;
          }
          await doCorrect();
        }}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="修正后回到待确认，须再次确认才计入进度；全程写入操作历史。"
        />
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>数量</Typography.Text>
            <InputNumber
              min={0.01}
              style={{ width: "100%" }}
              value={correctQty}
              onChange={(v) => setCorrectQty(Number(v) || 0)}
            />
          </div>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>
              修正原因（必填）
            </Typography.Text>
            <Input.TextArea
              rows={3}
              maxLength={200}
              showCount
              value={correctNote}
              onChange={(e) => setCorrectNote(e.target.value)}
              placeholder="例如：点数有误，由 120 改为 118"
            />
          </div>
        </Space>
      </Modal>

      <Modal
        title={
          finishAction === "apply"
            ? "手工登记本班成品"
            : finishAction === "modify"
              ? `修改本班数量 · ${finishRow?.product || ""} · ${finishRow?.shift_name || ""}`
              : `确认本班成品 · ${finishRow?.product || ""} · ${finishRow?.shift_name || ""}`
        }
        open={finishOpen}
        destroyOnHidden
        onCancel={() => {
          setFinishOpen(false);
          setFinishRow(null);
          setFinishShiftFamilyId(undefined);
          setFinishProductLocked(false);
          setFinishBaseline(null);
        }}
        confirmLoading={finishing}
        okText={
          finishAction === "apply" ? "提交申请" : finishAction === "modify" ? "保存数量" : "确认"
        }
        onOk={async () => {
          if (!canReview) {
            message.warning("无成品确认权限");
            return;
          }
          if (finishAction === "apply") {
            if (!finishProduct) {
              message.warning("请选择产品");
              return;
            }
            if (!finishShiftFamilyId) {
              message.warning("请选择班次");
              return;
            }
          } else if (!finishRow) {
            return;
          }
          if (
            finishAction !== "apply" &&
            !finishShiftFamilyId &&
            !(finishRow?.shift_name && finishRow.shift_name !== "—")
          ) {
            message.warning("请选择班次");
            return;
          }
          if (finishQty < 0) {
            message.warning("成品数量不能为负");
            return;
          }
          if (finishQualifiedQty < 0) {
            message.warning("质检合格数量不能为负");
            return;
          }
          if (finishQualifiedQty > finishQty) {
            message.warning("质检合格数量不能大于成品数量");
            return;
          }
          return submitFinishWithOverwriteGuard();
        }}
      >
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          {finishAction === "apply" ? (
            <>
              <div>
                <Typography.Text style={{ display: "block", marginBottom: 6 }}>日期</Typography.Text>
                <DatePicker
                  allowClear={false}
                  value={finishDate}
                  disabled={finishProductLocked}
                  onChange={(d) => d && setFinishDate(d)}
                  style={{ width: "100%" }}
                />
              </div>
              <div>
                <Typography.Text style={{ display: "block", marginBottom: 6 }}>产品</Typography.Text>
                {finishProductLocked ? (
                  <Typography.Text strong>{finishProduct || "—"}</Typography.Text>
                ) : (
                  <Select
                    showSearch
                    optionFilterProp="label"
                    placeholder={
                      finishProductOptions.length
                        ? "选择或搜索产品"
                        : "暂无产品选项，请先维护基础信息"
                    }
                    style={{ width: "100%" }}
                    value={finishProduct}
                    onChange={setFinishProduct}
                    options={finishProductOptions}
                    notFoundContent="无匹配产品"
                  />
                )}
                {finishProductLocked ? (
                  <Typography.Text
                    type="secondary"
                    style={{ display: "block", fontSize: 12, marginTop: 4 }}
                  >
                    已从列表行带入，不可改选产品，避免错行。
                  </Typography.Text>
                ) : null}
              </div>
              <div>
                <Typography.Text style={{ display: "block", marginBottom: 6 }}>班次</Typography.Text>
                <Select
                  placeholder="选择白班/中班/夜班"
                  style={{ width: "100%" }}
                  value={finishShiftFamilyId}
                  onChange={setFinishShiftFamilyId}
                  options={shiftOptions}
                />
              </div>
              <Typography.Text type="secondary">
                提交后写入申请人「{actorName}」与申请时间；日合计按质检合格数量计入。
                若该日该产品该班次已有记录，提交前会提示是否覆盖。
              </Typography.Text>
            </>
          ) : finishRow ? (
            <>
              <Typography.Text>
                日期 <Typography.Text strong>{finishRow.work_date}</Typography.Text>
                {" · "}
                产品 <Typography.Text strong>{finishRow.product}</Typography.Text>
                {" · "}
                班次{" "}
                <Typography.Text strong>
                  {shiftOptions.find((s) => s.value === finishShiftFamilyId)?.label ||
                    finishRow.shift_name ||
                    "—"}
                </Typography.Text>
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                产品已锁定为当前行，不可改选。
              </Typography.Text>
              {finishAction === "modify" ? (
                <Typography.Text type="secondary">
                  可改成品数与质检合格数；若覆盖已有数量，保存前会确认。
                </Typography.Text>
              ) : (
                <Typography.Text type="secondary">
                  本班报工参考 {Number(finishRow.suggested_qty) || 0}
                  {finishRow.submitted_by
                    ? ` · 申请人 ${finishRow.submitted_by}`
                    : ""}
                  ；质检合格默认等于成品数，可改小。
                </Typography.Text>
              )}
            </>
          ) : null}
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>
              本班成品数
            </Typography.Text>
            <InputNumber
              min={0}
              step={0.5}
              style={{ width: "100%" }}
              value={finishQty}
              onChange={(v) => {
                const next = v == null ? 0 : Number(v);
                setFinishQty(next);
                // 改成品数时合格数默认跟随
                setFinishQualifiedQty(next);
              }}
            />
          </div>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>
              质检合格数量
            </Typography.Text>
            <InputNumber
              min={0}
              max={finishQty}
              step={0.5}
              style={{ width: "100%" }}
              value={finishQualifiedQty}
              onChange={(v) => setFinishQualifiedQty(v == null ? 0 : Number(v))}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              默认等于成品数；有不合格时改小。日合计按此计入。
            </Typography.Text>
          </div>
        </Space>
      </Modal>

      <Modal
        title={`驳回本班成品 · ${finishRejectRow?.product || ""} · ${finishRejectRow?.shift_name || ""}`}
        open={finishRejectOpen}
        destroyOnHidden
        confirmLoading={finishRejecting}
        okText="确认驳回"
        okButtonProps={{ danger: true }}
        onCancel={() => {
          setFinishRejectOpen(false);
          setFinishRejectRow(null);
          setFinishRejectNote("");
        }}
        onOk={async () => {
          if (!finishRejectNote.trim()) {
            message.warning("请写明驳回原因");
            return;
          }
          await doFinishReject();
        }}
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          驳回后本班不计入日合计，请说明原因便于重新登记。
        </Typography.Paragraph>
        <Input.TextArea
          rows={4}
          maxLength={200}
          showCount
          placeholder="例如：与实物不符、班次填错、数量需重核…"
          value={finishRejectNote}
          onChange={(e) => setFinishRejectNote(e.target.value)}
        />
      </Modal>

      <Modal
        title="报工口径"
        open={settingsOpen}
        confirmLoading={savingSettings}
        okText="保存"
        onCancel={() => setSettingsOpen(false)}
        onOk={() => doSaveSettings()}
      >
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>
              下班宽限（分钟）
            </Typography.Text>
            <InputNumber
              min={0}
              max={240}
              style={{ width: "100%" }}
              value={graceMinutes}
              onChange={(v) => setGraceMinutes(v == null ? 30 : Number(v))}
            />
            <Typography.Text type="secondary">
              计划下班后宽限内不算「应报未报」，默认 30 分钟。
            </Typography.Text>
          </div>
          <div>
            <Typography.Text style={{ display: "block", marginBottom: 6 }}>
              历史补报窗口（天）
            </Typography.Text>
            <InputNumber
              min={0}
              max={31}
              style={{ width: "100%" }}
              value={backfillDays}
              onChange={(v) => setBackfillDays(v == null ? 7 : Number(v))}
            />
            <Typography.Text type="secondary">
              允许补报/删除未确认记录的最近天数，默认 7。
            </Typography.Text>
          </div>
          <Alert
            type="info"
            showIcon
            message="产量按班次归属日统计；未开班不催报。微信工号绑定为后期能力，本期申请人先记登录账号显示名。"
          />
        </Space>
      </Modal>

      <FormModal
        title={submitIsToday ? `下班提交 · ${submitDateStr}` : `历史补报 · ${submitDateStr}`}
        open={submitOpen}
        form={form}
        onCancel={() => setSubmitOpen(false)}
        confirmLoading={submitting}
        width={1080}
        onOk={async () => {
          const values = await form.validateFields();
          if (!values.person_id) {
            message.warning("请选择作业人员");
            return;
          }
          if (!(values.rows || []).length) {
            message.warning("请至少填写一行");
            return;
          }
          const dayDiff = dayjs(todayStr).diff(submitWorkDate, "day");
          if (dayDiff < 0) {
            message.warning("不能提交未来日期");
            return;
          }
          if (dayDiff > historyDays) {
            message.warning(`仅允许补报近 ${historyDays} 天`);
            return;
          }
          await doSubmit(values as { person_id: string; rows: BatchRow[] });
        }}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={`申请人：${actorName}（后期可与微信工号绑定）。作业人是实际干活的人，可与申请人不同。`}
        />
        <Form.Item label="归属日期" required style={{ marginBottom: 12 }}>
          <DatePicker
            allowClear={false}
            value={submitWorkDate}
            disabledDate={(d) => {
              if (!d) return false;
              const diff = dayjs(todayStr).diff(d.startOf("day"), "day");
              return diff < 0 || diff > historyDays;
            }}
            onChange={(d) => {
              if (!d) return;
              setSubmitWorkDate(d);
              const pid = form.getFieldValue("person_id") as string | undefined;
              if (pid) void applyShiftHint(pid, d.format("YYYY-MM-DD"));
            }}
            style={{ width: "100%" }}
          />
        </Form.Item>
        <Form.Item name="person_id" label="作业人员" rules={[{ required: true, message: "请选择人员" }]}>
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="一人一天可报多行"
            options={(data?.persons ?? [])
              .filter((p) => p.status !== "disabled")
              .map((p) => ({ value: p.id, label: `${p.name}（${p.code}）` }))}
            onChange={async (personId: string) => {
              const { start, end } = await applyShiftHint(personId);
              const rows = (form.getFieldValue("rows") as BatchRow[]) || [];
              form.setFieldsValue({
                rows: rows.map((r) => ({
                  ...r,
                  start_time: start,
                  end_time: end,
                })),
              });
            }}
          />
        </Form.Item>

        {shiftHintText ? (
          <Alert
            type={
              shiftHintText.includes("未找到") || shiftHintText.includes("无法")
                ? "warning"
                : "success"
            }
            showIcon
            style={{ marginBottom: 12 }}
            message={shiftHintText}
          />
        ) : null}

        <Form.List
          name="rows"
          rules={[
            {
              validator: async (_, rows) => {
                if (!rows || rows.length < 1) throw new Error("请至少添加一行报工");
              },
            },
          ]}
        >
          {(fields, { add, remove }, { errors }) => (
            <div>
              {fields.map((field, idx) => (
                <div
                  key={field.key}
                  style={{
                    border: "1px solid #edf2f7",
                    borderRadius: 8,
                    padding: "10px 12px",
                    marginBottom: 10,
                    background: "#fafbfc",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 8,
                    }}
                  >
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      第 {idx + 1} 行
                    </Typography.Text>
                    <Tooltip title="删除本行">
                      <Button
                        type="text"
                        size="small"
                        danger
                        aria-label="删除本行"
                        icon={<DeleteOutlined />}
                        disabled={fields.length <= 1}
                        onClick={() => remove(field.name)}
                      />
                    </Tooltip>
                  </div>
                  {/* 上行：挂接对象（名称较长，给足宽度） */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "100px minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr)",
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <Form.Item
                      {...field}
                      name={[field.name, "link_type"]}
                      label="挂接"
                      rules={[{ required: true }]}
                      style={{ marginBottom: 0 }}
                    >
                      <Select
                        options={linkTypeOptions}
                        popupMatchSelectWidth={false}
                        onChange={() => {
                          form.setFieldValue(["rows", field.name, "link_value"], undefined);
                        }}
                      />
                    </Form.Item>

                    <Form.Item
                      noStyle
                      shouldUpdate={(prev, cur) => {
                        const a = prev?.rows?.[field.name]?.link_type;
                        const b = cur?.rows?.[field.name]?.link_type;
                        return a !== b;
                      }}
                    >
                      {() => {
                        const linkType =
                          (form.getFieldValue(["rows", field.name, "link_type"]) as LinkType) ||
                          "work_order";
                        return (
                          <Form.Item
                            {...field}
                            name={[field.name, "link_value"]}
                            label={linkType === "product" ? "产品" : "工单"}
                            rules={[
                              {
                                required: true,
                                message: linkType === "product" ? "填产品" : "填工单",
                              },
                            ]}
                            style={{ marginBottom: 0 }}
                          >
                            <AutoComplete
                              allowClear
                              placeholder={
                                linkType === "product" ? "选择或手写产品" : "选择或手写工单"
                              }
                              options={linkType === "product" ? productOptions : workOrderOptions}
                              popupMatchSelectWidth={false}
                              filterOption={(input, option) =>
                                String(option?.value ?? "")
                                  .toLowerCase()
                                  .includes(input.toLowerCase())
                              }
                            />
                          </Form.Item>
                        );
                      }}
                    </Form.Item>

                    <Form.Item
                      {...field}
                      name={[field.name, "process_name"]}
                      label="工序"
                      rules={[{ required: true, message: "填工序" }]}
                      style={{ marginBottom: 0 }}
                    >
                      <AutoComplete
                        allowClear
                        placeholder="选模板或手写"
                        options={processOptions}
                        popupMatchSelectWidth={false}
                        filterOption={(input, option) =>
                          String(option?.value ?? "")
                            .toLowerCase()
                            .includes(input.toLowerCase())
                        }
                        onSelect={(value) => {
                          const tpl = processOptions.find((t) => t.value === value);
                          if (tpl) {
                            form.setFieldValue(["rows", field.name, "template_id"], tpl.id);
                          }
                        }}
                        onChange={(value) => {
                          const tpl = processOptions.find((t) => t.value === value);
                          form.setFieldValue(["rows", field.name, "template_id"], tpl?.id);
                        }}
                      />
                    </Form.Item>

                    <Form.Item
                      {...field}
                      name={[field.name, "equipment_value"]}
                      label="设备"
                      style={{ marginBottom: 0 }}
                    >
                      <AutoComplete
                        allowClear
                        placeholder="选或写设备"
                        options={equipmentOptions}
                        popupMatchSelectWidth={false}
                        filterOption={(input, option) =>
                          String(option?.value ?? "")
                            .toLowerCase()
                            .includes(input.toLowerCase())
                        }
                      />
                    </Form.Item>
                  </div>
                  {/* 下行：短字段 */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "100px 110px 110px minmax(0, 1fr)",
                      gap: 8,
                    }}
                  >
                    <Form.Item
                      {...field}
                      name={[field.name, "qty"]}
                      label="数量"
                      rules={[{ required: true, message: "数量" }]}
                      style={{ marginBottom: 0 }}
                    >
                      <InputNumber min={0.01} style={{ width: "100%" }} />
                    </Form.Item>

                    <Form.Item
                      {...field}
                      name={[field.name, "start_time"]}
                      label="开始"
                      style={{ marginBottom: 0 }}
                    >
                      <TimePicker format="HH:mm" style={{ width: "100%" }} placeholder="开始" />
                    </Form.Item>

                    <Form.Item
                      {...field}
                      name={[field.name, "end_time"]}
                      label="结束"
                      style={{ marginBottom: 0 }}
                    >
                      <TimePicker format="HH:mm" style={{ width: "100%" }} placeholder="结束" />
                    </Form.Item>

                    <Form.Item
                      {...field}
                      name={[field.name, "note"]}
                      label="备注"
                      style={{ marginBottom: 0 }}
                    >
                      <Input placeholder="可选" />
                    </Form.Item>
                  </div>
                </div>
              ))}
              <Button
                type="dashed"
                block
                icon={<PlusOutlined />}
                onClick={() => {
                  const rows = (form.getFieldValue("rows") as BatchRow[]) || [];
                  const last = rows[rows.length - 1];
                  add(
                    emptyRow({
                      start: last?.start_time ?? null,
                      end: last?.end_time ?? null,
                    }),
                  );
                }}
              >
                再加一行
              </Button>
              <Form.ErrorList errors={errors} />
            </div>
          )}
        </Form.List>
      </FormModal>
    </div>
  );
}
