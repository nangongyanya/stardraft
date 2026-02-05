const DatabaseService = require('./databaseService');

/**
 * 分卷服务类
 */
class VolumeService extends DatabaseService {
  initDatabase() {
    // 创建分卷表
    this.exec(`
      CREATE TABLE IF NOT EXISTS volumes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);
    
    // 创建更新时间戳触发器
    this.createUpdateTimestampTrigger('volumes');
  }

  /**
   * 创建新分卷
   */
  createVolume(volumeData) {
    const sql = `
      INSERT INTO volumes (book_id, title, description)
      VALUES (?, ?, ?)
    `;
    const result = this.run(sql,
      volumeData.book_id,
      volumeData.title,
      volumeData.description || null
    );
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取分卷列表
   */
  getVolumesByBookId(bookId) {
    return this.all('SELECT * FROM volumes WHERE book_id = ? ORDER BY id', bookId);
  }

  /**
   * 更新分卷信息
   */
  updateVolume(id, volumeData) {
    const sql = `
      UPDATE volumes 
      SET title = ?, description = ?
      WHERE id = ?
    `;
    const result = this.run(sql,
      volumeData.title,
      volumeData.description || null,
      id
    );
    return result.changes > 0;
  }

  /**
   * 删除分卷
   */
  deleteVolume(id) {
    const result = this.run('DELETE FROM volumes WHERE id = ?', id);
    return result.changes > 0;
  }
}

module.exports = VolumeService;