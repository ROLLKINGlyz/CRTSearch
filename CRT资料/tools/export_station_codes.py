# -*- coding: utf-8 -*-
"""导出所有线路的站点编号对照表（运营 / 在建 / 远期 标注）

用法：python tools/export_station_codes.py
产物：站点编号对照.csv（UTF-8 带 BOM，Excel 直接打开不乱码）
"""

import csv
import io
import os

import crt_common as crt


def main():
    net = crt.load_data('network')
    cons = crt.load_data('construction')
    plans = crt.load_data('futurePlans')
    history = crt.load_data('history')

    clean = crt.clean_station

    # ---- 各线路已运营站点 ----
    opened = {}
    for l in history.get('lines') or []:
        lid = crt.normalize_id(l.get('id')) or l.get('id')
        opened.setdefault(lid, {})
        for it in l.get('items') or []:
            name = it.get('station') or it.get('name')
            if name:
                opened[lid][clean(name)] = True

    # ---- 在建工点（站点型） ----
    cons_by_line = {}
    for l in cons.get('lines') or []:
        lid = crt.normalize_id(l.get('id')) or l.get('id')
        cons_by_line.setdefault(lid, [])
        for it in l.get('items') or []:
            if it.get('type') != 'station':
                continue
            cons_by_line[lid].append(it)
            status = it.get('status')
            progress = it.get('progress')
            if status == '已运营' or (progress is not None and progress >= 100):
                opened.setdefault(lid, {})
                opened[lid][clean(it.get('name'))] = True

    # ---- 远期站点 ----
    planned = {}
    for l in plans.get('lines') or []:
        lid = crt.normalize_id(l.get('id')) or l.get('id')
        planned.setdefault(lid, {})
        for it in l.get('items') or []:
            if it.get('type') != 'station':
                continue
            planned[lid][clean(it.get('range'))] = True

    # ---- 换乘信息：站点 → 经过的线路名 ----
    lines_of_station = {}
    for l in net.get('lines') or []:
        lname = crt.name_of(l.get('id'), l.get('id'))
        for n in l.get('path') or []:
            key = clean(n)
            lines_of_station.setdefault(key, [])
            if lname not in lines_of_station[key]:
                lines_of_station[key].append(lname)

    def status_of(line_id, station):
        lid = crt.normalize_id(line_id) or line_id
        key = clean(station)
        if opened.get(lid, {}).get(key):
            return '运营中'
        hit = next((it for it in cons_by_line.get(lid, []) if clean(it.get('name')) == key), None)
        if hit:
            return '在建'
        if planned.get(lid, {}).get(key):
            return '远期'
        return '未标注'

    header = ['线路', '线路ID', '编号', '站点', '状态', '换乘线路', '在建工点编号', '在建状态', '线路整体状态']
    rows = [header]
    summary = []

    for l in net.get('lines') or []:
        lname = crt.name_of(l.get('id'), l.get('id'))
        path = l.get('path') or []
        counts = {'运营中': 0, '在建': 0, '远期': 0, '未标注': 0}
        lid = crt.normalize_id(l.get('id')) or l.get('id')

        for i, station in enumerate(path):
            st = status_of(l.get('id'), station)
            counts[st] = counts.get(st, 0) + 1
            others = [n for n in lines_of_station.get(clean(station), []) if n != lname]
            hit = next((it for it in cons_by_line.get(lid, []) if clean(it.get('name')) == clean(station)), None)
            cons_status = ''
            if hit:
                progress = hit.get('progress')
                cons_status = ('%s %s' % (hit.get('status') or '', ('%s%%' % progress) if progress is not None else '')).strip()
            rows.append([
                lname,
                l.get('id'),
                str(i + 1).zfill(2),
                station,
                st,
                ' / '.join(others),
                str(hit.get('no') or '') if hit else '',
                cons_status,
                crt.get_model(l.get('id')).get('status') or '',
            ])

        summary.append((lname, len(path), counts['运营中'], counts['在建'], counts['远期'], counts['未标注']))

    out_path = os.path.join(crt.PROJECT, '站点编号对照.csv')
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator='\r\n')
    writer.writerows(rows)
    with open(out_path, 'w', encoding='utf-8-sig', newline='') as f:
        f.write(buf.getvalue())

    print('已导出：%s' % out_path)
    print('共 %d 条（按线路 × 站点）\n' % (len(rows) - 1))
    print('线路\t站数\t运营中\t在建\t远期\t未标注')
    for s in summary:
        print('%s\t%d\t%d\t%d\t%d\t%d' % s)


if __name__ == '__main__':
    main()
