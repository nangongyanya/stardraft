// ======================================================================
// 书籍数据库服务
// 负责Stardraft应用的书籍相关数据管理
// 使用 better-sqlite3 实现高性能本地数据存储
// ======================================================================

const Database = require('better-sqlite3');

/**
 * 数据库基类
 * 提供通用的数据库操作方法和错误处理
 */
class DatabaseService {
  constructor(dbPath = 'stardraft.db') {
    this.db = new Database(dbPath);
    this.initDatabase();
  }

  /**
   * 初始化数据库表结构和触发器
   */
  initDatabase() {
    // 子类需要实现具体的表结构初始化
    throw new Error('initDatabase method must be implemented by subclass');
  }

  /**
   * 执行查询并返回单个结果
   * @param {string} sql - SQL查询语句
   * @param {...any} params - 查询参数
   * @returns {Object|null} 查询结果或null
   */
  get(sql, ...params) {
    try {
      return this.db.prepare(sql).get(...params);
    } catch (error) {
      console.error('Database GET error:', error);
      throw new Error(`数据库查询失败: ${error.message}`);
    }
  }

  /**
   * 执行查询并返回所有结果
   * @param {string} sql - SQL查询语句
   * @param {...any} params - 查询参数
   * @returns {Array} 查询结果数组
   */
  all(sql, ...params) {
    try {
      return this.db.prepare(sql).all(...params);
    } catch (error) {
      console.error('Database ALL error:', error);
      throw new Error(`数据库查询失败: ${error.message}`);
    }
  }

  /**
   * 执行插入/更新/删除操作
   * @param {string} sql - SQL操作语句
   * @param {...any} params - 操作参数
   * @returns {Object} 操作结果
   */
  run(sql, ...params) {
    try {
      return this.db.prepare(sql).run(...params);
    } catch (error) {
      console.error('Database RUN error:', error);
      throw new Error(`数据库操作失败: ${error.message}`);
    }
  }

  /**
   * 执行事务操作
   * @param {Function} callback - 事务回调函数
   * @returns {*} 事务执行结果
   */
  transaction(callback) {
    try {
      return this.db.transaction(callback)();
    } catch (error) {
      console.error('Database TRANSACTION error:', error);
      throw new Error(`数据库事务失败: ${error.message}`);
    }
  }

  /**
   * 关闭数据库连接
   */
  close() {
    if (this.db) {
      this.db.close();
    }
  }
}

/**
 * 书籍数据库服务类
 * 负责书籍、分卷、章节、人物等相关数据的增删改查操作
 */
