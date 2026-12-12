// 线路文化 / 视觉信息（可选，留空则页面不显示对应字段）
//
// 字段说明：
//   colorName         标识色中文名（如「丹桂橙」「两江蓝」）
//   pattern           线路底纹（文字描述或色号，如「斜纹 / 渐变」）
//   culture           线路文化（一句话主题）
//   signatureStations 特色车站（数组）
//
// 修改后重新生成线路信息：python tools/build_line_info.py

const CULTURE = {
  // cq15: {
  //   colorName: '两江蓝',
  //   pattern: '',
  //   culture: '',
  //   signatureStations: ['江北机场T3航站楼'],
  // },
}

module.exports = { CULTURE }
