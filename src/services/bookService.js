const DatabaseService = require('./databaseService');

/**
 * 书籍服务类 - 仅处理books表
 */
class BookService extends DatabaseService {
  initDatabase() {
    // 创建书籍表
    this.exec(`
      CREATE TABLE IF NOT EXISTS books (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        cover_image TEXT,
        description TEXT,
        genre TEXT,
        target_word_count INTEGER DEFAULT 0,
        current_progress INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    // 创建更新时间戳触发器
    this.createUpdateTimestampTrigger('books');
  }

  /**
   * 创建新书籍
   */
  createBook(bookData) {
    const sql = `
      INSERT INTO books (name, cover_image, description, genre, target_word_count)
      VALUES (?, ?, ?, ?, ?)
    `;
    const result = this.run(sql,
      bookData.name,
      bookData.cover_image || null,
      bookData.description || null,
      bookData.genre || null,
      bookData.target_word_count || 0
    );
    return result.lastInsertRowid;
  }

  /**
   * 获取所有书籍列表
   */
  getBooks() {
    return this.all('SELECT * FROM books ORDER BY created_at DESC');
  }

  /**
   * 根据ID获取书籍详情
   */
  getBookById(id) {
    return this.get('SELECT * FROM books WHERE id = ?', id);
  }

  /**
   * 更新书籍信息
   */
  updateBook(id, bookData) {
    const sql = `
      UPDATE books 
      SET name = ?, cover_image = ?, description = ?, genre = ?, target_word_count = ?
      WHERE id = ?
    `;
    const result = this.run(sql,
      bookData.name,
      bookData.cover_image || null,
      bookData.description || null,
      bookData.genre || null,
      bookData.target_word_count || 0,
      id
    );
    return result.changes > 0;
  }

  /**
   * 删除书籍
   */
  deleteBook(id) {
    const result = this.run('DELETE FROM books WHERE id = ?', id);
    return result.changes > 0;
  }
}

module.exports = BookService;