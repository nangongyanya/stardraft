const DatabaseService = require('./databaseService');

/**
 * 大纲服务类
 */
class OutlineService extends DatabaseService {
  initDatabase() {
    // 创建故事大纲表
    this.exec(`
      CREATE TABLE IF NOT EXISTS outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL UNIQUE,
        content TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);
    
    // 创建更新时间戳触发器
    this.createUpdateTimestampTrigger('outlines');
  }

  /**
   * 创建故事大纲
   */
  createOutline(bookId, content) {
    const sql = `
      INSERT INTO outlines (book_id, content)
      VALUES (?, ?)
    `;
    const result = this.run(sql, bookId, content);
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取故事大纲
   */
  getOutlineByBookId(bookId) {
    return this.get('SELECT * FROM outlines WHERE book_id = ?', bookId);
  }

  /**
   * 更新故事大纲
   */
  updateOutline(bookId, content) {
    // 先尝试更新，如果不存在则插入
    const updateSql = `
      UPDATE outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE book_id = ?
    `;
    const updateResult = this.run(updateSql, content, bookId);
    
    if (updateResult.changes === 0) {
      // 如果更新没有影响任何行，则插入新记录
      const insertSql = `
        INSERT INTO outlines (book_id, content)
        VALUES (?, ?)
      `;
      const result = this.run(insertSql, bookId, content);
      return result.changes > 0;
    }
    return updateResult.changes > 0;
  }
}

module.exports = OutlineService;