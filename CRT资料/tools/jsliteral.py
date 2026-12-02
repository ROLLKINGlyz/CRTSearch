# -*- coding: utf-8 -*-
"""极简 JS 字面量解析器

用来读小程序里的 data/*.js 和 config/*.js —— 它们是普通 JS 对象/数组字面量，
键可能不带引号、字符串可能用单引号、带注释和尾逗号，标准 json 模块读不了。

支持：
    { ... } / [ ... ] / "str" / 'str' / 数字 / true / false / null / undefined
    // 行注释、/* 块注释 */
    无引号键 / 尾逗号

用法：
    from jsliteral import load_module, find_assignment
    data = load_module('data/network_data.js')          # 取 module.exports
    lines = find_assignment('config/lines.js', 'LINES') # 取 const LINES = ...
"""

import os


class JsLiteralError(Exception):
    pass


class Parser(object):
    def __init__(self, text, pos=0):
        self.s = text
        self.i = pos
        self.n = len(text)

    # ---------- 基础 ----------
    def skip(self):
        s, n = self.s, self.n
        while self.i < n:
            c = s[self.i]
            if c in ' \t\r\n\u3000':
                self.i += 1
            elif c == '/' and self.i + 1 < n and s[self.i + 1] == '/':
                while self.i < n and s[self.i] not in '\r\n':
                    self.i += 1
            elif c == '/' and self.i + 1 < n and s[self.i + 1] == '*':
                j = s.find('*/', self.i + 2)
                self.i = n if j < 0 else j + 2
            else:
                return

    def peek(self):
        self.skip()
        return self.s[self.i] if self.i < self.n else ''

    # ---------- 值 ----------
    def value(self):
        c = self.peek()
        if c == '{':
            return self.obj()
        if c == '[':
            return self.arr()
        if c in '"\'':
            return self.string()
        if c == '-' or c.isdigit():
            return self.number()
        return self.ident()

    def obj(self):
        self.i += 1  # {
        out = {}
        while True:
            c = self.peek()
            if c == '}':
                self.i += 1
                return out
            if c == '':
                raise JsLiteralError('对象未闭合')
            if c in '"\'':
                key = self.string()
            else:
                key = self.ident_as_key()
            self.skip()
            if self.s[self.i] != ':':
                raise JsLiteralError('缺少冒号，位置 %d' % self.i)
            self.i += 1
            out[key] = self.value()
            self.skip()
            if self.i < self.n and self.s[self.i] == ',':
                self.i += 1
            elif self.i < self.n and self.s[self.i] == '}':
                continue
            else:
                raise JsLiteralError('对象元素后缺少逗号，位置 %d' % self.i)

    def arr(self):
        self.i += 1  # [
        out = []
        while True:
            c = self.peek()
            if c == ']':
                self.i += 1
                return out
            if c == '':
                raise JsLiteralError('数组未闭合')
            out.append(self.value())
            self.skip()
            if self.i < self.n and self.s[self.i] == ',':
                self.i += 1
            elif self.i < self.n and self.s[self.i] == ']':
                continue
            else:
                raise JsLiteralError('数组元素后缺少逗号，位置 %d' % self.i)

    def string(self):
        quote = self.s[self.i]
        self.i += 1
        buf = []
        while self.i < self.n:
            c = self.s[self.i]
            if c == '\\':
                nxt = self.s[self.i + 1] if self.i + 1 < self.n else ''
                mapping = {'n': '\n', 't': '\t', 'r': '\r', 'b': '\b', 'f': '\f', '0': '\0',
                           '"': '"', "'": "'", '\\': '\\', '/': '/'}
                if nxt == 'u':
                    code = self.s[self.i + 2:self.i + 6]
                    try:
                        buf.append(chr(int(code, 16)))
                    except ValueError:
                        buf.append('\\u' + code)
                    self.i += 6
                    continue
                buf.append(mapping.get(nxt, nxt))
                self.i += 2
                continue
            if c == quote:
                self.i += 1
                return ''.join(buf)
            buf.append(c)
            self.i += 1
        raise JsLiteralError('字符串未闭合')

    def number(self):
        start = self.i
        if self.s[self.i] == '-':
            self.i += 1
        while self.i < self.n and (self.s[self.i].isdigit() or self.s[self.i] in '.eE+-'):
            # 防止把后面的运算符吃掉：只在 e/E 后允许 +-
            if self.s[self.i] in '+-' and self.s[self.i - 1] not in 'eE':
                break
            self.i += 1
        raw = self.s[start:self.i]
        try:
            return int(raw) if raw.lstrip('-').isdigit() else float(raw)
        except ValueError:
            raise JsLiteralError('无法解析数字：%s' % raw)

    def ident_as_key(self):
        start = self.i
        while self.i < self.n and (self.s[self.i].isalnum() or self.s[self.i] in '_$'):
            self.i += 1
        key = self.s[start:self.i]
        if not key:
            raise JsLiteralError('无法识别键名，位置 %d' % start)
        return key

    def ident(self):
        start = self.i
        while self.i < self.n and (self.s[self.i].isalnum() or self.s[self.i] in '_$'):
            self.i += 1
        raw = self.s[start:self.i]
        if raw == 'true':
            return True
        if raw == 'false':
            return False
        if raw in ('null', 'undefined'):
            return None
        raise JsLiteralError('无法识别的值：%r' % raw)


def parse_literal(text, start=0):
    p = Parser(text, start)
    value = p.value()
    return value, p.i


def _skip_to_assignment(text, name):
    """找到 `const NAME =` / `NAME =` / `exports.NAME =` 之后的位置"""
    import re
    pattern = re.compile(r'(?:const|let|var|exports\.)?\s*' + re.escape(name) + r'\s*=\s*')
    m = pattern.search(text)
    if not m:
        raise JsLiteralError('找不到赋值：%s' % name)
    return m.end()


def find_assignment(text, name):
    start = _skip_to_assignment(text, name)
    value, _ = parse_literal(text, start)
    return value


def load_module(path, var=None):
    with open(path, 'r', encoding='utf-8-sig') as f:
        text = f.read()

    if var:
        return find_assignment(text, var)

    if 'module.exports' not in text:
        raise JsLiteralError('没有 module.exports：%s' % path)
    start = text.index('module.exports') + len('module.exports')
    # 跳过 =
    while start < len(text) and text[start] in ' \t\r\n':
        start += 1
    if start < len(text) and text[start] == '=':
        start += 1
    value, _ = parse_literal(text, start)
    return value


if __name__ == '__main__':
    import sys
    print(load_module(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
