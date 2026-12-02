# -*- coding: utf-8 -*-
"""把本地 data/*.js 导出成云数据库需要的文件

用法：python tools/build_cloud_payload.py

产物（都在 cloud-payload/）：
    <key>.json                 单个数据源的完整 json（查看用）
    data_store-import.jsonl    可直接导入云数据库 data_store 的文件（每行一条文档）
    app_config.example.json    app_config 记录示例（现在可不用，见下）
    version.txt                本次导出的版本号（= 导出时间）

导入方式（推荐）：
    云开发控制台 → 数据库 → data_store → 导入 → 选 JSON → 上传 data_store-import.jsonl
    重复导入会按 key 覆盖，不需要手动改 _id、也不需要改 app_config.version

关键点：每条文档带 key 和 updatedAt 字段，云函数按 key 查找，
版本号取所有文档里最新的 updatedAt，所以「重新导入」就等于「发版」。
"""

import datetime
import json
import os

import crt_common as crt


def main():
    os.makedirs(crt.PAYLOAD_DIR, exist_ok=True)
    stamp = datetime.datetime.now().strftime('%Y-%m-%dT%H:%M:%S')
    report = []
    lines = []

    for key, file_name in crt.PAYLOAD_MAP.items():
        path = os.path.join(crt.DATA_DIR, file_name + '.js')
        if not os.path.exists(path):
            report.append('跳过 %s：找不到 %s' % (key, path))
            continue

        data = crt.load_data(key)

        # 1. 单独文件，方便查看/对比
        text = json.dumps(data, ensure_ascii=False, indent=2)
        with open(os.path.join(crt.PAYLOAD_DIR, key + '.json'), 'w', encoding='utf-8') as f:
            f.write(text)

        # 2. 导入用的文档：一行一条，带 key / updatedAt
        doc = {'_id': key, 'key': key, 'updatedAt': stamp, 'data': data}
        line = json.dumps(doc, ensure_ascii=False)
        lines.append(line)
        report.append('%s.json  %.1f KB  → 导入行 %.1f KB' % (
            key, len(text.encode('utf-8')) / 1024, len(line.encode('utf-8')) / 1024))

    body = '\n'.join(lines) + '\n'
    # 云开发只认 .json / .csv，所以直接生成 .json（内容仍是每行一条文档）
    import_path = os.path.join(crt.PAYLOAD_DIR, 'data_store-import.json')
    with open(import_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(body)
    with open(os.path.join(crt.PAYLOAD_DIR, 'data_store-import.jsonl'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(body)

    with open(os.path.join(crt.PAYLOAD_DIR, 'version.txt'), 'w', encoding='utf-8') as f:
        f.write(stamp + '\n')

    config_example = {'version': stamp, 'assets': {}}
    with open(os.path.join(crt.PAYLOAD_DIR, 'app_config.example.json'), 'w', encoding='utf-8') as f:
        f.write(json.dumps(config_example, ensure_ascii=False, indent=2))

    total_kb = os.path.getsize(import_path) / 1024

    print('已生成到 cloud-payload/：')
    for r in report:
        print('  ' + r)
    print('  data_store-import.json   %.1f KB（%d 条文档，上传这个）' % (total_kb, len(lines)))
    print('  version.txt              %s' % stamp)
    print()
    print('导入步骤：')
    print('  1. 云开发控制台 → 数据库 → data_store → 导入 → 选 JSON → 上传 data_store-import.json')
    print('     冲突处理选「覆盖」（_id 就是 key，会覆盖旧数据）')
    print('  2. 完事，不用改 app_config.version——版本号取文档里最新的 updatedAt')
    print()
    print('注意：上传 data_store-import.json（不是 .jsonl）')


if __name__ == '__main__':
    main()
