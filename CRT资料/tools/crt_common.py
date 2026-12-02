# -*- coding: utf-8 -*-
"""项目公共路径与配置读取（Python 版，不再依赖 node）

- 小程序项目目录自动探测（资料目录 / D:\\CRTsearcher）
- 读取 data/*.js（JS 字面量）与 config/lines.js、config/line-models.js
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jsliteral import load_module, find_assignment  # noqa: E402

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)

PROJECT_CANDIDATES = [ROOT, 'D:/CRTsearcher']
PROJECT = next(
    (p for p in PROJECT_CANDIDATES if os.path.isdir(os.path.join(p, 'miniprogram', 'data'))),
    ROOT,
)

MINIPROGRAM = os.path.join(PROJECT, 'miniprogram')
DATA_DIR = os.path.join(MINIPROGRAM, 'data')
CONFIG_DIR = os.path.join(MINIPROGRAM, 'config')
PAYLOAD_DIR = os.path.join(ROOT, 'cloud-payload')

# 云端 key → 本地数据文件（去掉 .js）
PAYLOAD_MAP = {
    'network': 'network_data',
    'history': 'history',
    'construction': 'construction-stations',
    'constructionOverall': 'construction-overall',
    'futurePlans': 'future-plans',
    'busTransfer': 'bus-transfer',
}

_cache = {}


def data_file(key_or_file):
    """key（如 network）或文件名（如 network_data）→ 绝对路径"""
    name = PAYLOAD_MAP.get(key_or_file, key_or_file)
    if name.endswith('.js'):
        return os.path.join(DATA_DIR, name)
    return os.path.join(DATA_DIR, name + '.js')


def load_data(key_or_file):
    path = data_file(key_or_file)
    if path not in _cache:
        _cache[path] = load_module(path)
    return _cache[path]


def _config(name, var):
    key = name + ':' + var
    if key not in _cache:
        path = os.path.join(CONFIG_DIR, name)
        with open(path, 'r', encoding='utf-8-sig') as f:
            text = f.read()
        _cache[key] = find_assignment(text, var)
    return _cache[key]


def lines():
    return _config('lines.js', 'LINES')


def id_aliases():
    return _config('lines.js', 'ID_ALIASES')


def name_aliases():
    return _config('lines.js', 'NAME_ALIASES')


def models():
    return _config('line-models.js', 'MODELS')


def normalize_id(value):
    if not value:
        return ''
    raw = str(value).strip()
    by_id = {l['id']: l for l in lines()}
    by_name = {}
    for l in lines():
        by_name[l['name']] = l
        if l.get('short'):
            by_name[l['short']] = l

    if raw in by_id:
        return raw
    if raw in id_aliases():
        return id_aliases()[raw]
    if raw in name_aliases():
        return name_aliases()[raw]
    if raw in by_name:
        return by_name[raw]['id']

    stripped = re.sub(r'^重庆市?轨道交通|^轨道交通|^地铁', '', raw).strip()
    if stripped in by_name:
        return by_name[stripped]['id']
    if stripped in id_aliases():
        return id_aliases()[stripped]

    m = re.match(r'^(cq\d+)(_[a-z]+)?$', raw)
    if m and m.group(1) in by_id:
        return m.group(1)
    return ''


def name_of(value, fallback=None):
    lid = normalize_id(value)
    for l in lines():
        if l['id'] == lid:
            return l['name']
    return fallback if fallback is not None else value


def color_of(value, fallback=None):
    lid = normalize_id(value)
    for l in lines():
        if l['id'] == lid:
            return l['color']
    return fallback if fallback is not None else '#999999'


def get_model(value):
    lid = normalize_id(value)
    return models().get(lid, {'model': '', 'formation': '', 'speed': '', 'status': '规划中', 'maker': '', 'note': ''})


def clean_station(name):
    """去掉末尾的「站」"""
    return re.sub(r'站$', '', str(name or '')).strip()
