import { describe, expect, it } from 'vitest'
import {
  EXPORT_PATH_BUDGET,
  buildChapterExportFileName,
  chapterExportBaseName,
  isValidFileNameOptions,
  maxBaseLengthForDirectory,
  withUniqueSuffix,
} from '@core/export-file-names'

describe('chapter export file names', () => {
  it('pads the sequence to 4 digits by default', () => {
    expect(
      buildChapterExportFileName(7, '第一章 初见', 'txt', { seqWidth: 4, includeTitle: true }),
    ).toBe('0007 第一章 初见.txt')
  })

  it('supports 2-digit and no sequence', () => {
    expect(
      buildChapterExportFileName(7, '初见', 'txt', { seqWidth: 2, includeTitle: true }),
    ).toBe('07 初见.txt')
    expect(
      buildChapterExportFileName(7, '初见', 'txt', { seqWidth: 0, includeTitle: true }),
    ).toBe('初见.txt')
  })

  it('uses the sequence only when titles are disabled', () => {
    expect(
      buildChapterExportFileName(3, '初见', 'md', { seqWidth: 4, includeTitle: false }),
    ).toBe('0003.md')
  })

  it('rejects options that would produce an empty name', () => {
    expect(isValidFileNameOptions({ seqWidth: 0, includeTitle: false })).toBe(false)
    expect(isValidFileNameOptions({ seqWidth: 0, includeTitle: true })).toBe(true)
    expect(isValidFileNameOptions({ seqWidth: 4, includeTitle: false })).toBe(true)
  })

  it('falls back to 第 N 章 when the title is empty', () => {
    expect(chapterExportBaseName(5, '   ', { seqWidth: 4, includeTitle: true })).toBe('0005 第 5 章')
  })

  it('sanitizes characters Windows forbids', () => {
    expect(
      chapterExportBaseName(1, '第一章:初见/夜行?', { seqWidth: 4, includeTitle: true }),
    ).toBe('0001 第一章_初见_夜行_')
  })

  it('adds a numeric suffix until the name is free', () => {
    const taken = new Set(['0001 初见.txt', '0001 初见 (2).txt'])
    expect(withUniqueSuffix('0001 初见.txt', taken)).toBe('0001 初见 (3).txt')
    expect(withUniqueSuffix('0002 初见.txt', taken)).toBe('0002 初见.txt')
    expect(withUniqueSuffix('0001 初见.txt', taken, 2)).toBeNull()
  })

  it('truncates long titles so the full path stays inside the Windows budget', () => {
    const directory = 'E:\\导出\\' + '很长的目录名'.repeat(30)
    const maxBaseLength = maxBaseLengthForDirectory(directory, 'txt')
    expect(maxBaseLength).toBeLessThan(85)
    const fileName = buildChapterExportFileName(
      1,
      '标'.repeat(200),
      'txt',
      { seqWidth: 4, includeTitle: true },
      maxBaseLength,
    )
    expect(Array.from(directory).length + 1 + Array.from(fileName).length).toBeLessThanOrEqual(
      EXPORT_PATH_BUDGET,
    )
    expect(fileName.endsWith('….txt')).toBe(true)
    const shortName = buildChapterExportFileName(
      1,
      '标'.repeat(200),
      'txt',
      { seqWidth: 4, includeTitle: true },
      20,
    )
    expect(Array.from(shortName)).toHaveLength(20)
    expect(shortName.endsWith('….txt')).toBe(true)
  })
})
