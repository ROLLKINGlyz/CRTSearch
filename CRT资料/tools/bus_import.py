# -*- coding: utf-8 -*-
"""把公交 PDF 抽出的文本合并进 tools/bus-transfer.json，并重新生成小程序数据文件

用法：
    python tools/bus_pdf_extract.py <pdf> > out.txt        # 先抽文本
    python tools/bus_import.py out.txt cq2 2号线           # 再导入某条线

说明：
    · 同一条线重复导入会整条替换
    · 数据源是 tools/bus-transfer.json（唯一真源），生成 miniprogram/data/bus-transfer.js
"""

import copy
import json
import os
import re
import sys

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)

# 小程序项目可能不在资料目录下：优先找带 miniprogram/data 的目录
PROJECT_CANDIDATES = [ROOT, 'D:/CRTsearcher']
PROJECT = next(
    (p for p in PROJECT_CANDIDATES if os.path.isdir(os.path.join(p, 'miniprogram', 'data'))),
    ROOT,
)

STORE = os.path.join(TOOLS, 'bus-transfer.json')
TARGET = os.path.join(PROJECT, 'miniprogram', 'data', 'bus-transfer.js')


def read_text(path):
    raw = open(path, 'rb').read()
    for enc in ('utf-8-sig', 'utf-8', 'utf-16', 'utf-16-le', 'gbk'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode('utf-8', 'ignore')


def unbalanced(text):
    """括号是否还没闭合（用于识别备注折行）"""
    return (text.count('（') + text.count('(')) > (text.count('）') + text.count(')'))


# 站点数据覆盖规则（补充，优先级最高）
# 格式：{'线ID': {'站名': ('来源线ID', '来源站名')}}
# 一般用不到——换乘站默认按「线路编号大的为准」自动处理，见 apply_precedence()
OVERRIDES = {
    'cq1': {'大坪': ('cq2', '大坪')},
}


def line_sort_key(line):
    """按线路编号排序：cq1 < cq2 < cq3 < …（非 cq 开头的排最后）"""
    m = re.match(r'^cq(\d+)', str(line.get('id', '')))
    return (0, int(m.group(1))) if m else (1, str(line.get('id', '')))


def apply_precedence(store):
    """换乘站数据以编号更大的线路为准

    例：两路口在 1 号线和 3 号线都有数据 → 用 3 号线的；
        牛角沱、鱼洞在 2 号线和 3 号线都有 → 用 3 号线的。
    这样以后再加 4 号线，与 1/2/3 号线重叠的站自动以 4 号线为准，不用改代码。
    """
    lines = sorted(store.get('lines', []), key=line_sort_key)
    for i, line in enumerate(lines):
        for st in line['stations']:
            for higher in lines[i + 1:]:
                match = next((s for s in higher['stations'] if s['name'] == st['name']), None)
                if match:
                    st['stops'] = copy.deepcopy(match['stops'])
                    break


def apply_overrides(store):
    by = {l['id']: l for l in store.get('lines', [])}
    for target_line, rules in OVERRIDES.items():
        tl = by.get(target_line)
        if not tl:
            continue
        for target_name, (src_line, src_name) in rules.items():
            sl = by.get(src_line)
            if not sl:
                continue
            src = next((s for s in sl['stations'] if s['name'] == src_name), None)
            dst = next((s for s in tl['stations'] if s['name'] == target_name), None)
            if src and dst:
                dst['stops'] = copy.deepcopy(src['stops'])


def parse(text):
    """按「站点：」分组，站点下每行「公交站：线路，线路」"""
    stations = []
    current = None
    pending = None

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue

        # 上一条的括号还没闭合（备注折行，如「（备」+「注：…」），整行都算续行
        if pending is not None and unbalanced(pending['routes_raw']):
            pending['routes_raw'] += line
            continue

        # 续行判断：以数字/字母开头，或以括号开头（多行线路、备注折行）
        # 这类行即使含全角冒号（如「（备注：…」）也要接在上一条后面
        is_continuation = bool(re.match(r'^[0-9A-Za-z（(]', line))

        if '：' not in line:
            if pending is not None:
                pending['routes_raw'] += line
            continue

        if is_continuation and pending is not None:
            pending['routes_raw'] += line
            continue

        left, right = line.split('：', 1)
        left = left.strip()
        right = right.strip()

        if not right:
            current = {'name': left, 'stops': []}
            stations.append(current)
            pending = None
            continue

        if current is None:
            continue

        stop = {'stop': left, 'routes_raw': right}
        current['stops'].append(stop)
        pending = stop

    for st in stations:
        for s in st['stops']:
            body = s.pop('routes_raw')
            remark = ''
            m = re.search(r'[（(]备\s*注[:：](.*?)[）)]', body)
            if not m:
                m = re.search(r'[（(]注[:：](.*?)[）)]', body)
            if m:
                remark = m.group(1).strip()
                body = body[:m.start()] + body[m.end():]

            # 线路名后面跟的中文说明：如「3563（响应公交）」「1223（…南行站台）」
            parts = re.split(r'[，,、]', body)
            routes = []
            extra = []
            for p in parts:
                item = p.strip()
                if not item:
                    continue
                m4 = re.match(r'^([^（()）]+)[（(]([^（）()]*)[）)]$', item)
                if m4 and re.search(r'[\u4e00-\u9fa5]', m4.group(2)):
                    routes.append(m4.group(1).strip())
                    extra.append(m4.group(2).strip())
                else:
                    routes.append(item)

            # 去掉起/终点标记 * 和 **，并去重保序
            clean_routes = []
            seen_r = set()
            for r in routes:
                r0 = r.replace('*', '').strip()
                if not r0 or r0 in seen_r:
                    continue
                seen_r.add(r0)
                clean_routes.append(r0)
            s['routes'] = clean_routes

            if extra:
                remark = '；'.join(([remark] if remark else []) + extra)
            if remark:
                s['remark'] = remark

    return [st for st in stations if st['stops']]


def _read_js(path):
    """读 data/bus-transfer.js（普通 JS 字面量，兼容无引号键）"""
    text = open(path, 'r', encoding='utf-8').read()
    body = text.split('module.exports', 1)[1].lstrip()
    if body.startswith('='):
        body = body[1:]
    body = body.strip()
    try:
        return json.loads(body)
    except Exception:
        from jsliteral import parse_literal
        value, _ = parse_literal(body)
        return value


def load_store():
    """以 miniprogram/data/bus-transfer.js 为准（你只改这个文件）"""
    if os.path.exists(TARGET):
        return _read_js(TARGET)
    if os.path.exists(STORE):
        print('没有 data/bus-transfer.js，退回读 tools/bus-transfer.json')
        with open(STORE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {'updatedAt': '', 'note': '', 'lines': []}


def write_store(store):
    js = 'module.exports = ' + json.dumps(store, ensure_ascii=False, indent=2) + '\n'
    with open(TARGET, 'w', encoding='utf-8') as f:
        f.write(js)
    # tools/bus-transfer.json 只作为镜像，方便查看/对比
    with open(STORE, 'w', encoding='utf-8') as f:
        json.dump(store, f, ensure_ascii=False, indent=2)


def main():
    if len(sys.argv) < 4:
        print('用法：python tools/bus_import.py <文本文件> <线路ID> <线路名> [--merge|--update [--union]]')
        print('  --merge   只追加新站，已存在的站保持原样（支线并入，如空港线并进 3 号线）')
        print('  --update  以 PDF 为准更新 PDF 里出现的站，其余站不动（既有线路的修订版）')
        print('  --union   配合 --update：公交站与线路取并集，而不是整站替换')
        raise SystemExit(1)

    merge = '--merge' in sys.argv
    update = '--update' in sys.argv
    union = '--union' in sys.argv
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    txt_path, line_id, line_name = args[0], args[1], args[2]
    stations = parse(read_text(txt_path))
    if not stations:
        print('没有解析到站点，检查文本格式')
        raise SystemExit(1)

    store = load_store()
    store.setdefault('lines', [])

    existing = next((l for l in store['lines'] if l.get('id') == line_id), None)

    if update and existing:
        # 更新模式：只动 PDF 里出现的站点，其余站点保持原样
        by_name = {s['name']: s for s in existing['stations']}
        replaced, added = [], []
        for st in stations:
            cur = by_name.get(st['name'])
            if not cur:
                existing['stations'].append(st)
                by_name[st['name']] = st
                added.append(st['name'])
                continue
            if union:
                # 公交站按名字取并集，线路也并集
                cur_map = {x['stop']: x for x in cur['stops']}
                for x in st['stops']:
                    tgt = cur_map.get(x['stop'])
                    if tgt is None:
                        cur['stops'].append(x)
                        cur_map[x['stop']] = x
                        continue
                    for r in x.get('routes', []):
                        if r not in tgt['routes']:
                            tgt['routes'].append(r)
                    if not tgt.get('remark') and x.get('remark'):
                        tgt['remark'] = x['remark']
            else:
                cur['stops'] = st['stops']
            replaced.append(st['name'])
        print('更新 %s（%s）：替换 %d 站，新增 %d 站，其余站点未动' % (line_name, line_id, len(replaced), len(added)))
        if replaced:
            print('  已更新：' + '、'.join(replaced[:20]) + ('…' if len(replaced) > 20 else ''))
        if added:
            print('  新增：' + '、'.join(added))
    elif merge and existing:
        # 合并模式：已存在的站一个都不动，只把新站追加到末尾
        by_name = {s['name']: s for s in existing['stations']}
        added = []
        kept = []
        for st in stations:
            if st['name'] in by_name:
                kept.append(st['name'])
                continue
            existing['stations'].append(st)
            by_name[st['name']] = st
            added.append(st['name'])
        print('合并到 %s（%s）：新增 %d 站，跳过已存在 %d 站' % (line_name, line_id, len(added), len(kept)))
        if added:
            print('  新增：' + '、'.join(added))
        if kept:
            print('  保留原数据：' + '、'.join(kept))
    else:
        entry = {'id': line_id, 'name': line_name, 'stations': stations}
        replaced = False
        for i, bl in enumerate(store['lines']):
            if bl.get('id') == line_id:
                store['lines'][i] = entry
                replaced = True
                break
        if not replaced:
            store['lines'].append(entry)

    # 换乘站以编号更大的线路为准，再做显式覆盖
    apply_precedence(store)
    apply_overrides(store)
    store['lines'].sort(key=line_sort_key)

    store['updatedAt'] = '2026-11'
    store['note'] = '按地铁站点整理的周边可换乘公交站与线路。'
    write_store(store)

    merged = next((x for x in store['lines'] if x.get('id') == line_id), None)
    if merged:
        m_stops = sum(len(s['stops']) for s in merged['stations'])
        m_routes = sum(len(x['routes']) for s in merged['stations'] for x in s['stops'])
        print('%s（%s）：合并后共 %d 站，公交站 %d 个，线路条目 %d 条' % (line_name, line_id, len(merged['stations']), m_stops, m_routes))
    else:
        stops = sum(len(s['stops']) for s in stations)
        routes = sum(len(s['routes']) for st in stations for s in st['stops'])
        print('%s（%s）：站点 %d 个，公交站 %d 个，线路条目 %d 条' % (line_name, line_id, len(stations), stops, routes))
    print('已写入 %s' % TARGET)
    for bl in store['lines']:
        print('  现有线路：%s %s（%d 站）' % (bl['id'], bl['name'], len(bl['stations'])))


if __name__ == '__main__':
    main()
