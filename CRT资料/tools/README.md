# 工具说明（全部 Python，不需要 node）

所有脚本都在 `D:\CRT资料\tools`，在资料目录下运行即可：

```bash
cd /d D:\CRT资料
```

## 数据 → 云端

| 脚本 | 作用 |
|---|---|
| `python tools/build_cloud_payload.py` | 把 `miniprogram/data/*.js` 导出成 `cloud-payload/*.json` |
| `python tools/cloud_to_local.py` | 对比 `cloud-payload/*.json` 与本地 data |
| `python tools/cloud_to_local.py --write` | 把云端 json 写回本地 data（作为包内兜底） |
| `python tools/export_station_codes.py` | 导出 `站点编号对照.csv` |

## 公交数据

| 脚本 | 作用 |
|---|---|
| `python tools/bus-pdf-extract.py <pdf> > out.txt` | 从公交 PDF 抽文本 |
| `python tools/bus_import.py out.txt cq3 3号线` | 导入/替换整条线（默认覆盖该线） |
| `python tools/bus_import.py out.txt cq3 3号线 --merge` | 只追加新站，已有站点保持原样（支线并入用，如空港线并进 3 号线） |
| `python tools/bus_import.py out.txt cq1 1号线 --update` | 以 PDF 为准更新 PDF 里出现的站，其余站不动（既有线路的修订版） |
| `python tools/bus_import.py out.txt cq1 1号线 --update --union` | 同上，但公交站与线路取并集（不删除已有内容） |

说明：
- 数据源是 **`miniprogram/data/bus-transfer.js`**（只改这个文件即可）；`tools/bus-transfer.json` 是自动生成的镜像
- 导入新线不会覆盖你对既有线路的修改（脚本以 data 文件夹为准）
- 换乘站自动以「线路编号大的为准」（4 号线 > 3 号线 > 2 号线 > 1 号线）
- 备注折行、备注夹在线路中间都已处理

## 兑换码 & 爱发电

| 脚本 | 作用 |
|---|---|
| `python tools/gen_redeem_codes.py 50` | 生成四个档位各 50 个兑换码 → `兑换码/` |
| `python tools/afdian_check.py` | 校验 `afdian-plans.json` 里四个方案对不对 |
| `python tools/afdian_plan.py <方案ID>` | 查看某个方案的名称/价格/随机回复 |
| `python tools/afdian_push_codes.py promax_month 兑换码/xxx.json` | 把码池推到方案的随机自动回复 |
| `python tools/afdian_query_order.py <订单号>` | 查订单（对账用） |

凭据在 `tools/afdian.config.json`：`{"user_id": "...", "token": "..."}`
方案映射在 `tools/afdian-plans.json`：档位名 → 方案 ID。

## 其他

| 脚本 | 作用 |
|---|---|
| `tools/jsliteral.py` | 解析小程序里的 JS 对象字面量（内部用） |
| `tools/crt_common.py` | 公共路径与配置读取（内部用） |
| `tools/excel_to_history.py` | Excel → `data/history.js` |
| `tools/csv2json.py` | CSV → network 数据 |
| `tools/slim-network.py` | 压缩线网数据 |

> `_archive/tools-js-20261201/` 里是以前的 node 版本，已废弃，仅作备份。
