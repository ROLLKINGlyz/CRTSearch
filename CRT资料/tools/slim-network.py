# tools/slim_network.py
import json
import os
import re
import math

# 路径配置：自动识别 network.json 或 network.js
INPUT_FILE = os.path.join(os.path.dirname(__file__), '../miniprogram/data/network.json')
if not os.path.exists(INPUT_FILE):
    INPUT_FILE = os.path.join(os.path.dirname(__file__), '../miniprogram/data/network.js')

OUTPUT_FILE = os.path.join(os.path.dirname(__file__), '../miniprogram/data/network_data.js')

def clean_text(text):
    text = text.strip()
    if text.startswith("module.exports"):
        match = re.search(r'\{', text)
        if match: text = text[match.start():]
    if text.endswith(';'): text = text[:-1]
    return text

def main():
    if not os.path.exists(INPUT_FILE):
        print(f"❌ 找不到原文件: {INPUT_FILE}")
        return

    text = ""
    for enc in ('utf-8-sig', 'utf-8', 'gbk', 'gb18030'):
        try:
            with open(INPUT_FILE, 'r', encoding=enc) as f:
                text = f.read()
            break
        except UnicodeDecodeError:
            continue

    text = clean_text(text)
    raw = json.loads(text)
    
    graph = raw.get('graph', raw)
    nodes = graph.get('nodes', [])
    edges = graph.get('edges', [])

    # 1. 提取所有节点（站名和坐标），不过滤 visible
    stations = {} 
    node_key_to_name = {}
    
    for n in nodes:
        attr = n.get('attributes', {})
        ch = attr.get('chongqingrt-int') or attr.get('chongqingrt-basic')
        if not ch or not ch.get('names'): continue
        
        name = ch['names'][0].strip()
        if not name: continue

        node_key_to_name[n['key']] = name
        
        line_ids = set()
        for group in ch.get('transfer', []):
            if isinstance(group, list):
                for t in group:
                    if len(t) >= 2: line_ids.add(t[1])
            elif isinstance(group, dict) and len(group) >= 2:
                line_ids.add(group[1])
        if not line_ids and ch.get('color'):
            line_ids.add(ch['color'][1])

        if name not in stations:
            stations[name] = {'x': round(attr.get('x', 0), 2), 'y': round(attr.get('y', 0), 2), 'lines': set()}
        stations[name]['lines'].update(line_ids)

    # 2. 解析 Edges（真实连接边）
    line_edges = {} 
    for e in edges:
        attr = e.get('attributes', {})
        line_id = None
        if 'line' in attr: line_id = attr['line']
        elif 'chongqingrt-connection' in attr: 
            line_id = attr['chongqingrt-connection'].get('line')
            if not line_id and 'start' in attr['chongqingrt-connection']:
                line_id = attr['chongqingrt-connection'].get('type') # 有时候用type存线
        
        if line_id:
            if line_id not in line_edges: line_edges[line_id] = []
            line_edges[line_id].append((e['source'], e['target']))

    out_lines = []
    LINE_COLORS = {
        'cq1': '#E4002B', 'cq2': '#007033', 'cq3': '#003DA5', 'cq4': '#DC8633',
        'cq5': '#00A3E0', 'cq6': '#007033', 'cq9': '#861F41', 'cq10': '#5F259F',
        'cq18': '#2ad2c9', 'loop': '#f2a900', 'cq0': '#f2a900', 'jiangtiao': '#0057b8'
    }

    all_line_ids = set()
    for s in stations.values():
        all_line_ids.update(s['lines'])

    # 3. 生成线路路径
    for lid in all_line_ids:
        st_names = [name for name, s in stations.items() if lid in s['lines']]
        if len(st_names) < 2: continue

        paths = []
        used_names = set()
        
        # --- 策略 A：优先使用 JSON 中真实的边（edges） ---
        if lid in line_edges and line_edges[lid]:
            adj = {}
            for u, v in line_edges[lid]:
                if u not in adj: adj[u] = []
                if v not in adj: adj[v] = []
                adj[u].append(v)
                adj[v].append(u)
            
            visited_edges = set()
            # 找度为1的点作为起点，或者随便找个点（环线）
            endpoints = [k for k, v in adj.items() if len(v) == 1]
            start_nodes = endpoints if endpoints else list(adj.keys())

            for start in start_nodes:
                # 如果起点周围的边都走过了，跳过
                if all(tuple(sorted((start, n))) in visited_edges for n in adj.get(start, [])):
                    continue
                    
                path = [start]
                cur = start
                
                while True:
                    next_node = None
                    for n in adj.get(cur, []):
                        edge_key = tuple(sorted((cur, n)))
                        if edge_key not in visited_edges:
                            visited_edges.add(edge_key)
                            next_node = n
                            break
                    if not next_node: break
                    path.append(next_node)
                    cur = next_node
                
                # 转换名字并记录
                p_names = []
                for k in path:
                    if k in node_key_to_name:
                        n_name = node_key_to_name[k]
                        if n_name not in p_names:
                            p_names.append(n_name)
                            used_names.add(n_name)
                
                if len(p_names) >= 2:
                    paths.append(p_names)

        # --- 策略 B：如果有遗漏站点，或者完全没有 edges，使用智能几何算法兜底 ---
        missing_names = [n for n in st_names if n not in used_names]
        if missing_names:
            points = [{'name': n, 'x': stations[n]['x'], 'y': stations[n]['y']} for n in missing_names]
            
            if len(points) >= 2:
                # 计算平均站距
                sum_d, count = 0, 0
                for i in range(len(points)):
                    min_d = float('inf')
                    for j in range(len(points)):
                        if i != j:
                            d = math.hypot(points[i]['x'] - points[j]['x'], points[i]['y'] - points[j]['y'])
                            if d < min_d: min_d = d
                    if min_d != float('inf'):
                        sum_d += min_d
                        count += 1
                avg_dist = sum_d / count if count else 10
                max_allowed = avg_dist * (6.0 if lid in ['jiangtiao', 'cq15', 'cq21', 'cq27'] else 3.0)

                # 极致的贪心连线（绝不漏站）
                best_seq, best_cost = None, float('inf')
                for start_idx in range(len(points)):
                    visited = {start_idx}
                    seq = [start_idx]
                    cur_idx = start_idx
                    total_cost = 0
                    prev_dx, prev_dy = 0, 0
                    
                    for _ in range(len(points) - 1):
                        best_next, best_score = -1, float('inf')
                        for j in range(len(points)):
                            if j in visited: continue
                            dx = points[j]['x'] - points[cur_idx]['x']
                            dy = points[j]['y'] - points[cur_idx]['y']
                            dist = math.hypot(dx, dy)
                            
                            penalty = 0
                            if prev_dx != 0 or prev_dy != 0:
                                dot = (dx * prev_dx + dy * prev_dy) / (dist * math.hypot(prev_dx, prev_dy) + 1e-9)
                                # 方向惩罚：直行优先，回头路极大惩罚
                                penalty = (1 - dot) * dist * 10 if dot >= 0 else 500
                            
                            score = dist + penalty
                            if score < best_score:
                                best_score, best_next = score, j
                        
                        if best_next == -1: break
                        
                        dist = math.hypot(points[best_next]['x'] - points[cur_idx]['x'], points[best_next]['y'] - points[cur_idx]['y'])
                        # 如果遇到超长距离，给与极大惩罚（强行断开），但**保留点**
                        if dist > max_allowed:
                            total_cost += 10000
                        else:
                            total_cost += best_score
                            
                        visited.add(best_next)
                        seq.append(best_next)
                        prev_dx = points[best_next]['x'] - points[cur_idx]['x']
                        prev_dy = points[best_next]['y'] - points[cur_idx]['y']
                        cur_idx = best_next
                        
                    if total_cost < best_cost:
                        best_cost = total_cost
                        best_seq = seq
                
                if best_seq:
                    paths.append([points[i]['name'] for i in best_seq])

        # 组合结果
        for idx, p in enumerate(paths):
            out_lines.append({
                'id': f"{lid}_{idx}" if len(paths) > 1 else lid,
                'name': lid,
                'color': LINE_COLORS.get(lid, '#888888'),
                'path': p
            })

    # 4. 输出结果
    out_stations = {name: {'x': s['x'], 'y': s['y']} for name, s in stations.items()}
    
    output_js = "// 自动生成的网络数据。请手动修改每个线路的 path 数组来控制连线顺序。\n"
    output_js += "module.exports = {\n"
    output_js += f"  stations: {json.dumps(out_stations, ensure_ascii=False, indent=2)},\n"
    output_js += f"  lines: {json.dumps(out_lines, ensure_ascii=False, indent=2)}\n"
    output_js += "}\n"

    with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
        f.write(output_js)
        
    print(f"✅ 成功！生成 {OUTPUT_FILE}")
    print(f"共收集 {len(out_stations)} 个站点，拆分出 {len(out_lines)} 条线路路径。")

if __name__ == '__main__':
    main()