// ======================================================================
// 服务统一入口
// 整合所有数据库服务类，对外提供统一接口
// ======================================================================

const BookService = require('./bookService');
const VolumeService = require('./volumeService');
const ChapterService = require('./chapterService');
const CharacterService = require('./characterService');
const OutlineService = require('./outlineService');
const ChapterOutlineService = require('./chapterOutlineService');
const TemplateService = require('./templateService');

/**
 * 统一数据库服务类
 * 整合所有服务，提供统一的调用接口
 */
class DatabaseManager {
  constructor() {
    // 初始化所有服务实例
    this.bookService = new BookService();
    this.volumeService = new VolumeService();
    this.chapterService = new ChapterService();
    this.characterService = new CharacterService();
    this.outlineService = new OutlineService();
    this.chapterOutlineService = new ChapterOutlineService();
    this.templateService = new TemplateService();
  }

  // ====================================================================
  // 书籍管理相关操作
  // ====================================================================
  
  createBook(bookData) {
    return this.bookService.createBook(bookData);
  }

  getBooks() {
    return this.bookService.getBooks();
  }

  getBookById(id) {
    return this.bookService.getBookById(id);
  }

  updateBook(id, bookData) {
    return this.bookService.updateBook(id, bookData);
  }

  deleteBook(id) {
    return this.bookService.deleteBook(id);
  }

  // ====================================================================
  // 分卷管理相关操作
  // ====================================================================
  
  createVolume(volumeData) {
    return this.volumeService.createVolume(volumeData);
  }

  getVolumesByBookId(bookId) {
    return this.volumeService.getVolumesByBookId(bookId);
  }

  updateVolume(id, volumeData) {
    return this.volumeService.updateVolume(id, volumeData);
  }

  deleteVolume(id) {
    return this.volumeService.deleteVolume(id);
  }

  // ====================================================================
  // 章节管理相关操作
  // ====================================================================
  
  createChapter(chapterData) {
    return this.chapterService.createChapter(chapterData);
  }

  getChaptersByBookId(bookId) {
    return this.chapterService.getChaptersByBookId(bookId);
  }

  getChaptersByBookIdAsc(bookId) {
    return this.chapterService.getChaptersByBookIdAsc(bookId);
  }

  getChaptersByVolumeId(volumeId) {
    return this.chapterService.getChaptersByVolumeId(volumeId);
  }

  getChapter(id) {
    return this.chapterService.getChapter(id);
  }

  updateChapter(id, chapterData) {
    return this.chapterService.updateChapter(id, chapterData);
  }

  deleteChapter(id) {
    return this.chapterService.deleteChapter(id);
  }

  // ====================================================================
  // 人物卡管理相关操作
  // ====================================================================
  
  createCharacter(characterData) {
    return this.characterService.createCharacter(characterData);
  }

  getCharactersByBookId(bookId) {
    return this.characterService.getCharactersByBookId(bookId);
  }

  getCharacterById(id) {
    return this.characterService.getCharacterById(id);
  }

  updateCharacter(id, characterData) {
    return this.characterService.updateCharacter(id, characterData);
  }

  deleteCharacter(id) {
    return this.characterService.deleteCharacter(id);
  }

  // ====================================================================
  // 故事大纲管理相关操作
  // ====================================================================
  
  createOutline(bookId, content) {
    return this.outlineService.createOutline(bookId, content);
  }

  getOutlineByBookId(bookId) {
    return this.outlineService.getOutlineByBookId(bookId);
  }

  updateOutline(bookId, content) {
    return this.outlineService.updateOutline(bookId, content);
  }

  // ====================================================================
  // 章节大纲管理相关操作
  // ====================================================================
  
  createChapterOutline(bookId, content) {
    return this.chapterOutlineService.createChapterOutline(bookId, content);
  }

  getChapterOutlineByBookId(bookId) {
    return this.chapterOutlineService.getChapterOutlineByBookId(bookId);
  }

  updateChapterOutline(bookId, content) {
    return this.chapterOutlineService.updateChapterOutline(bookId, content);
  }

  getAllChapterOutlinesByBookId(bookId) {
    return this.chapterOutlineService.getAllChapterOutlinesByBookId(bookId);
  }

  // ====================================================================
  // 模板管理相关操作
  // ====================================================================
  
  createTemplate(templateData) {
    return this.templateService.createTemplate(templateData);
  }

  getTemplates() {
    return this.templateService.getTemplates();
  }

  getTemplatesByType(type) {
    return this.templateService.getTemplatesByType(type);
  }

  getTemplatesByCategory(category) {
    return this.templateService.getTemplatesByCategory(category);
  }

  getTemplateById(id) {
    return this.templateService.getTemplateById(id);
  }

  updateTemplate(id, templateData) {
    return this.templateService.updateTemplate(id, templateData);
  }

  deleteTemplate(id) {
    return this.templateService.deleteTemplate(id);
  }

  applyTemplate(id) {
    return this.templateService.applyTemplate(id);
  }

  unapplyTemplate(id) {
    return this.templateService.unapplyTemplate(id);
  }

  searchTemplates(keyword) {
    return this.templateService.searchTemplates(keyword);
  }

  getOfficialTemplates() {
    return this.templateService.getOfficialTemplates();
  }

  getAppliedTemplates() {
    return this.templateService.getAppliedTemplates();
  }

