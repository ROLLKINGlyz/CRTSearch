# 从 PDF 里按每个字体的 ToUnicode 映射抽文字，按 Tm 的 Y 坐标还原行
# 该 PDF 的特点：每个字形单独一个子集字体，单字节编码，逐字 Tj
import re
import sys
import zlib

PATH = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\20548\Downloads\1号线沿途可换乘公交.pdf'


def main():
    data = open(PATH, 'rb').read()

    objs = {}
    for m in re.finditer(rb'(\d+)\s+0\s+obj(.*?)endobj', data, re.S):
        objs[int(m.group(1))] = m.group(2)

    def obj_stream(body):
        if body is None:
            return None
        m = re.search(rb'stream\r?\n', body)
        if not m:
            return None
        start = m.end()
        end = body.find(b'endstream', start)
        raw = body[start:end]
        try:
            return zlib.decompress(raw)
        except Exception:
            return raw

    packed = {}
    for num, body in list(objs.items()):
        if b'/ObjStm' not in body:
            continue
        stream = obj_stream(body)
        if not stream:
            continue
        n = int(re.search(rb'/N\s+(\d+)', body).group(1))
        first = int(re.search(rb'/First\s+(\d+)', body).group(1))
        nums = [int(x) for x in re.findall(rb'\d+', stream[:first])]
        pairs = list(zip(nums[0::2], nums[1::2]))[:n]
        for i, (onum, off) in enumerate(pairs):
            end = pairs[i + 1][1] if i + 1 < len(pairs) else len(stream) - first
            packed[onum] = stream[first + off: first + end]
    objs.update(packed)

    def parse_cmap(text):
        mapping = {}
        for m in re.finditer(rb'beginbfchar(.*?)endbfchar', text, re.S):
            for pair in re.finditer(rb'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>', m.group(1)):
                src = int(pair.group(1), 16)
                dst = bytes.fromhex(pair.group(2).decode())
                try:
                    mapping[src] = dst.decode('utf-16-be', 'ignore')
                except Exception:
                    pass
        for m in re.finditer(rb'beginbfrange(.*?)endbfrange', text, re.S):
            for tri in re.finditer(
                rb'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>', m.group(1)
            ):
                lo, hi = int(tri.group(1), 16), int(tri.group(2), 16)
                base_int = int.from_bytes(bytes.fromhex(tri.group(3).decode()), 'big')
                for i in range(hi - lo + 1):
                    try:
                        mapping[lo + i] = chr(base_int + i)
                    except Exception:
                        pass
        return mapping

    pages = [(num, body) for num, body in objs.items()
             if re.search(rb'/Type\s*/Page[^s]', body)]
    pages.sort()

    for page_num, body in pages:
        fonts = {}
        for fm in re.finditer(rb'/(F\d+)\s+(\d+)\s+0\s+R', body):
            fonts[fm.group(1).decode()] = int(fm.group(2))

        cmaps = {}
        for fname, fnum in fonts.items():
            fbody = objs.get(fnum, b'')
            tm = re.search(rb'/ToUnicode\s+(\d+)\s+0\s+R', fbody)
            if not tm:
                continue
            tstream = obj_stream(objs.get(int(tm.group(1)), b''))
            if not tstream:
                continue
            cmap = parse_cmap(tstream)
            if not cmap:
                continue
            width = 1 if max(cmap.keys()) <= 0xFF else 2
            cmaps[fname] = (cmap, width)

        contents = b''
        cm = re.search(rb'/Contents\s+(\d+)\s+0\s+R', body)
        if cm:
            target = objs.get(int(cm.group(1)), b'')
            if target.strip().startswith(b'['):
                for ref in re.finditer(rb'(\d+)\s+0\s+R', target):
                    contents += (obj_stream(objs.get(int(ref.group(1)), b'')) or b'')
            else:
                contents = obj_stream(target) or b''
        else:
            am = re.search(rb'/Contents\s*\[(.*?)\]', body, re.S)
            if am:
                for ref in re.finditer(rb'(\d+)\s+0\s+R', am.group(1)):
                    contents += (obj_stream(objs.get(int(ref.group(1)), b'')) or b'')

        cur_font = None
        last_y = None
        buf = []

        def flush():
            nonlocal buf
            text = ''.join(buf).strip()
            if text:
                print(text)
            buf = []

        def decode(raw):
            if not cur_font or cur_font not in cmaps:
                return ''
            cmap, width = cmaps[cur_font]
            out = []
            if width == 1:
                for b in raw:
                    out.append(cmap.get(b, ''))
            else:
                for i in range(0, len(raw) - 1, 2):
                    out.append(cmap.get((raw[i] << 8) | raw[i + 1], ''))
            return ''.join(out)

        token_re = re.compile(
            b'/(F\\d+)\\s+[\\d.]+\\s+Tf'
            b'|\\[(.*?)\\]\\s*TJ'
            b'|<([0-9A-Fa-f\\s]*)>\\s*Tj'
            b'|\\(((?:\\\\.|[^\\\\)])*)\\)\\s*Tj'
            b'|([-\\d.]+)\\s+([-\\d.]+)\\s+(?:Td|TD)'
            b'|([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+Tm',
            re.S,
        )

        for t in token_re.finditer(contents):
            if t.group(1):
                cur_font = t.group(1).decode()
            elif t.group(2) is not None:
                for sm in re.finditer(rb'<([0-9A-Fa-f\s]*)>|\\(((?:\\.|[^\\)])*)\\)', t.group(2), re.S):
                    if sm.group(1) is not None:
                        buf.append(decode(bytes.fromhex(re.sub(rb'\s', b'', sm.group(1)).decode())))
                    else:
                        buf.append(decode(sm.group(2)))
            elif t.group(3) is not None:
                buf.append(decode(bytes.fromhex(re.sub(rb'\s', b'', t.group(3)).decode())))
            elif t.group(4) is not None:
                buf.append(decode(t.group(4)))
            elif t.group(5) is not None:
                dy = float(t.group(6))
                if abs(dy) > 0.5:
                    flush()
            elif t.group(11) is not None:
                ny = float(t.group(12))
                if last_y is not None and abs(ny - last_y) > 0.5:
                    flush()
                last_y = ny
        flush()
        print('', file=sys.stderr)


main()
