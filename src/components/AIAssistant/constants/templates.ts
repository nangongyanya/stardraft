export const PROMPT_TEMPLATES = [
  // 1. 生成小说大纲的提示词模板
  {
    id: 'novel_outline',
    title: '小说大纲生成',
    description: '根据基本信息生成完整的小说大纲',
    category: 'outline',
    type: 'novel_outline',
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

  // 2. 生成X章章节大纲的提示词
  {
    id: 'chapter_outline_multi',
    title: '多章章节大纲生成',
    description: '为指定章节区间生成详细的大纲',
    category: 'outline',
    type: 'chapter_outline_multi',
    tags: ['章节', '大纲', '规划'],
    content: `请你为小说《{novelName}》的第{startChapter}章到第{endChapter}章生成详细的章节大纲。

已提供信息：
- 小说整体大纲：{overallOutline}
- 前情提要（第{prevChapter}章内容）：{prevContent}
- 当前故事进展：{currentProgress}
- 主要角色状态：{characterStatus}

需要生成的章节范围：第{startChapter}章 - 第{endChapter}章（共{chapterCount}章）

请为每一章生成以下内容：
1. 章节标题（简洁有力，有吸引力）
2. 本章核心目标（推动什么情节发展）
3. 主要场景（按顺序列出）
4. 出场角色
5. 关键对话/冲突
6. 情节转折点
7. 伏笔设置
8. 情感基调
9. 字数分配建议
10. 与前后章的衔接说明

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
    id: 'chapter_content',
    title: '章节内容生成/续写',
    description: '基于章节大纲生成或续写具体内容',
    category: 'content',
    type: 'chapter_content',
    tags: ['章节', '续写', '内容'],
    content: `请你根据以下信息生成/续写小说《{novelName}》第{chapterNumber}章的内容。

章节基本信息：
- 章节标题：{chapterTitle}
- 本章在大纲中的定位：{chapterPosition}
- 目标字数：{targetWordCount}字
- 写作风格：{writingStyle}
- 叙述视角：{perspective}

前后章关联：
- 上一章内容摘要：{prevChapterContent}
- 本章大纲要求：{currentChapterOutline}
- 下一章大纲预告：{nextChapterOutline}

故事脉络与设定：
- 整体故事脉络：{storyFlow}
- 本章关键情节：{keyPlotPoints}
- 需要体现的主题：{themes}

角色信息：
{characterCards}

环境与场景：
{scenes}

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

如果需要续写，请从以下位置开始：
{continueFrom}

请生成完整的章节内容，注意段落的合理划分和节奏控制。`
  }
] as const

// 其他专业模板
export const SPECIALIZED_TEMPLATES = [
  {
    id: 'character_dialogue',
    title: '角色对话生成',
    description: '生成符合角色性格的对话场景',
    category: 'character',
    type: 'character_dialogue',
    tags: ['对话', '角色', '场景'],
    content: `请以{characterName}的视角和口吻，生成一段对话场景。角色设定：{characterDescription}。对话背景：{dialogueContext}。需要体现角色的{personalityTraits}。对话对象：{otherCharacters}。对话主题：{dialogueTopic}。情感基调：{emotionalTone}。`
  },
  {
    id: 'scene_description',
    title: '场景描写模板',
    description: '生成详细的场景环境描写',
    category: 'scene',
    type: 'scene_description',
    tags: ['场景', '描写', '环境'],
    content: `请描写以下场景：{sceneDescription}。要求包含：视觉细节（色彩、光影、形状）、听觉细节（声音、音效、对话片段）、嗅觉细节（气味、空气）、触觉细节（温度、质地、风感）、氛围营造（情绪、张力、象征意义）。时间：{timeOfDay}。地点：{location}。视角：{perspective}。`
  },
  {
    id: 'plot_twist',
    title: '情节转折设计',
    description: '设计出人意料的情节转折',
    category: 'content',
    type: 'plot_twist',
    tags: ['情节', '转折', '悬念'],
    content: `请为当前情节设计一个合理的转折点。当前情节：{currentPlot}。角色状态：{characterStatus}。已有伏笔：{existingForeshadowing}。转折类型：{twistType}（可选：真相揭露、身份反转、关系变化、目标改变、环境突变）。要求：既出人意料又在情理之中，能推动故事进入新阶段。`
  }
]