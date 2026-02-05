const DatabaseService = require('./databaseService');

/**
 * 章节服务类
 */
class ChapterService extends DatabaseService {
  initDatabase() {
    // 创建章节表
    this.exec(`
      CREATE TABLE IF NOT EXISTS chapters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL,
        volume_id INTEGER,
        title TEXT NOT NULL,
        content TEXT,
        outline TEXT,
        word_count INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
        FOREIGN KEY (volume_id) REFERENCES volumes(id) ON DELETE SET NULL
      )
    `);
    
    // 创建更新时间戳触发器
    this.createUpdateTimestampTrigger('chapters');
  }

  /**
   * 创建新章节
   */
  createChapter(chapterData) {
    const sql = `
      INSERT INTO chapters (book_id, volume_id, title, content, outline, word_count)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const result = this.run(sql,
      chapterData.book_id,
      chapterData.volume_id || null,
      chapterData.title,
      chapterData.content || null,
      chapterData.outline || null,
      chapterData.word_count || 0
    );
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取章节列表（按创建时间排序）
   */
  getChaptersByBookId(bookId) {
    return this.all(`
      SELECT * FROM chapters 
      WHERE book_id = ? 
      ORDER BY created_at ASC
    `, bookId);
  }

  /**
   * 根据书籍ID获取章节列表（按ID升序排序）
   */
  getChaptersByBookIdAsc(bookId) {
    return this.all(`
      SELECT * FROM chapters 
      WHERE book_id = ? 
      ORDER BY id ASC
    `, bookId);
  }

  /**
   * 根据分卷ID获取章节列表
   */
  getChaptersByVolumeId(volumeId) {
    return this.all('SELECT * FROM chapters WHERE volume_id = ? ORDER BY id', volumeId);
  }

  /**
   * 根据ID获取章节详情
   */
  getChapter(id) {
    return this.get('SELECT * FROM chapters WHERE id = ?', id);
  }

  /**
   * 更新章节信息
   */
  updateChapter(id, chapterData) {
    const sql = `
      UPDATE chapters 
      SET title = ?, content = ?, outline = ?, word_count = ?
      WHERE id = ?
    `;
    const result = this.run(sql,
      chapterData.title,
      chapterData.content || null,
      chapterData.outline || null,
      chapterData.word_count || 0,
      id
    );
    return result.changes > 0;
  }

  /**
   * 删除章节
   */
  deleteChapter(id) {
    const result = this.run('DELETE FROM chapters WHERE id = ?', id);
    return result.changes > 0;
  }
}

module.exports = ChapterService;