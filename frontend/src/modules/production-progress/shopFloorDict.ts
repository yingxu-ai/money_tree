/** 报工相关字典码：只收可枚举业务码，不把按钮/提示句塞进字典。 */
export const SHOP_FLOOR_DICT = {
  reportStatus: "shop_floor_report_status",
  auditAction: "shop_floor_audit_action",
  linkType: "shop_floor_link_type",
} as const;

export const SHOP_FLOOR_STATUS_COLOR: Record<string, string> = {
  pending: "orange",
  confirmed: "green",
  rejected: "default",
};
