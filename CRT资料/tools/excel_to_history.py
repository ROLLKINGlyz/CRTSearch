# tools/excel_to_history.py
import pandas as pd
import json
import os
import re

EXCEL_FILE = os.path.join(os.path.dirname(__file__), '../重庆轨道交通线路工期与站点开通时间统计.xlsx')
OUTPUT_FILE = os.path.join(os.path.dirname(__file__), '../miniprogram/data/history.js')

LINE_ID_MAP = {
    '1号线': 'cq1', '2号线': 'cq2', '3号线': 'cq3', '4号线': 'cq4',
    '5号线': 'cq5', '6号线': 'cq6', '9号线': 'cq9', '10号线': 'cq10',
    '18号线': 'cq18', '环线': 'cq0', '江跳线': 'jiangtiao',
    '国博线': 'guobo', '璧铜线': 'bitong', '15号线': 'cq15'
}

def get_line_id(line_name):
    if not isinstance(line_name, str): return None
    line_name = line_name.strip()
    for key, val in LINE_ID_MAP.items():
        if key in line_name: return val
    return None

def get_line_name(line_id):
    for k, v in LINE_ID_MAP.items():
        if v == line_id: return k
    return line_id

def extract_days(text):
    if not isinstance(text, str): return 0
    match = re.search(r'\d+', text)
    return int(match.group()) if match else 0

def main():
    if not os.path.exists(EXCEL_FILE):
        print(f"❌ 找不到 Excel 文件: {EXCEL_FILE}")
        return

    df_sections = pd.read_excel(EXCEL_FILE, sheet_name='区间工期统计')
    df_stations = pd.read_excel(EXCEL_FILE, sheet_name='站点开通时间')

    lines_data = {} 

    def ensure_line(line_id):
        if line_id not in lines_data:
            lines_data[line_id] = {'id': line_id, 'name': get_line_name(line_id), 'items': []}

    # 1. 处理区间
    for _, row in df_sections.iterrows():
        line_name = str(row['线路/区间'])
        line_id = get_line_id(line_name)
        if not line_id: continue
        ensure_line(line_id)
        
        item = {
            'section': str(row['线路/区间']).strip(),
            'days': extract_days(str(row['工期'])),
            'dates': str(row['建设周期（开工—开通）']).strip(),
            'remark': str(row['备注']).strip() if pd.notna(row['备注']) else ''
        }
        lines_data[line_id]['items'].append(item)

    # 2. 处理站点
    for _, row in df_stations.iterrows():
        line_name = str(row['线路'])
        line_id = get_line_id(line_name)
        if not line_id: continue
        ensure_line(line_id)
        
        station_name = str(row['站点']).strip()
        item = {
            'name': station_name,     # 兼容前端 i.name 匹配
            'station': station_name,  # ★ 同时增加 station 字段，防丢
            'days': extract_days(str(row['建设时长'])),
            'dates': str(row['开通日期']).strip(),
            'remark': str(row['备注']).strip() if pd.notna(row['备注']) else ''
        }
        lines_data[line_id]['items'].append(item)

    # 3. 格式化输出
    def sort_key(line_id):
        if line_id == 'cq0': return 0
        match = re.search(r'\d+', line_id)
        return int(match.group()) if match else 999

    output_lines = sorted(list(lines_data.values()), key=lambda x: sort_key(x['id']))

    overall_items = []
    for line in output_lines:
        for item in line['items']:
            if 'section' in item:
                overall_items.append(item)
                
    output_lines.insert(0, {'id': 'all', 'name': '总体区间', 'items': overall_items})

    output_js = "// 自动从 Excel 生成的数据。请勿手动修改。\n"
    output_js += "module.exports = {\n"
    output_js += f"  lines: {json.dumps(output_lines, ensure_ascii=False, indent=2)}\n"
    output_js += "}\n"

    with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
        f.write(output_js)

    print(f"✅ 成功！已生成数据 -> {OUTPUT_FILE}")

if __name__ == '__main__':
    main()