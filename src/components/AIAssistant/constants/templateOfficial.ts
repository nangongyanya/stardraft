export const PROMPT_TEMPLATES = [
  // 1. 生成小说大纲的提示词模板
  {
    id: 'static_novel_outline',
    name: '小说大纲生成',  // 改为name字段
    description: '根据基本信息生成完整的小说大纲',
    category: 'outline' as const,
    type: 'static_novel_outline',
    tags: ['大纲', '结构', '规划'],
    content: `请你作为专业的小说创作助手，根据以下信息生成一部小说的完整大纲：

小说基本信息：
- 作品名称：《{novelName}》
- 作品类型：{genre}
- 目标读者：{targetAudience}
- 预计字数：{targetWordCount}万字
- 核心主题：{theme}

主要角色设定：
{characters}

故事核心梗概：
{summary}

请按照以下结构生成完整的小说大纲：
1. 故事背景设定（世界观、时间、地点、社会背景）
2. 主要角色档案（主角、重要配角、反派角色）
3. 故事主线概要（一句话梗概）
4. 分卷/分篇规划（如有）
5. 详细章节结构（至少包含起承转合的四个部分）
6. 核心冲突设计（内部冲突、外部冲突、人际关系冲突）
7. 主题思想表达
8. 写作风格建议
9. 潜在读者吸引力分析
10. 商业价值评估

要求：
- 大纲要详细且具体，具有可操作性
- 保持逻辑连贯性和故事完整性
- 体现作品特色和创意亮点
- 考虑目标读者的阅读习惯和喜好
- 为后续章节写作提供清晰指导`
  },

  // 2. 生成章节大纲的提示词
  {
    id: 'static_chapter_outline',
    name: '章节大纲生成',  // 改为name字段
    description: '为指定章节区间生成详细的大纲',
    category: 'outline' as const,
    type: 'static_chapter_outline',
    tags: ['章节', '大纲', '规划'],
    content: `请你作为专业的小说创作助手，为小说《{novelName}》的第{startChapter}章到第{endChapter}章生成详细的章节大纲。

已提供信息：
- 小说整体大纲：{overallOutline}
- 前情提要：{prevContent}
- 当前故事进展：{currentProgress}
- 主要角色状态：{characterCards}

需要生成的章节范围：第{startChapter}章 - 第{endChapter}章

请为每一章生成以下内容：
1. 章节标题（简洁有力，有吸引力）
2. 本章核心目标（推动什么情节发展）
3. 主要场景（按顺序列出）
4. 出场人物（按顺序列出）
5. 情感基调
6. 字符数（中文+符号）分配建议
7. 与前后章的衔接说明

具体要求：
- 保持章节间的连贯性和节奏感
- 每章要有明确的功能和推进
- 合理安排高潮和铺垫
- 注意角色发展和成长
- 控制好信息释放的节奏
- 为后续章节留下合理的发展空间`
  },

  // 3. 生成或续写小说章节的提示词
  {
    id: 'static_chapter_content',
    name: '章节内容生成',  // 改为name字段
    description: '基于章节大纲生成或续写具体内容',
    category: 'content' as const,
    type: 'static_chapter_content',
    tags: ['章节', '续写', '内容'],
    content: `请你作为专业的小说创作助手，根据以下信息生成/续写小说《{novelName}》{chapterTitle}的内容。

章节基本信息：
- 章节标题：{chapterTitle}
- 写作风格：{writingStyle}
- 叙述视角：{perspective}

前后章关联：
- 上一章内容摘要：{prevChapterContent}
- 本章大纲要求：{currentChapterOutline}
- 下一章大纲预告：{nextChapterOutline}

角色信息：
{characterCards}

具体写作要求：
1. 开头要吸引人，承接上一章结尾
2. 合理分配描写、对话、叙述的比例
3. 体现角色的性格特点和情感变化
4. 推进情节发展，不要原地踏步
5. 设置适当的悬念和伏笔
6. 控制好节奏，要有张有弛
7. 结尾要自然过渡到下一章
8. 保持语言风格的一致性
9. 注意细节描写的生动性
10. 确保逻辑合理性和情感真实性
11. 确保字数统计包含中文和符号，且保证字符数在{wordCount}个字符左右，不要有太大偏差

请生成完整的章节内容，注意段落的合理划分和节奏控制，并更新角色当前状态和关系。`
  }
]

