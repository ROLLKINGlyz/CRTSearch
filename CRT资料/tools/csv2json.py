#!/usr/bin/env python
# -*- coding: utf-8 -*-
import csv
import json
import os
import sys
from datetime import datetime

if len(sys.argv) < 2:
    print("用法：python tools/csv2json.py <csv文件路径>")
    sys.exit(1)

csv_path = sys.argv[1]
if not os.path.isfile(csv_path):
    print(f"错误：找不到 CSV 文件：{csv_path}")
    sys.exit(1)

out_path = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "..", "miniprogram", "data", "station-distances.js"
)
out_path = os.path.normpath(out_path)


def read_text_with_fallback(path):
    for enc in ("utf-8-sig", "utf-8", "gbk", "gb18030"):
        try:
            with open(path, "r", encoding=enc, newline="") as f:
                content = f.read()
            print(f"使用编码 {enc} 读取成功")
            return content
        except UnicodeDecodeError:
            continue
    print("错误：无法识别文件编码，请另存为 UTF-8 后重试")
    sys.exit(1)

def normalize_line_id(raw):
    """将 CSV 里的简写（如 '1', '环', '江'）转换为代码识别的标准 ID"""
    if not raw: return ""
    raw = str(raw).strip()
    if raw.isdigit():
        return f"cq{raw}"
    
    mapping = {
        '空': 'cq3',          # 空港线视为3号线
        '东': 'cq6',          # 6号线东站段视为6号线
        '环': 'cq0',          # 环线
        '江': 'jiangtiao',    # 江跳线
        '铜': 'bitong',       # 璧铜线
        '国': 'guobo',        # 国博线
    }
    return mapping.get(raw, raw)

content = read_text_with_fallback(csv_path)
from io import StringIO
reader = csv.DictReader(StringIO(content))

if not reader.fieldnames:
    print("错误：CSV 没有表头")
    sys.exit(1)

header_map = {h.strip().lower(): h for h in reader.fieldnames}

def pick(*candidates):
    for c in candidates:
        if c in header_map:
            return header_map[c]
    return None

col_from = pick("station1", "from", "起点", "站1")
col_to = pick("station2", "to", "终点", "站2")
col_dist = pick("distance", "km", "里程", "距离", "公里")
col_line = pick("line", "线路")

if not col_from or not col_to or not col_dist:
    print("错误：表头需包含 station1/station2/distance（或 起点/终点/里程）")
    sys.exit(1)

edges = []
for row in reader:
    from_s = (row.get(col_from) or "").strip()
    to_s = (row.get(col_to) or "").strip()
    dist_s = (row.get(col_dist) or "").strip()

    try:
        meters = float(dist_s)
    except (ValueError, TypeError):
        continue

    if not from_s or not to_s or meters <= 0:
        continue

    km = round(meters / 1000, 3)
    edge = {"from": from_s, "to": to_s, "km": km}
    
    if col_line:
        line = (row.get(col_line) or "").strip()
        if line:
            edge["line"] = normalize_line_id(line)
            
    edges.append(edge)

# 输出为 JS 文件
output_js = "module.exports = {\n"
output_js += "  meta: {\n"
output_js += '    "source": "CRT站间距列表.csv 导入",\n'
output_js += f'    "version": "{datetime.now().strftime("%Y-%m-%d")}",\n'
output_js += f'    "updatedAt": "{datetime.now().isoformat()}"\n'
output_js += "  },\n"
output_js += f"  edges: {json.dumps(edges, ensure_ascii=False, indent=2)}\n"
output_js += "}\n"

os.makedirs(os.path.dirname(out_path), exist_ok=True)
with open(out_path, "w", encoding="utf-8") as f:
    f.write(output_js)

print(f"已写入 {len(edges)} 条站间距 -> {out_path}")