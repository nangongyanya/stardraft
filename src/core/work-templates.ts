import type { SettingEntityType } from '@shared/types'

export type WorkTemplateId = 'eastern-fantasy' | 'urban-mystery' | 'western-fantasy'

export interface WorkTemplateSettingSeed {
  type: SettingEntityType
  name: string
  aliases?: string[]
  tags?: string[]
  summary: string
  details: string
}

export interface WorkTemplate {
  id: WorkTemplateId
  name: string
  tagline: string
  genre: string
  workOutline: string
  volumes: Array<{ title: string; chapters: Array<{ title: string; outline?: string }> }>
  settingSeeds: WorkTemplateSettingSeed[]
}

export const WORK_TEMPLATES: readonly WorkTemplate[] = [
  {
    id: 'eastern-fantasy',
    name: '东方玄幻 · 少年崛起',
    tagline: '少年觉醒、师承与试炼的东方玄幻骨架。',
    genre: '东方玄幻',
    workOutline: [
      '【核心卖点】把少年从微末中托起的，不是天赋，而是他对一门古老技艺的坚持。',
      '【主角】出身普通，起点受轻视；他有一个看似不起眼、却与身世相关的本领。',
      '【成长路径】觉醒 → 拜师学习 → 宗门试炼 → 走出故乡 → 面对真正的世界。',
      '【第一卷】故乡风波：交代日常、失去与觉醒，立下第一个目标。',
      '【第二卷】山门试炼：结识同伴与对手，在规则与竞争中证明自己。',
      '【长线伏笔】师长的来历、主角继承的旧物、被遮蔽的家族往事。',
      '（以上为模板骨架，请替换为你的故事内容。）',
    ].join('\n\n'),
    volumes: [
      {
        title: '第一卷 微末少年',
        chapters: [
          { title: '微末少年', outline: '交代主角的日常、困境与一个想改变现状的具体目标。' },
          { title: '旧物有灵', outline: '让一件旧物或一次意外显露不凡之处，并付出一点代价。' },
          { title: '山雨欲来', outline: '外部冲突逼近，主角被迫踏出故乡，开启下一段路。' },
        ],
      },
      {
        title: '第二卷 山门试炼',
        chapters: [
          { title: '初入山门', outline: '进入新环境，建立规则、师承或第一组关系。' },
          { title: '同门之争', outline: '用一场具体竞争检验成长，也结交可靠的伙伴。' },
          { title: '试炼开启', outline: '更大的挑战到来，留下下一卷的悬念。' },
        ],
      },
    ],
    settingSeeds: [
      { type: 'character', name: '少年主角（待定名）', tags: ['主角'], summary: '出身微末、尚在成长的少年；他的选择将推动全书。', details: '补齐：外貌、性格、口头禅、最在意的东西、最害怕失去的东西、他的第一门本事。' },
      { type: 'location', name: '故乡小镇（待定名）', tags: ['故乡'], summary: '主角成长与出发的地方，带着烟火气，也藏着旧日秘密。', details: '补齐：位置、生计、镇上的规矩、主角与这里的人情牵绊。' },
      { type: 'faction', name: '修行宗门（待定名）', tags: ['师门'], summary: '主角进入的第一个大世界，有明确的等级、规矩与试炼。', details: '补齐：宗旨、层级、代表人物、入门条件、内部矛盾。' },
      { type: 'item', name: '传承旧物（待定名）', tags: ['金手指'], summary: '看似平凡的旧物，与主角身世或一门古老技艺相连。', details: '补齐：外观、能力、使用条件与代价、成长方式、真正的来历。' },
      { type: 'world_rule', name: '修行境界（待定名）', tags: ['力量体系'], summary: '这个世界衡量人与力量的核心规则。', details: '补齐：境界顺序、晋升条件、每一境的标志、不可逾越的禁忌。' },
    ],
  },
  {
    id: 'urban-mystery',
    name: '都市悬疑 · 旧案追查',
    tagline: '普通都市里的旧案、线索与追查骨架。',
    genre: '都市悬疑',
    workOutline: [
      '【核心卖点】一桩被时间掩埋的旧案，在普通人的坚持下重新浮出水面。',
      '【主角】身处都市的普通人，因为一段私人牵连而无法置身事外。',
      '【悬疑核心】旧案真相是什么？当年谁在掩盖？主角愿意付出什么代价？',
      '【第一卷】偶然卷入：发现异常线索，建立疑问与追查动机。',
      '【第二卷】层层反转：线索指向意想不到的人，信任的盟友可能隐瞒了秘密。',
      '【伏笔】反复出现的小物件、被涂改的记录、看似无关的目击者。',
      '（以上为模板骨架，请替换为你的故事内容。）',
    ].join('\n\n'),
    volumes: [
      {
        title: '第一卷 意外的线索',
        chapters: [
          { title: '寻常的一天', outline: '建立主角的日常与城市的真实质感，埋下一个不对劲的小细节。' },
          { title: '被遗忘的旧案', outline: '让主角发现旧案，给出必须追查的个人理由。' },
          { title: '第一个证人', outline: '接触关键证人，得到一条有用线索，也得到新的疑问。' },
        ],
      },
      {
        title: '第二卷 线索的阴影',
        chapters: [
          { title: '消失的记录', outline: '发现关键记录被删除或篡改，追查受到阻力。' },
          { title: '谁在说谎', outline: '对比不同人的说法，找出矛盾；信任关系受到考验。' },
          { title: '局中之局', outline: '揭开旧案与当下事件的联系，留下新的反转。' },
        ],
      },
    ],
    settingSeeds: [
      { type: 'character', name: '追查者（待定名）', tags: ['主角'], summary: '被旧案卷入的普通人，擅长观察或记录，有清晰的个人动机。', details: '补齐：职业、性格、软肋、与旧案的私人联系、追查方式。' },
      { type: 'location', name: '旧城街区（待定名）', tags: ['主舞台'], summary: '案件发生的城市区域，街巷、监控与人群中都可能藏着线索。', details: '补齐：地标、居民构成、时间变迁、哪个地点最关键。' },
      { type: 'faction', name: '调查小组（待定名）', tags: ['调查者'], summary: '负责案件或与案件有关的人群，内部有立场分歧。', details: '补齐：成员、权限、彼此关系、谁值得信任、谁在隐瞒。' },
      { type: 'item', name: '关键物证（待定名）', tags: ['线索'], summary: '一件看似普通的小物件，与旧案真相直接相关。', details: '补齐：来源、特征、能证明什么、为什么当年被忽略、何时再次出现。' },
      { type: 'world_rule', name: '城市看不见的规则（待定名）', tags: ['背景'], summary: '案件的掩护来自某种社会关系、组织惯例或信息差。', details: '补齐：谁掌握规则、规则如何运作、主角如何利用或打破它。' },
    ],
  },
  {
    id: 'western-fantasy',
    name: '西幻冒险 · 王国远征',
    tagline: '小队远行、王国与魔法交织的冒险骨架。',
    genre: '西幻冒险',
    workOutline: [
      '【核心卖点】一支各怀本领的小队，踏上跨越王国的远征，在旅途中发现真正的威胁。',
      '【主角】小队的发起者或关键成员，有一门具体、可验证的生存本领。',
      '【世界冲突】王国、教会与古老力量之间的平衡正在松动。',
      '【第一卷】出发与结伴：接到委托，遇到伙伴与对手，离开熟悉的土地。',
      '【第二卷】旅途与考验：穿过陌生地域，解决一场危机，揭开更大的阴谋。',
      '【伏笔】古老的预言、失落的遗物、伙伴未说出口的秘密。',
      '（以上为模板骨架，请替换为你的故事内容。）',
    ].join('\n\n'),
    volumes: [
      {
        title: '第一卷 启程之歌',
        chapters: [
          { title: '远方的委托', outline: '用一次任务把主角与关键伙伴聚到一起。' },
          { title: '荒原第一夜', outline: '在陌生环境中磨合小队，展示每个人的本事与性格。' },
          { title: '王国的阴影', outline: '遇到第一道阻碍，窥见更大危机的一角。' },
        ],
      },
      {
        title: '第二卷 远征之路',
        chapters: [
          { title: '盐风之港', outline: '抵达新的地域，取得线索、资源或盟友。' },
          { title: '失落遗迹', outline: '进入古老地点，用能力与配合通过试炼。' },
          { title: '王座的秘密', outline: '揭穿一层阴谋，做出影响后续旅程的选择。' },
        ],
      },
    ],
    settingSeeds: [
      { type: 'character', name: '远行者（待定名）', tags: ['主角'], summary: '远征的发起者或关键成员，有具体本事、明确目标与局限。', details: '补齐：出身、外貌、能力、装备、为何踏上旅途、不能失去什么。' },
      { type: 'location', name: '边境异境（待定名）', tags: ['旅途'], summary: '远征经过的陌生地域，有独特危险与机会。', details: '补齐：环境、住民、危险、秘密、与主线的关系。' },
      { type: 'faction', name: '旧王国（待定名）', tags: ['王国'], summary: '拥有历史与权力的国家或组织，内部有裂隙。', details: '补齐：统治者、军力、信仰、外交关系、当前危机。' },
      { type: 'item', name: '失落遗物（待定名）', tags: ['遗物'], summary: '与古老时代有关的物件，能力与代价并存。', details: '补齐：外形、能力、限制、来历、谁在寻找它。' },
      { type: 'world_rule', name: '魔法与契约（待定名）', tags: ['魔法'], summary: '这个世界的魔法来源、使用方式与禁忌。', details: '补齐：力量来源、施法代价、社会态度、不能违背的契约。' },
    ],
  },
]

export function getWorkTemplate(id: string): WorkTemplate | undefined {
  return WORK_TEMPLATES.find((template) => template.id === id)
}
