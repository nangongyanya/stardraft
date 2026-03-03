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
   * 根据书籍ID 获取章节列表（按创建时间倒序排序）
   */
  getChaptersByBookId(bookId) {
    return this.all(`
      SELECT * FROM chapters 
      WHERE book_id = ? 
      ORDER BY created_at DESC, id DESC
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
   * 根据分卷 ID 获取章节列表（按创建时间倒序、ID 倒序排序）
   */
  getChaptersByVolumeId(volumeId) {
    return this.all('SELECT * FROM chapters WHERE volume_id = ? ORDER BY created_at DESC, id DESC', volumeId);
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
    // 动态构建 SQL 语句，只更新提供的字段
    const updates = [];
    const params = [];
    
    if (chapterData.title !== undefined && chapterData.title !== null) {
      updates.push('title = ?');
      params.push(chapterData.title);
    }
    
    if (chapterData.content !== undefined) {
      updates.push('content = ?');
      params.push(chapterData.content || null);
    }
    
    if (chapterData.outline !== undefined) {
      updates.push('outline = ?');
      params.push(chapterData.outline || null);
    }
    
    if (chapterData.word_count !== undefined) {
      updates.push('word_count = ?');
      params.push(chapterData.word_count || 0);
    }
    
    if (chapterData.volume_id !== undefined) {
      updates.push('volume_id = ?');
      params.push(chapterData.volume_id || null);
    }
    
    // 如果没有提供任何要更新的字段，直接返回
    if (updates.length === 0) {
      return false;
    }
    
    const sql = `UPDATE chapters SET ${updates.join(', ')} WHERE id = ?`;
    params.push(id);
    
    const result = this.run(sql, ...params);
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