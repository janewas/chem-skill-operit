# 🧪 化学结构查询器 — Operit 插件

通过 PubChem API 查询化合物的结构式、分子式、SMILES 等信息，自动下载结构式 PNG 图片。支持单查和批量查询，自带缓存。

## 安装

1. 打开 Operit App → **我的** → **插件市场**
2. 点击 **发布插件** → **从链接导入**
3. 粘贴以下链接回车即可：

```
https://raw.githubusercontent.com/janewas/chem-skill-operit/main/chem_skill.js
```

## 工具列表

| 工具 | 参数 | 说明 |
|------|------|------|
| `query` | `compounds` (必填) | 查一个或多个化合物，逗号分隔。支持英文名或 CAS 号 |
| `list_cache` | 无 | 查看已查过的化合物列表和图片状态 |
| `clear_cache` | 无 | 清空所有缓存数据和结构图 |

## 示例

```
query: 1-bromonaphthalene,aspirin,caffeine
query: 90-11-9,50-78-2      # 支持 CAS 号
```

## 许可

MIT