  batchCreateTemplates(templates) {
    return this.templateService.batchCreateTemplates(templates);
  }

  // ====================================================================
  // 高级功能（需要跨多个服务）
  // ====================================================================

  /**
   * 获取章节内容
   */
  async getChapterContent(chapterId) {
    try {
      const chapter = this.chapterService.getChapter(chapterId);
      return chapter ? chapter.content : '';
    } catch (error) {
      console.error('获取章节内容失败:', error);
      return '';
    }
  }

  /**
   * 导出书籍
   */
  async exportBook(bookId, exportPath, sanitizeFileName) {
    try {
      const fs = require('fs');
      const path = require('path');
      
      // 获取书籍信息
      const book = this.getBookById(bookId);
      if (!book) {
        throw new Error('书籍不存在');
      }
      
      // 创建书籍根目录
      const bookDir = path.join(exportPath, sanitizeFileName(book.name));
      if (!fs.existsSync(bookDir)) {
        fs.mkdirSync(bookDir, { recursive: true });
      }
      
      // 1. 导出故事大纲 (01_故事大纲.txt)
      const outline = this.getOutlineByBookId(bookId);
      if (outline && outline.content) {
        const outlinePath = path.join(bookDir, '01_故事大纲.txt');
        fs.writeFileSync(outlinePath, outline.content, 'utf8');
      }
      
      // 2. 导出章节大纲 (02_章节大纲.txt)
      const chapterOutline = this.getChapterOutlineByBookId(bookId);
      if (chapterOutline && chapterOutline.content) {
        const chapterOutlinePath = path.join(bookDir, '02_章节大纲.txt');
        fs.writeFileSync(chapterOutlinePath, chapterOutline.content, 'utf8');
      }
      
      // 3. 导出人物角色 (03_人物角色/)
      const characters = this.getCharactersByBookId(bookId);
      if (characters && characters.length > 0) {
        const charactersDir = path.join(bookDir, '03_人物角色');
        if (!fs.existsSync(charactersDir)) {
          fs.mkdirSync(charactersDir, { recursive: true });
        }
        
        characters.forEach((character, index) => {
          const fileName = `${index + 1}_${sanitizeFileName(character.name)}.txt`;
          const filePath = path.join(charactersDir, fileName);
          
          const characterContent = `
角色名称：${character.name}
性别：${character.gender}
年龄：${character.age || '未知'}
外貌特征：${character.appearance}
性格特点：${character.personality}
背景故事：${character.background}
人物关系：${character.relationships}
当前处境：${character.current_situation}`.trim();
          
          fs.writeFileSync(filePath, characterContent, 'utf8');
        });
      }
      
      // 4. 导出章节目录 (04_章节目录/)
      const volumes = this.getVolumesByBookId(bookId);
      const chapters = this.getChaptersByBookIdAsc(bookId);
      
      if (chapters && chapters.length > 0) {
        const chaptersDir = path.join(bookDir, '04_章节目录');
        if (!fs.existsSync(chaptersDir)) {
          fs.mkdirSync(chaptersDir, { recursive: true });
        }
        
        // 收集全本内容
        let fullContent = '';
        
        // 按分卷组织章节
        if (volumes && volumes.length > 0) {
          // 有分卷的情况
          volumes.forEach(volume => {
            const volumeDir = path.join(chaptersDir, sanitizeFileName(volume.title));
            if (!fs.existsSync(volumeDir)) {
              fs.mkdirSync(volumeDir, { recursive: true });
            }
            
            // 获取该分卷下的章节
            const volumeChapters = chapters.filter(ch => ch.volume_id === volume.id);
            volumeChapters.forEach((chapter, index) => {
              const chapterFileName = `${index + 1}_${sanitizeFileName(chapter.title)}.txt`;
              const chapterFilePath = path.join(volumeDir, chapterFileName);
              
              const chapterContent = `${chapter.content || ''}`.trim();
              
              fs.writeFileSync(chapterFilePath, chapterContent, 'utf8');
              
              // 添加到全本内容
              fullContent += `\n\n${chapter.title}\n\n${chapter.content || ''}\n\n`;
            });
          });
        } else {
          // 没有分卷的情况，直接在章节目录下创建章节文件
          chapters.forEach((chapter, index) => {
            const chapterFileName = `${index + 1}_${sanitizeFileName(chapter.title)}.txt`;
            const chapterFilePath = path.join(chaptersDir, chapterFileName);
            
            const chapterContent = `${chapter.content || ''}`.trim();
            
            fs.writeFileSync(chapterFilePath, chapterContent, 'utf8');
            
            // 添加到全本内容
            fullContent += `\n\n${chapter.title}\n\n${chapter.content || ''}\n\n`;
          });
        }
        
        // 创建全本内容文件
        const fullBookPath = path.join(chaptersDir, `${sanitizeFileName(book.name)}.txt`);
        fs.writeFileSync(fullBookPath, fullContent.trim(), 'utf8');
      }
      
      return { success: true, path: bookDir };
    } catch (error) {
      console.error('导出书籍失败:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * 关闭所有数据库连接
   */
  close() {
    this.bookService.close();
    this.volumeService.close();
    this.chapterService.close();
    this.characterService.close();
    this.outlineService.close();
    this.chapterOutlineService.close();
    this.templateService.close();
  }
}

// 创建单例实例
const databaseManager = new DatabaseManager();

module.exports = {
  databaseManager,
  DatabaseManager
};