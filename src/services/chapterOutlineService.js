const DatabaseService = require('./databaseService');

/**
 * 章节大纲服务类
 */
class ChapterOutlineService extends DatabaseService {
  initDatabase() {
    // 创建章节大纲表
    this.exec(`
      CREATE TABLE IF NOT EXISTS chapter_outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL UNIQUE,
        content TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);
    
    // 创建更新时间戳触发器
    this.createUpdateTimestampTrigger('chapter_outlines');
  }

  /**
   * 创建章节大纲
   */
  createChapterOutline(bookId, content) {
    const sql = `
      INSERT INTO chapter_outlines (book_id, content)
      VALUES (?, ?)
    `;
    const result = this.run(sql, bookId, content);
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取章节大纲
   */
  getChapterOutlineByBookId(bookId) {
    return this.get('SELECT * FROM chapter_outlines WHERE book_id = ?', bookId);
  }

  /**
   * 更新章节大纲
   */
  updateChapterOutline(bookId, content) {
    // 先尝试更新，如果不存在则插入
    const updateSql = `
      UPDATE chapter_outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE book_id = ?
    `;
    const updateResult = this.run(updateSql, content, bookId);
    
    if (updateResult.changes === 0) {
      // 如果更新没有影响任何行，则插入新记录
      const insertSql = `
        INSERT INTO chapter_outlines (book_id, content)
        VALUES (?, ?)
      `;
      const result = this.run(insertSql, bookId, content);
      return result.changes > 0;
    }
    return updateResult.changes > 0;
  }

  /**
   * 获取所有章节大纲（用于导出功能）
   */
  getAllChapterOutlinesByBookId(bookId) {
    return this.all('SELECT * FROM chapter_outlines WHERE book_id = ?', bookId);
  }
}

module.exports = ChapterOutlineService;