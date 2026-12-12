// 点名字典序（音序）排序：用 config/pinyin-map.js 把汉字转成拼音再比较
// 表里没有的字退回按字符编码比较，不会报错

const MAP = require('../config/pinyin-map')

function key(str) {
  const s = String(str == null ? '' : str)
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    out += MAP[ch] || ch
  }
  return out.toLowerCase()
}

function sortByPinyin(list, getName) {
  const get = typeof getName === 'function' ? getName : (x) => x
  return list
    .map((item) => ({ item, k: key(get(item)) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
    .map((x) => x.item)
}

module.exports = { key, sortByPinyin }
