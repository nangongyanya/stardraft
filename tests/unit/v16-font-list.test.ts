import { describe, expect, it } from 'vitest'
import {
  FONT_FILE_MAX_BYTES,
  FONT_SYSTEM_VALUE,
  buildFontOptions,
  defaultFontName,
  filterFonts,
  resolveFontFamily,
  sortImportedFonts,
  validateFontImport,
} from '../../src/core/font-list'

const localFonts = [
  { family: 'Source Han Sans', fullName: 'Source Han Sans Regular' },
  { family: '微软雅黑', fullName: 'Microsoft YaHei' },
  { family: 'SimSun', postscriptName: 'SimSun-Regular' },
  { family: 'source han sans' },
  { family: '  ' },
]

const importedFonts = [
  { id: 'a1', name: '我的楷体', fileName: 'a1.ttf', bytes: 1024, importedAt: 100 },
  { id: 'b2', name: '手写体', fileName: 'b2.otf', bytes: 2048, importedAt: 200 },
]

describe('font-list', () => {
  it('按 family 去重、中文名排前、空名丢弃', () => {
    const result = filterFonts(localFonts, '')
    expect(result.map((font) => font.family)).toEqual(['微软雅黑', 'SimSun', 'Source Han Sans'])
  })

  it('关键词同时匹配 family / fullName / postscriptName', () => {
    expect(filterFonts(localFonts, 'yahei').map((font) => font.family)).toEqual(['微软雅黑'])
    expect(filterFonts(localFonts, 'SimSun-Regular').map((font) => font.family)).toEqual(['SimSun'])
    expect(filterFonts(localFonts, 'han').map((font) => font.family)).toEqual(['Source Han Sans'])
  })

  it('已导入字体按导入时间倒序，选项里导入的排在系统前', () => {
    expect(sortImportedFonts(importedFonts).map((font) => font.id)).toEqual(['b2', 'a1'])
    const options = buildFontOptions(localFonts, importedFonts)
    expect(options[0]?.id).toBe('imported:b2')
    expect(options[0]?.fontFamily).toBe('SD-b2')
    expect(options.at(-1)?.source).toBe('system')
  })

  it('三种字体形态解析：system / SD- / 手输', () => {
    expect(resolveFontFamily(FONT_SYSTEM_VALUE, importedFonts)).toEqual({
      source: 'system',
      fontFamily: FONT_SYSTEM_VALUE,
    })
    expect(resolveFontFamily('', importedFonts).source).toBe('system')
    expect(resolveFontFamily('SD-a1', importedFonts)).toEqual({ source: 'imported', fontFamily: 'SD-a1' })
    // 字体文件被删 → 回退系统，而不是留一个加载不出来的名字
    expect(resolveFontFamily('SD-missing', importedFonts).source).toBe('system')
    expect(resolveFontFamily('楷体', importedFonts)).toEqual({ source: 'manual', fontFamily: '楷体' })
  })

  it('导入校验：扩展名 / 单文件 30MB / 总量 200MB', () => {
    expect(validateFontImport({ fileName: 'a.ttf', bytes: 10, existingTotalBytes: 0 }).ok).toBe(true)
    expect(validateFontImport({ fileName: 'a.TTC', bytes: 10, existingTotalBytes: 0 }).ok).toBe(true)
    const badExt = validateFontImport({ fileName: 'a.woff2', bytes: 10, existingTotalBytes: 0 })
    expect(badExt.ok).toBe(false)
    if (!badExt.ok) expect(badExt.code).toBe('extension')
    const tooBig = validateFontImport({ fileName: 'a.ttf', bytes: FONT_FILE_MAX_BYTES + 1, existingTotalBytes: 0 })
    expect(tooBig.ok).toBe(false)
    if (!tooBig.ok) expect(tooBig.code).toBe('too-large')
    const total = validateFontImport({ fileName: 'a.ttf', bytes: 1024, existingTotalBytes: 200 * 1024 * 1024 })
    expect(total.ok).toBe(false)
    if (!total.ok) expect(total.code).toBe('total-too-large')
  })

  it('默认显示名去掉扩展名', () => {
    expect(defaultFontName('方正楷体.ttf')).toBe('方正楷体')
    expect(defaultFontName('no-ext')).toBe('no-ext')
    expect(defaultFontName('.ttf')).toBe('导入的字体')
  })
})