// 其他专业模板
export const SPECIALIZED_TEMPLATES = [
  // 1. 生成角色对话的提示词
  {
    id: 'static_character_dialogue',
    name: '角色对话生成',  // 改为name字段
    description: '生成符合角色性格的对话场景',
    category: 'character' as const,
    type: 'static_character_dialogue',
    tags: ['对话', '角色', '场景'],
    content: `请你作为专业的小说创作助手，以{characterName}的视角和口吻，生成一段对话场景。
角色设定：{characterDescription}。
对话背景：{dialogueContext}。需要体现角色的{personalityTraits}。
对话对象：{otherCharacters}。
对话主题：{dialogueTopic}。
情感基调：{emotionalTone}。`
  },

  // 2. 生成场景描写的提示词
  {
    id: 'static_scene_description',
    name: '场景描写模板',  // 改为name字段
    description: '生成详细的场景环境描写',
    category: 'scene' as const,
    type: 'static_scene_description',
    tags: ['场景', '描写', '环境'],
    content: `请描写以下场景：{sceneDescription}。
要求包含：视觉细节（色彩、光影、形状）、听觉细节（声音、音效、对话片段）、嗅觉细节（气味、空气）、触觉细节（温度、质地、风感）、氛围营造（情绪、张力、象征意义）。
时间：{timeOfDay}。
地点：{location}。
视角：{perspective}。`
  },

  // 3. 生成情节转折设计的提示词
  {
    id: 'static_plot_twist',
    name: '情节转折设计',  // 改为name字段
    description: '设计出人意料的情节转折',
    category: 'content' as const,
    type: 'static_plot_twist',
    tags: ['情节', '转折', '悬念'],
    content: `请为当前情节设计一个合理的转折点。
当前情节：{currentPlot}。
角色状态：{characterStatus}。
已有伏笔：{existingForeshadowing}。
转折类型：{twistType}（可选：真相揭露、身份反转、关系变化、目标改变、环境突变）。
要求：既出人意料又在情理之中，能推动故事进入新阶段。`
  }
]

/**
 * 根据模板ID获取参数配置
 */
