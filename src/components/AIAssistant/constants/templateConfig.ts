// 模板配置定义文件
// 定义模板类型与分类的级联关系以及默认内容

export interface TemplateTypeConfig {
  value: string
  label: string
  category: string
  defaultContent: string
  defaultParams: Array<{
    key: string
    label: string
    defaultValue?: string
    placeholder?: string
    type?: 'text' | 'textarea' | 'number' | 'select'
    options?: Array<{ label: string; value: string }>
  }>
  tags: string[]
}

// 模板分类定义（修正：移除没有模板类型的章节生成分类）
export const TEMPLATE_CATEGORIES = [
  { value: 'outline', label: '大纲规划' },
  { value: 'content', label: '内容创作' },
  { value: 'character', label: '角色设定' },
  { value: 'scene', label: '场景描写' }
] as const

// 模板类型配置
export const TEMPLATE_TYPES: TemplateTypeConfig[] = [
  // 大纲类（包含章节相关模板）
  {
    value: 'novel_outline',
    label: '小说大纲',
    category: 'novel_outline',
    tags: ['大纲', '结构', '规划'],
    defaultContent: `请你作为专业的小说创作助手，根据以下信息生成一部小说的完整大纲：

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
- 为后续章节写作提供清晰指导`,
    defaultParams: [
      { key: 'novelName', label: '作品名称', placeholder: '请输入小说名称' },
      { key: 'genre', label: '作品类型', placeholder: '如：玄幻、都市、仙侠等' },
      { key: 'targetAudience', label: '目标读者', placeholder: '如：青少年、成年男性等' },
      { key: 'targetWordCount', label: '预计字数', type: 'number', placeholder: '单位：万字' },
      { key: 'theme', label: '核心主题', type: 'textarea', placeholder: '如：成长、复仇、爱情等' },
      { key: 'characters', label: '角色信息', type: 'textarea', placeholder: '简要描述主要角色' },
      { key: 'summary', label: '故事梗概', type: 'textarea', placeholder: '简要描述故事核心内容' }
    ]
  },
  {
    value: 'chapter_outline_single',
    label: '单章节大纲',
    category: 'chapter_outline_single',
    tags: ['章节', '大纲', '结构'],
    defaultContent: `请为小说《{novelName}》的第{chapterNumber}章生成详细的章节大纲。

章节基本信息：
- 章节序号：第{chapterNumber}章
- 章节标题：{chapterTitle}
- 在故事中的位置：{storyPosition}

前后章关联：
- 上一章内容回顾：{prevChapterSummary}
- 本章核心任务：{chapterMainTask}
- 下一章内容预告：{nextChapterPreview}

角色安排：
{characterInvolvement}

情节要点：
1. 开场钩子：{openingHook}
2. 主要事件发展：{mainEvents}
3. 关键冲突展现：{keyConflicts}
4. 角色成长变化：{characterDevelopment}
5. 悬念设置：{suspenseSetup}
6. 章节结尾：{chapterEnding}

写作要求：
- 确保与整体故事线的一致性
- 合理安排节奏和张力
- 体现角色的独特性和发展
- 设置适当的悬念和转折`,
    defaultParams: [
      { key: 'novelName', label: '小说名称', placeholder: '请输入小说名称' },
      { key: 'chapterNumber', label: '章节序号', type: 'number' },
      { key: 'chapterTitle', label: '章节标题', placeholder: '请输入章节标题' },
      { key: 'storyPosition', label: '故事位置', placeholder: '如：开端、发展、高潮等' },
      { key: 'prevChapterSummary', label: '上章回顾', placeholder: '上一章的主要内容' },
      { key: 'chapterMainTask', label: '本章任务', placeholder: '本章需要完成的核心内容' },
      { key: 'nextChapterPreview', label: '下章预告', placeholder: '为下一章做的铺垫' },
      { key: 'characterInvolvement', label: '角色安排', placeholder: '本章涉及的主要角色' },
      { key: 'openingHook', label: '开场钩子', placeholder: '吸引读者注意的开头' },
      { key: 'mainEvents', label: '主要事件', placeholder: '本章的核心情节' },
      { key: 'keyConflicts', label: '关键冲突', placeholder: '本章的主要矛盾' },
      { key: 'characterDevelopment', label: '角色发展', placeholder: '角色的重要变化' },
      { key: 'suspenseSetup', label: '悬念设置', placeholder: '制造的悬念和疑问' },
      { key: 'chapterEnding', label: '章节结尾', placeholder: '章节的收尾方式' }
    ]
  },
  {
    value: 'multi_chapter_outline',
    label: '多章节规划',
    category: 'multi_chapter_outline',
    tags: ['多章节', '规划', '结构'],
    defaultContent: `请为小说《{novelName}》的第{startChapter}章至第{endChapter}章生成整体规划。

规划范围：
- 起始章节：第{startChapter}章
- 结束章节：第{endChapter}章
- 总章节数：{totalChapters}章

整体故事弧线：
{storyArc}

各章节概要：
{chapterSummaries}

角色发展轨迹：
{characterArcs}

关键情节点：
{plotPoints}

章节间衔接：
{chapterTransitions}

写作重点提醒：
{writingFocus}

要求：
- 保持整体故事节奏的合理性
- 确保各章节间的逻辑连贯
- 平衡各角色的戏份分配
- 合理设置高潮和低谷`,
    defaultParams: [
      { key: 'novelName', label: '小说名称', placeholder: '请输入小说名称' },
      { key: 'startChapter', label: '起始章节', type: 'number' },
      { key: 'endChapter', label: '结束章节', type: 'number' },
      { key: 'totalChapters', label: '总章节数', type: 'number' },
      { key: 'storyArc', label: '故事弧线', placeholder: '这一部分的整体发展方向' },
      { key: 'chapterSummaries', label: '章节概要', placeholder: '各章节的简要内容' },
      { key: 'characterArcs', label: '角色轨迹', placeholder: '主要角色的发展变化' },
      { key: 'plotPoints', label: '情节点', placeholder: '重要的情节转折' },
      { key: 'chapterTransitions', label: '章节衔接', placeholder: '各章节如何连接' },
      { key: 'writingFocus', label: '写作重点', placeholder: '需要特别注意的方面' }
    ]
  },

  // 内容类
  {
    value: 'chapter_content',
    label: '章节内容',
    category: 'chapter_content',
    tags: ['章节', '内容', '写作'],
    defaultContent: `请为小说《{novelName}》第{chapterNumber}章生成完整的章节内容。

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

请生成完整的章节内容，注意段落的合理划分和节奏控制，并更新角色当前状态和关系。`,
    defaultParams: [
      { key: 'novelName', label: '小说名称', placeholder: '请输入小说名称' },
      { key: 'chapterNumber', label: '章节序号', type: 'number' },
      { key: 'chapterTitle', label: '章节标题', placeholder: '请输入章节标题' },
      { key: 'writingStyle', label: '写作风格', placeholder: '如：轻松幽默、严肃深沉等' },
      { key: 'perspective', label: '叙述视角', placeholder: '如：第一人称、第三人称等' },
      { key: 'prevChapterContent', label: '上章摘要', placeholder: '上一章的主要内容' },
      { key: 'currentChapterOutline', label: '本章大纲', placeholder: '本章需要完成的内容' },
      { key: 'nextChapterOutline', label: '下章预告', placeholder: '为下一章做的铺垫' },
      { key: 'characterCards', label: '角色信息', placeholder: '相关角色的基本信息' },
      { key: 'wordCount', label: '目标字数', type: 'number', placeholder: '字符数' }
    ]
  },
  {
    value: 'continue_writing',
    label: '继续写作',
    category: 'continue_writing',
    tags: ['续写', '内容', '延续'],
    defaultContent: `请继续写作小说《{novelName}》的内容。

当前状态：
- 最新章节：第{currentChapter}章 {currentChapterTitle}
- 当前进度：{progressPercentage}%
- 最近内容：{recentContent}
- 待解决的问题：{pendingIssues}

继续写作要求：
1. 保持与之前内容的连贯性
2. 维持原有的写作风格和语调
3. 合理推进情节发展
4. 处理好角色关系的变化
5. 注意时间节点的一致性
6. 适当设置新的悬念点

请接着前面的内容继续创作。`,
    defaultParams: [
      { key: 'novelName', label: '小说名称', placeholder: '请输入小说名称' },
      { key: 'currentChapter', label: '当前章节', type: 'number' },
      { key: 'currentChapterTitle', label: '章节标题', placeholder: '当前章节标题' },
      { key: 'progressPercentage', label: '进度百分比', type: 'number' },
      { key: 'recentContent', label: '最近内容', placeholder: '最近几段的内容摘要' },
      { key: 'pendingIssues', label: '待解决问题', placeholder: '需要处理的情节或角色问题' }
    ]
  },
  {
    value: 'polish',
    label: '润色修改',
    category: 'polish',
    tags: ['润色', '修改', '优化'],
    defaultContent: `请对以下文本进行润色和修改：

原文内容：
{originalText}

修改要求：
- 文风要求：{styleRequirement}
- 重点改善：{improvementFocus}
- 语言风格：{languageStyle}
- 目标效果：{targetEffect}

具体要求：
1. 保持原意不变的前提下优化表达
2. 提升语言的流畅度和美感
3. 增强描写的生动性和感染力
4. 优化对话的自然度和个性化
5. 改善段落结构和节奏感
6. 确保逻辑清晰，层次分明

请提供修改后的版本，并说明主要改动点。`,
    defaultParams: [
      { key: 'originalText', label: '原文内容', placeholder: '需要润色的原始文本' },
      { key: 'styleRequirement', label: '文风要求', placeholder: '如：更加优美、更接地气等' },
      { key: 'improvementFocus', label: '重点改善', placeholder: '如：对话、描写、节奏等' },
      { key: 'languageStyle', label: '语言风格', placeholder: '如：古典、现代、口语化等' },
      { key: 'targetEffect', label: '目标效果', placeholder: '希望达到的效果' }
    ]
  },
  {
    value: 'expand',
    label: '扩写段落',
    category: 'expand',
    tags: ['扩写', '扩展', '丰富'],
    defaultContent: `请对以下段落进行扩写和丰富：

原文段落：
{originalParagraph}

扩写要求：
- 扩写方向：{expansionDirection}
- 重点突出：{emphasisPoints}
- 新增元素：{newElements}
- 字数要求：{targetLength}字左右

具体要求：
1. 在保持原意的基础上增加细节描写
2. 丰富人物的心理活动和情感表达
3. 增加环境描写和氛围营造
4. 补充必要的背景信息
5. 强化戏剧冲突和紧张感
6. 注意与前后文的衔接自然

请提供扩写后的完整段落。`,
    defaultParams: [
      { key: 'originalParagraph', label: '原文段落', placeholder: '需要扩写的原始段落' },
      { key: 'expansionDirection', label: '扩写方向', placeholder: '如：心理描写、环境渲染等' },
      { key: 'emphasisPoints', label: '重点突出', placeholder: '需要强调的内容' },
      { key: 'newElements', label: '新增元素', placeholder: '希望加入的新内容' },
      { key: 'targetLength', label: '目标长度', type: 'number', placeholder: '字数' }
    ]
  },

  // 角色类
  {
    value: 'character_dialogue',
    label: '角色对话',
    category: 'character_dialogue',
    tags: ['对话', '角色', '互动'],
    defaultContent: `请你作为专业的小说创作助手，以{characterName}的视角和口吻，生成一段对话场景。

角色设定：{characterDescription}。
对话背景：{dialogueContext}。需要体现角色的{personalityTraits}。
对话对象：{otherCharacters}。
对话主题：{dialogueTopic}。
情感基调：{emotionalTone}。

要求：
1. 符合角色的性格特点和说话习惯
2. 对话要自然流畅，符合情境
3. 体现角色之间的关系和情感变化
4. 推动情节发展或揭示角色内心
5. 保持适当的节奏和张力`,
    defaultParams: [
      { key: 'characterName', label: '角色姓名', placeholder: '说话的角色姓名' },
      { key: 'characterDescription', label: '角色描述', placeholder: '角色的基本特征' },
      { key: 'dialogueContext', label: '对话背景', placeholder: '对话发生的场景和情况' },
      { key: 'personalityTraits', label: '性格特征', placeholder: '角色的主要性格特点' },
      { key: 'otherCharacters', label: '对话对象', placeholder: '参与对话的其他角色' },
      { key: 'dialogueTopic', label: '对话主题', placeholder: '讨论的主要话题' },
      { key: 'emotionalTone', label: '情感基调', placeholder: '如：紧张、轻松、悲伤等' }
    ]
  },
  {
    value: 'character_profile',
    label: '角色档案',
    category: 'character_profile',
    tags: ['角色', '档案', '设定'],
    defaultContent: `请为小说《{novelName}》创建一个详细的角色档案。

角色基本信息：
- 姓名：{characterName}
- 年龄：{age}
- 性别：{gender}
- 外貌特征：{appearance}

背景设定：
- 出生背景：{birthBackground}
- 成长经历：{growthExperience}
- 教育背景：{education}
- 职业/身份：{occupation}

性格特征：
- 主要性格：{mainPersonality}
- 优点：{strengths}
- 缺点：{weaknesses}
- 习惯动作：{habits}
- 口头禅：{catchphrases}

人际关系：
- 家庭关系：{familyRelations}
- 朋友关系：{friendRelations}
- 恋爱关系：{romanticRelations}
- 敌对关系：{enemyRelations}

角色动机：
- 核心目标：{coreGoal}
- 内心恐惧：{innerFear}
- 价值观：{values}
- 人生哲学：{lifePhilosophy}

在故事中的作用：
- 主要功能：{mainFunction}
- 成长弧线：{growthArc}
- 与其他角色的关系变化：{relationChanges}

要求档案详细完整，能够指导后续的创作。`,
    defaultParams: [
      { key: 'novelName', label: '小说名称', placeholder: '请输入小说名称' },
      { key: 'characterName', label: '角色姓名', placeholder: '角色的名字' },
      { key: 'age', label: '年龄', type: 'number' },
      { key: 'gender', label: '性别', placeholder: '男/女/其他' },
      { key: 'appearance', label: '外貌特征', placeholder: '身高、体型、面部特征等' },
      { key: 'birthBackground', label: '出生背景', placeholder: '家庭出身、社会地位等' },
      { key: 'growthExperience', label: '成长经历', placeholder: '重要的成长事件' },
      { key: 'education', label: '教育背景', placeholder: '学历、学习经历' },
      { key: 'occupation', label: '职业身份', placeholder: '当前的职业或身份' },
      { key: 'mainPersonality', label: '主要性格', placeholder: '核心性格特点' },
      { key: 'strengths', label: '优点', placeholder: '角色的优势' },
      { key: 'weaknesses', label: '缺点', placeholder: '角色的不足' },
      { key: 'habits', label: '习惯动作', placeholder: '特有的行为习惯' },
      { key: 'catchphrases', label: '口头禅', placeholder: '经常说的话' },
      { key: 'familyRelations', label: '家庭关系', placeholder: '与家人的关系' },
      { key: 'friendRelations', label: '朋友关系', placeholder: '与朋友的关系' },
      { key: 'romanticRelations', label: '恋爱关系', placeholder: '感情状况' },
      { key: 'enemyRelations', label: '敌对关系', placeholder: '对手或敌人' },
      { key: 'coreGoal', label: '核心目标', placeholder: '最想实现的目标' },
      { key: 'innerFear', label: '内心恐惧', placeholder: '最担心的事情' },
      { key: 'values', label: '价值观', placeholder: '人生价值观念' },
      { key: 'lifePhilosophy', label: '人生哲学', placeholder: '对人生的理解' },
      { key: 'mainFunction', label: '主要功能', placeholder: '在故事中的作用' },
      { key: 'growthArc', label: '成长弧线', placeholder: '预期的成长变化' },
      { key: 'relationChanges', label: '关系变化', placeholder: '与他人关系的发展' }
    ]
  },

  // 场景类
  {
    value: 'scene_description',
    label: '场景描写',
    category: 'scene_description',
    tags: ['场景', '描写', '环境'],
    defaultContent: `请描写以下场景：{sceneDescription}。

要求包含：
- 视觉细节：{visualDetails}（色彩、光影、形状）
- 听觉细节：{audioDetails}（声音、音效、对话片段）
- 嗅觉细节：{smellDetails}（气味、空气）
- 触觉细节：{touchDetails}（温度、质地、风感）
- 氛围营造：{atmosphere}（情绪、张力、象征意义）

时间：{timeOfDay}。
地点：{location}。
视角：{perspective}。

写作要求：
1. 多感官描写相结合
2. 营造恰当的氛围和情绪
3. 服务于情节发展需要
4. 体现独特的观察角度
5. 语言生动形象，富有画面感`,
    defaultParams: [
      { key: 'sceneDescription', label: '场景描述', placeholder: '需要描写的场景' },
      { key: 'visualDetails', label: '视觉细节', placeholder: '颜色、光线、形状等' },
      { key: 'audioDetails', label: '听觉细节', placeholder: '声音、音乐、对话等' },
      { key: 'smellDetails', label: '嗅觉细节', placeholder: '气味、香味等' },
      { key: 'touchDetails', label: '触觉细节', placeholder: '温度、质感、触感等' },
      { key: 'atmosphere', label: '氛围营造', placeholder: '想要表达的情绪或氛围' },
      { key: 'timeOfDay', label: '时间段', placeholder: '如：黄昏、深夜等' },
      { key: 'location', label: '地点', placeholder: '具体的地点描述' },
      { key: 'perspective', label: '观察视角', placeholder: '如：俯视、平视等' }
    ]
  },
  {
    value: 'setting_world',
    label: '世界观设定',
    category: 'setting_world',
    tags: ['世界观', '设定', '背景'],
    defaultContent: `请为小说《{novelName}》构建详细的世界观设定。

世界基本信息：
- 世界名称：{worldName}
- 时代背景：{era}
- 地理环境：{geography}
- 气候特征：{climate}

社会结构：
- 政治制度：{politicalSystem}
- 社会阶层：{socialClasses}
- 经济体系：{economicSystem}
- 法律制度：{legalSystem}

文化特色：
- 宗教信仰：{religion}
- 语言文字：{language}
- 艺术形式：{arts}
- 传统习俗：{traditions}

科技水平：
- 科技发展程度：{techLevel}
- 魔法/超自然力量：{magicSystem}
- 交通工具：{transportation}
- 通讯方式：{communication}

历史背景：
- 重要历史事件：{historicalEvents}
- 文明发展阶段：{civilizationStage}
- 重大冲突：{majorConflicts}
- 英雄传说：{legends}

特殊设定：
- 独特规则：{specialRules}
- 生物种类：{creatureTypes}
- 资源分布：{resourceDistribution}
- 危险因素：{dangers}

要求设定详细完整，为故事发展提供丰富的背景支撑。`,
    defaultParams: [
      { key: 'novelName', label: '小说名称', placeholder: '请输入小说名称' },
      { key: 'worldName', label: '世界名称', placeholder: '虚构世界的名称' },
      { key: 'era', label: '时代背景', placeholder: '如：中世纪、未来、古代等' },
      { key: 'geography', label: '地理环境', placeholder: '地形、地貌特征' },
      { key: 'climate', label: '气候特征', placeholder: '气温、降水等气候条件' },
      { key: 'politicalSystem', label: '政治制度', placeholder: '政府形式、权力结构' },
      { key: 'socialClasses', label: '社会阶层', placeholder: '社会等级划分' },
      { key: 'economicSystem', label: '经济体系', placeholder: '货币、贸易等经济制度' },
      { key: 'legalSystem', label: '法律制度', placeholder: '法律条文、司法体系' },
      { key: 'religion', label: '宗教信仰', placeholder: '主要宗教和信仰' },
      { key: 'language', label: '语言文字', placeholder: '使用的语言和文字' },
      { key: 'arts', label: '艺术形式', placeholder: '文学、绘画、音乐等' },
      { key: 'traditions', label: '传统习俗', placeholder: '节日、礼仪等传统' },
      { key: 'techLevel', label: '科技水平', placeholder: '技术发展程度' },
      { key: 'magicSystem', label: '魔法体系', placeholder: '魔法或超自然力量' },
      { key: 'transportation', label: '交通工具', placeholder: '主要交通方式' },
      { key: 'communication', label: '通讯方式', placeholder: '信息传递方式' },
      { key: 'historicalEvents', label: '历史事件', placeholder: '重要的历史时刻' },
      { key: 'civilizationStage', label: '文明阶段', placeholder: '社会发展水平' },
      { key: 'majorConflicts', label: '重大冲突', placeholder: '历史上的大战' },
      { key: 'legends', label: '英雄传说', placeholder: '流传的英雄故事' },
      { key: 'specialRules', label: '独特规则', placeholder: '这个世界特有的法则' },
      { key: 'creatureTypes', label: '生物种类', placeholder: '特殊的生物或种族' },
      { key: 'resourceDistribution', label: '资源分布', placeholder: '各种资源的地理分布' },
      { key: 'dangers', label: '危险因素', placeholder: '存在的威胁和挑战' }
    ]
  }
]

// 根据分类获取模板类型
export function getTypesByCategory(category: string): TemplateTypeConfig[] {
  return TEMPLATE_TYPES.filter(type => type.category === category)
}

// 根据类型获取配置
export function getTemplateConfig(type: string): TemplateTypeConfig | undefined {
  return TEMPLATE_TYPES.find(config => config.value === type)
}