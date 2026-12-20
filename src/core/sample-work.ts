import type { PmDoc, SettingEntityType } from '@shared/types'

export interface SampleWorkChapter {
  title: string
  outline: string
  content: PmDoc
}

export interface SampleWorkSetting {
  type: SettingEntityType
  name: string
  aliases: string[]
  tags: string[]
  summary: string
  details: string
}

export interface SampleWork {
  title: string
  genre: string
  synopsis: string
  workOutline: string
  volumeTitle: string
  chapters: SampleWorkChapter[]
  settings: SampleWorkSetting[]
}

function doc(...paragraphs: string[]): PmDoc {
  return {
    type: 'doc',
    content: paragraphs.map((text) => ({
      type: 'paragraph',
      content: text.length > 0 ? [{ type: 'text', text }] : undefined,
    })),
  }
}

/** Bundled, read-only example. Never inserted into the database by reading it. */
const SAMPLE_WORK_DATA: SampleWork = {
  title: '雪落之夜',
  genre: '奇幻',
  synopsis: '落雪镇的初雪夜，一封寄往十年前的旧信敲开了守灯人的门。',
  workOutline: '一、雪落之夜：旧信与缺席的收信人\n二、灯下有人：旧钟楼的回声与未完成的约定\n主题：记忆、等待与在下一次雪落前作出的选择。',
  volumeTitle: '第一卷 · 初雪',
  chapters: [
    {
      title: '第一章 雪落无声',
      outline: '1. 初雪落满落雪镇，林晚在旧钟楼里点灯。\n2. 一封没有邮戳的旧信被风吹进窗，收信人写着十年前失踪的姐姐。\n3. 信纸背面只有一句话：初雪停之前，别让钟声响起。',
      content: doc(
        '落雪镇的初雪总在入夜后到来。先是屋檐上的一点白，随后整条长街都安静下来，只剩风穿过旧钟楼的窗。',
        '林晚把最后一盏灯点亮，忽然听见门缝里传来纸张摩擦的声音。那是一只泛黄的信封，没有邮戳，收信人却是十年前在初雪夜失踪的姐姐。',
        '她翻到背面。上面只有一行墨迹尚未干透的字：初雪停之前，别让钟声响起。',
      ),
    },
    {
      title: '第二章 灯下有人',
      outline: '1. 林晚把信纸摊在灯下，发现墨迹与姐姐留下的灯谜笔迹相同。\n2. 旧钟楼无人敲响的钟突然响了一声，雪停在半空。\n3. 门外有人轻声说：这一次，换我来接你。',
      content: doc(
        '信纸被灯光照得近乎透明。林晚认出了那些字迹的起笔习惯——小时候姐姐教她写名字时，总把最后一捺拖得很长。',
        '咚。',
        '声音从头顶落下，整座钟楼仿佛跟着震了一下。窗外的雪停在半空，像是有人按住了时间。门被轻轻叩了三下，一个熟悉的声音隔着旧木门传来：“这一次，换我来接你。”',
      ),
    },
  ],
  settings: [
    { type: 'character', name: '林晚', aliases: ['晚晚'], tags: ['守灯人'], summary: '落雪镇旧钟楼的年轻守灯人，习惯把疑问写在灯罩背面。', details: '做事细致，害怕钟声；十年来一直等姐姐回来。' },
    { type: 'location', name: '落雪镇', aliases: [], tags: ['小镇', '初雪'], summary: '每到初雪夜，旧钟楼便会响起无人敲动的钟声。', details: '镇上的灯火由守灯人照看，雪停之前不能熄灯。' },
  ],
}

export const SAMPLE_WORK: Readonly<SampleWork> = Object.freeze(SAMPLE_WORK_DATA)

export function cloneSampleWork(): SampleWork {
  return JSON.parse(JSON.stringify(SAMPLE_WORK)) as SampleWork
}
