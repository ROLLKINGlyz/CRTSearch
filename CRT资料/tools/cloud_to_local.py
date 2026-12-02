# -*- coding: utf-8 -*-
"""把 cloud-payload 里的 json 写回小程序 data/*.js（用于「以云为准」时同步兜底数据）

用法：
    python tools/cloud_to_local.py            # 只对比，不写文件
    python tools/cloud_to_local.py --write    # 写回 miniprogram/data/*.js
"""

import json
import os
import sys

import crt_common as crt


def size_kb(obj):
    return '%.1f KB' % (len(json.dumps(obj, ensure_ascii=False).encode('utf-8')) / 1024)


def summarize(key, obj):
    lines = obj.get('lines') or []
    if key == 'network':
        return '线路 %d 条，站点 %d 个' % (len(lines), len(obj.get('stations') or {}))
    if key == 'history':
        return '线路 %d 条，记录 %d 条' % (len(lines), sum(len(l.get('items') or []) for l in lines))
    if key == 'construction':
        return '线路 %d 条，工点 %d 个' % (len(lines), sum(len(l.get('items') or []) for l in lines))
    if key == 'constructionOverall':
        return '线路 %d 条' % len(lines)
    if key == 'futurePlans':
        return '线路 %d 条，远期条目 %d 个' % (len(lines), sum(len(l.get('items') or []) for l in lines))
    if key == 'busTransfer':
        stations = sum(len(l.get('stations') or []) for l in lines)
        stops = sum(len(s.get('stops') or []) for l in lines for s in (l.get('stations') or []))
        return '线路 %d 条，站点 %d 个，公交站 %d 个' % (len(lines), stations, stops)
    return ''


def main():
    write = '--write' in sys.argv
    changed = 0

    for key, file_name in crt.PAYLOAD_MAP.items():
        payload_path = os.path.join(crt.PAYLOAD_DIR, key + '.json')
        target = os.path.join(crt.DATA_DIR, file_name + '.js')
        if not os.path.exists(payload_path):
            print('跳过 %s：没有 %s' % (key, payload_path))
            continue

        with open(payload_path, 'r', encoding='utf-8') as f:
            next_data = json.load(f)

        prev = None
        if os.path.exists(target):
            try:
                prev = crt.load_data(key)
            except Exception:
                prev = None

        same = prev is not None and json.dumps(prev, ensure_ascii=False) == json.dumps(next_data, ensure_ascii=False)
        note = '' if same else '  ← ' + summarize(key, next_data)
        print('%-20s %s  %s%s' % (key, '一致' if same else '有差异', size_kb(next_data), note))

        if not same:
            changed += 1
            if write:
                with open(target, 'w', encoding='utf-8') as f:
                    f.write('module.exports = ' + json.dumps(next_data, ensure_ascii=False, indent=2) + '\n')
                print('  已写入 %s' % target)

    print()
    if write:
        print('完成，写入 %d 个文件' % changed)
    else:
        print('对比完成，%d 个有差异（加 --write 写回）' % changed)


if __name__ == '__main__':
    main()