export const getTemplateParams = (templateId: string) => {
  // 这里定义各个模板的参数配置
  const paramsConfig: Record<string, any[]> = {
    // 1. 获取小说大纲的参数配置
    'static_novel_outline': [
      {
        key: 'novelName',
        label: '作品名称',
        type: 'text',
        placeholder: '请输入小说名称',
        required: true
      },
      {
        key: 'genre',
        label: '作品类型',
        type: 'cascader',
        options: [
          {
            value: '男频',
            label: '男频',
            children: [
              { value: '西方奇幻', label: '西方奇幻' },
              { value: '东方仙侠', label: '东方仙侠' },
              { value: '科幻末世', label: '科幻末世' },
              { value: '都市日常', label: '都市日常' },
              { value: '都市修真', label: '都市修真' },
              { value: '都市高武', label: '都市高武' },
              { value: '历史古代', label: '历史古代' },
              { value: '战神赘婿', label: '战神赘婿' },
              { value: '都市种田', label: '都市种田' },
              { value: '传统玄幻', label: '传统玄幻' },
              { value: '历史脑洞', label: '历史脑洞' },
              { value: '悬疑脑洞', label: '悬疑脑洞' },
              { value: '都市脑洞', label: '都市脑洞' },
              { value: '悬疑灵异', label: '悬疑灵异' },
              { value: '抗战谍战', label: '抗战谍战' },
              { value: '游戏体育', label: '游戏体育' },
              { value: '动漫衍生', label: '动漫衍生' },
              { value: '男频衍生', label: '男频衍生' }
            ]
          },
          {
            value: '女频',
            label: '女频',
            children: [
              { value: '古风言情', label: '古风言情' },
              { value: '科幻末世', label: '科幻末世' },
              { value: '游戏体育', label: '游戏体育' },
              { value: '女频衍生', label: '女频衍生' },
              { value: '玄幻言情', label: '玄幻言情' },
              { value: '种田', label: '种田' },
              { value: '年代', label: '年代' },
              { value: '现言脑洞', label: '现言脑洞' },
              { value: '宫斗宅斗', label: '宫斗宅斗' },
              { value: '悬疑脑洞', label: '悬疑脑洞' },
              { value: '古言脑洞', label: '古言脑洞' },
              { value: '快穿', label: '快穿' },
              { value: '青春甜宠', label: '青春甜宠' },
              { value: '星光璀璨', label: '星光璀璨' },
              { value: '女频悬疑', label: '女频悬疑' },
              { value: '职场婚恋', label: '职场婚恋' },
              { value: '豪门总裁', label: '豪门总裁' },
              { value: '民国言情', label: '民国言情' }
            ]
          },
        ],
        props: {
          value: 'value',
          label: 'label',
          children: 'children'
        },
        placeholder: '请选择作品类型',
        required: true
      },
      {
        key: 'theme',
        label: '核心主题',
        type: 'textarea',
        placeholder: '例如：成长、复仇、爱情、友情、正义等',
        required: true
      },
      {
        key: 'targetWordCount',
        label: '目标字数(万字)',
        type: 'number',
        placeholder: '单位：万字',
        min: 1,
        max: 1000,
        step: 1,
        defaultValue: 100
      },
      {
        key: 'targetAudience',
        label: '目标读者',
        type: 'text',
        placeholder: '例如：青少年、成年人、女性读者等',
        defaultValue: '网络文学爱好者'
      },
      {
        key: 'summary',
        label: '故事梗概',
        type: 'textarea',
        placeholder: '简要描述故事的核心情节',
        required: true
      },
      {
        key: 'characters',
        label: '主要角色',
        type: 'textarea',
        placeholder: '描述主要角色的基本信息、性格特点、背景故事等',
      }
    ],
    
    // 2. 获取章节大纲的参数配置
    'static_chapter_outline': [
      {
        key: 'novelName',
        label: '作品名称',
        type: 'text',
        placeholder: '请输入小说名称',
        required: true
      },
      {
        key: 'startChapter',
        label: '起始章节',
        type: 'number',
        placeholder: '从第几章开始',
        min: 1,
        max: 1000,
        defaultValue: 1
      },
      {
        key: 'endChapter',
        label: '结束章节',
        type: 'number',
        placeholder: '到第几章结束',
        min: 1,
        max: 1000,
        defaultValue: 5
      },
      {
        key: 'overallOutline',
        label: '整体大纲',
        type: 'textarea',
        placeholder: '小说的整体故事大纲',
        required: true
      },
      {
        key: 'prevContent',
        label: '前情提要',
        type: 'textarea',
        placeholder: '上一章或之前章节的主要内容'
      },
      {
        key: 'currentProgress',
        label: '当前进展',
        type: 'textarea',
        placeholder: '故事当前发展到什么阶段',
        required: true
      },
      {
        key: 'characterSelection',
        label: '选择角色',
        type: 'character-selector',
        placeholder: '请选择相关角色（可多选）',
        required: false
      },
      {
        key: 'characterCards',
        label: '角色信息',
        type: 'textarea',
        placeholder: '主要角色当前的状态和关系',
        required: true
      }
    ],
    
    // 3. 章节内容参数配置
    'static_chapter_content': [
      {
        key: 'novelName',
        label: '作品名称',
        type: 'text',
        placeholder: '请输入小说名称',
        required: true
      },
      {
        key: 'chapterSelection',
        label: '选择章节',
        type: 'chapter-selector',
        placeholder: '请选择要生成内容的章节',
        required: true
      },
      {
        key: 'chapterTitle',
        label: '章节标题',
        type: 'text',
        placeholder: '本章的标题',
        required: true
      },
      {
        key: 'currentChapterOutline',
        label: '本章大纲',
        type: 'textarea',
        placeholder: '本章的详细大纲和要求',
        required: true
      },
      {
        key: 'prevChapterSelection',
        label: '上一章',
        type: 'chapter-selector',
        placeholder: '选择上一章（可选）',
        required: false
      },
      {
        key: 'prevChapterContent',
        label: '上一章内容',
        type: 'textarea',
        placeholder: '上一章的详细内容',
        required: false
      },
      {
        key: 'nextChapterSelection',
        label: '下一章',
        type: 'chapter-selector',
        placeholder: '选择下一章（可选）',
        required: false
      },
      {
        key: 'nextChapterOutline',
        label: '下一章大纲',
        type: 'textarea',
        placeholder: '下一章的规划大纲' 
      },
      {
        key: 'characterSelection',
        label: '选择角色',
        type: 'character-selector',
        placeholder: '请选择相关角色（可多选）',
        required: false
      },
      {
        key: 'characterCards',
        label: '角色信息',
        type: 'textarea',
        placeholder: '本章涉及的角色信息和关系'
      },
      {
        key: 'writingStyle',
        label: '写作风格',
        type: 'select-multi',
        options: [
          { label: '文学优美', value: '文学优美' },
          { label: '通俗易懂', value: '通俗易懂' },
          { label: '悬疑紧张', value: '悬疑紧张' },
          { label: '幽默风趣', value: '幽默风趣' },
          { label: '史诗宏大', value: '史诗宏大' },
          { label: '轻松愉快', value: '轻松愉快' },
          { label: '白描直叙', value: '白描直叙' },
          { label: '热血中二', value: '热血中二' },
          { label: '黑暗压抑', value: '黑暗压抑' },
          { label: '冰冷数据流', value: '冰冷数据流' },
          { label: '对话驱动', value: '对话驱动' },
          { label: '意识流心理', value: '意识流心理' },
          { label: '玩梗吐槽', value: '玩梗吐槽' },
          { label: '快节奏剧情流', value: '快节奏剧情流' },
          { label: '细水长流日常', value: '细水长流日常' },
        ],
        defaultValue: ['通俗易懂','幽默风趣']
      },
      {
        key: 'perspective',
        label: '叙述视角',
        type: 'select',
        options: [
          { label: '第一人称', value: '第一人称' },
          { label: '第三人称', value: '第三人称' },
          { label: '上帝视角', value: '上帝视角' },
          { label: '多视角切换', value: '多视角切换' }
        ],
        defaultValue: '第三人称'
      },
      {
        key: 'wordCount',
        label: '章节字数',
        type: 'number',
        min: 200,
        max: 10000,
        step: 100,
        defaultValue: 2500
      }
    ],
    
    // 4. 角色对话参数配置
    'static_character_dialogue': [
      {
        key: 'characterName',
        label: '角色名称',
        type: 'text',
        placeholder: '主要角色姓名',
        required: true
      },
      {
        key: 'characterDescription',
        label: '角色描述',
        type: 'textarea',
        placeholder: '角色的性格、背景、特点等',
        required: true
      },
      {
        key: 'dialogueContext',
        label: '对话背景',
        type: 'textarea',
        placeholder: '对话发生的时间、地点、情境',
        required: true
      },
      {
        key: 'personalityTraits',
        label: '性格特点',
        type: 'text',
        placeholder: '需要体现的性格特点',
        defaultValue: '符合角色设定'
      },
      {
        key: 'otherCharacters',
        label: '对话对象',
        type: 'text',
        placeholder: '与谁对话，多个用逗号分隔',
        defaultValue: '其他角色'
      },
      {
        key: 'dialogueTopic',
        label: '对话主题',
        type: 'textarea',
        placeholder: '对话的主要内容',
        required: true
      },
      {
        key: 'emotionalTone',
        label: '情感基调',
        type: 'select',
        options: [
          { label: '轻松愉快', value: '轻松愉快' },
          { label: '紧张刺激', value: '紧张刺激' },
          { label: '悲伤沉重', value: '悲伤沉重' },
          { label: '浪漫温馨', value: '浪漫温馨' },
          { label: '悬疑神秘', value: '悬疑神秘' },
          { label: '激烈争吵', value: '激烈争吵' }
        ],
        defaultValue: '符合情境'
      }
    ],
    
    // 5. 场景描述参数配置
    'static_scene_description': [
      {
        key: 'sceneDescription',
        label: '场景描述',
        type: 'textarea',
        placeholder: '请描述需要描写的场景',
        required: true
      },
      {
        key: 'timeOfDay',
        label: '时间段',
        type: 'select',
        options: [
          { label: '清晨', value: '清晨' },
          { label: '上午', value: '上午' },
          { label: '中午', value: '中午' },
          { label: '下午', value: '下午' },
          { label: '黄昏', value: '黄昏' },
          { label: '夜晚', value: '夜晚' },
          { label: '深夜', value: '深夜' }
        ],
        defaultValue: '白天'
      },
      {
        key: 'location',
        label: '地点',
        type: 'text',
        placeholder: '场景发生的地点'
      },
      {
        key: 'perspective',
        label: '观察视角',
        type: 'select',
        options: [
          { label: '第一人称视角', value: '第一人称视角' },
          { label: '第三人称全知视角', value: '第三人称全知视角' },
          { label: '第三人称有限视角', value: '第三人称有限视角' },
          { label: '客观镜头视角', value: '客观镜头视角' }
        ],
        defaultValue: '第三人称全知视角'
      }
    ],
    
    // 6. 故事情节参数配置
    'static_plot_twist': [
      {
        key: 'currentPlot',
        label: '当前情节',
        type: 'textarea',
        placeholder: '当前的故事发展情况',
        required: true
      },
      {
        key: 'characterStatus',
        label: '角色状态',
        type: 'textarea',
        placeholder: '主要角色当前的状态和处境'
      },
      {
        key: 'existingForeshadowing',
        label: '已有伏笔',
        type: 'textarea',
        placeholder: '之前埋下的伏笔和线索'
      },
      {
        key: 'twistType',
        label: '转折类型',
        type: 'select',
        options: [
          { label: '真相揭露', value: '真相揭露' },
          { label: '身份反转', value: '身份反转' },
          { label: '关系变化', value: '关系变化' },
          { label: '目标改变', value: '目标改变' },
          { label: '环境突变', value: '环境突变' },
          { label: '记忆恢复', value: '记忆恢复' },
          { label: '能力觉醒', value: '能力觉醒' }
        ],
        defaultValue: '真相揭露'
      }
    ]
  }
  
  return paramsConfig[templateId] || []
}