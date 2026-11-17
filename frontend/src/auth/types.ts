/**
 * 页面权限声明标准（先写声明，再写页面）。
 *
 * - 每页一份 `XxxPage.auth.ts`，导出 `pageAuth`
 * - `key` 用于代码引用：`pageAuth.p.create` / `pageAuth.p.type.create`
 * - `code` 为真实权限码；分组节点不写 code（sync 时自动生成 group: 前缀）
 * - 嵌套用 `children`（如字典类型 / 字典项）
 */

export interface AuthButtonNode {
  /** 稳定键，同级唯一 */
  key: string;
  /** 角色树上显示的名称 */
  name: string;
  /** 叶子权限码；分组省略 */
  code?: string;
  children?: AuthButtonNode[];
}

export interface PageAuth {
  /** 与路由、sys_menu.path 一致 */
  path: string;
  /** 与菜单名称对齐，便于对照 */
  name: string;
  buttons: AuthButtonNode[];
}

export type AuthCodeTree = { [key: string]: string | AuthCodeTree };

export interface PageAuthModule extends PageAuth {
  /** 按 key 路径取权限码，供 AuthButton 使用 */
  p: AuthCodeTree;
}

function buildCodeTree(nodes: AuthButtonNode[]): AuthCodeTree {
  const tree: AuthCodeTree = {};
  for (const node of nodes) {
    if (node.children?.length) {
      tree[node.key] = buildCodeTree(node.children);
    } else if (node.code) {
      tree[node.key] = node.code;
    }
  }
  return tree;
}

/** 定义页面权限：附带 p 树，避免页面里再写散落字符串 */
export function definePageAuth(auth: PageAuth): PageAuthModule {
  return {
    ...auth,
    p: buildCodeTree(auth.buttons),
  };
}

/** 收集全部叶子权限码 */
export function collectPermissionCodes(auth: PageAuth): string[] {
  const codes: string[] = [];
  const walk = (nodes: AuthButtonNode[]) => {
    for (const node of nodes) {
      if (node.code) codes.push(node.code);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(auth.buttons);
  return codes;
}

/** 按 key 路径取码：perm(pageAuth, "create") / perm(pageAuth, "type.create") */
export function perm(auth: PageAuthModule, path: string): string {
  const parts = path.split(".");
  let cur: string | AuthCodeTree | undefined = auth.p;
  for (const part of parts) {
    if (!cur || typeof cur === "string") {
      throw new Error(`权限路径无效: ${auth.path} -> ${path}`);
    }
    cur = cur[part];
  }
  if (typeof cur !== "string") {
    throw new Error(`权限路径不是叶子: ${auth.path} -> ${path}`);
  }
  return cur;
}