class BookService extends DatabaseService {
  /**
   * 初始化书籍相关的数据库表结构
   */
  initDatabase() {
    // ------------------------------------------------------------------
    // 核心数据表创建
    // ------------------------------------------------------------------
    
    // 创建书籍表 - 存储书籍基本信息
    this.db.exec(`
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

    // 创建分卷表 - 存储书籍分卷信息
    this.db.exec(`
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

    // 创建章节表 - 存储章节内容和相关信息
    this.db.exec(`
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

    // 创建人物表 - 存储人物卡片信息
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS characters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        gender TEXT,
        age TEXT,
        appearance TEXT,
        personality TEXT,
        background TEXT,
        relationships TEXT,
        current_situation TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);

    // 创建故事大纲表 - 存储整体故事大纲
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL UNIQUE,
        content TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);

    // 创建章节大纲表 - 存储全局章节规划
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS chapter_outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL UNIQUE,
        content TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);

    // ------------------------------------------------------------------
    // 触发器创建 - 自动更新时间戳
    // ------------------------------------------------------------------
    
    // 为所有表创建更新时间戳触发器
    const tables = ['books', 'volumes', 'chapters', 'characters', 'outlines', 'chapter_outlines'];
    tables.forEach(table => {
      this.db.exec(`
        CREATE TRIGGER IF NOT EXISTS ${table}_updated_at
        AFTER UPDATE ON ${table}
        BEGIN
          UPDATE ${table} SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
        END
      `);
    });
  }

  // ====================================================================
  // 书籍管理相关操作
  // ====================================================================
  
  /**
   * 创建新书籍
   * @param {Object} bookData - 书籍数据对象
   * @returns {number} 新创建书籍的ID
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
   * @returns {Array} 书籍数组
   */
  getBooks() {
    return this.all('SELECT * FROM books ORDER BY created_at DESC');
  }

  /**
   * 根据ID获取书籍详情
   * @param {number} id - 书籍ID
   * @returns {Object|null} 书籍对象或null
   */
  getBookById(id) {
    return this.get('SELECT * FROM books WHERE id = ?', id);
  }

  /**
   * 更新书籍信息
   * @param {number} id - 书籍ID
   * @param {Object} bookData - 更新的书籍数据
   * @returns {boolean} 更新是否成功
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
   * @param {number} id - 书籍ID
   * @returns {boolean} 删除是否成功
   */
  deleteBook(id) {
    const result = this.run('DELETE FROM books WHERE id = ?', id);
    return result.changes > 0;
  }

  // ====================================================================
  // 分卷管理相关操作
  // ====================================================================
  
  /**
   * 创建新分卷
   * @param {Object} volumeData - 分卷数据对象
   * @returns {number} 新创建分卷的ID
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
   * @param {number} bookId - 书籍ID
   * @returns {Array} 分卷数组
   */
  getVolumesByBookId(bookId) {
    return this.all('SELECT * FROM volumes WHERE book_id = ? ORDER BY id', bookId);
  }

  /**
   * 更新分卷信息
   * @param {number} id - 分卷ID
   * @param {Object} volumeData - 更新的分卷数据
   * @returns {boolean} 更新是否成功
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
   * @param {number} id - 分卷ID
   * @returns {boolean} 删除是否成功
   */
  deleteVolume(id) {
    const result = this.run('DELETE FROM volumes WHERE id = ?', id);
    return result.changes > 0;
  }

  // ====================================================================
  // 章节管理相关操作
  // ====================================================================
  
  /**
   * 创建新章节
   * @param {Object} chapterData - 章节数据对象
   * @returns {number} 新创建章节的ID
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
   * @param {number} bookId - 书籍ID
   * @returns {Array} 章节数组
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
   * @param {number} bookId - 书籍ID
   * @returns {Array} 章节数组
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
   * @param {number} volumeId - 分卷ID
   * @returns {Array} 章节数组
   */
  getChaptersByVolumeId(volumeId) {
    return this.all('SELECT * FROM chapters WHERE volume_id = ? ORDER BY id', volumeId);
  }

  /**
   * 根据ID获取章节详情
   * @param {number} id - 章节ID
   * @returns {Object|null} 章节对象或null
   */
  getChapter(id) {
    return this.get('SELECT * FROM chapters WHERE id = ?', id);
  }

  /**
   * 更新章节信息
   * @param {number} id - 章节ID
   * @param {Object} chapterData - 更新的章节数据
   * @returns {boolean} 更新是否成功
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
   * @param {number} id - 章节ID
   * @returns {boolean} 删除是否成功
   */
  deleteChapter(id) {
    const result = this.run('DELETE FROM chapters WHERE id = ?', id);
    return result.changes > 0;
  }

  // ====================================================================
  // 人物卡管理相关操作
  // ====================================================================
  
  /**
   * 创建新人物卡
   * @param {Object} characterData - 人物数据对象
   * @returns {number} 新创建人物的ID
   */
  createCharacter(characterData) {
    const sql = `
      INSERT INTO characters (book_id, name, gender, age, appearance, personality, background, relationships, current_situation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const result = this.run(sql,
      characterData.book_id,
      characterData.name,
      characterData.gender || null,
      characterData.age || null,
      characterData.appearance || null,
      characterData.personality || null,
      characterData.background || null,
      characterData.relationships || null,
      characterData.current_situation || null
    );
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取人物列表
   * @param {number} bookId - 书籍ID
   * @returns {Array} 人物数组
   */
  getCharactersByBookId(bookId) {
    return this.all('SELECT * FROM characters WHERE book_id = ? ORDER BY created_at DESC', bookId);
  }

  /**
   * 根据ID获取人物详情
   * @param {number} id - 人物ID
   * @returns {Object|null} 人物对象或null
   */
  getCharacterById(id) {
    return this.get('SELECT * FROM characters WHERE id = ?', id);
  }

  /**
   * 更新人物信息
   * @param {number} id - 人物ID
   * @param {Object} characterData - 更新的人物数据
   * @returns {boolean} 更新是否成功
   */
  updateCharacter(id, characterData) {
    const sql = `
      UPDATE characters 
      SET name = ?, gender = ?, age = ?, appearance = ?, personality = ?, background = ?, relationships = ?, current_situation = ?
      WHERE id = ?
    `;
    const result = this.run(sql,
      characterData.name,
      characterData.gender || null,
      characterData.age || null,
      characterData.appearance || null,
      characterData.personality || null,
      characterData.background || null,
      characterData.relationships || null,
      characterData.current_situation || null,
      id
    );
    return result.changes > 0;
  }

  /**
   * 删除人物
   * @param {number} id - 人物ID
   * @returns {boolean} 删除是否成功
   */
  deleteCharacter(id) {
    const result = this.run('DELETE FROM characters WHERE id = ?', id);
    return result.changes > 0;
  }

  // ====================================================================
  // 故事大纲管理相关操作
  // ====================================================================
  
  /**
   * 创建故事大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   * @returns {number} 大纲ID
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
   * @param {number} bookId - 书籍ID
   * @returns {Object|null} 大纲对象或null
   */
  getOutlineByBookId(bookId) {
    return this.get('SELECT * FROM outlines WHERE book_id = ?', bookId);
  }

  /**
   * 更新故事大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   * @returns {boolean} 更新是否成功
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

  // ====================================================================
  // 章节大纲管理相关操作
  // ====================================================================
  
  /**
   * 创建章节大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   * @returns {number} 大纲ID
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
   * @param {number} bookId - 书籍ID
   * @returns {Object|null} 章节大纲对象或null
   */
  getChapterOutlineByBookId(bookId) {
    return this.get('SELECT * FROM chapter_outlines WHERE book_id = ?', bookId);
  }

  /**
   * 更新章节大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   * @returns {boolean} 更新是否成功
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
   * @param {number} bookId - 书籍ID
   * @returns {Array} 章节大纲数组
   */
  getAllChapterOutlinesByBookId(bookId) {
    return this.all('SELECT * FROM chapter_outlines WHERE book_id = ?', bookId);
  }
}

// 导出单例实例
const bookService = new BookService();

module.exports = {
  bookService: bookService,
  default: BookService
};