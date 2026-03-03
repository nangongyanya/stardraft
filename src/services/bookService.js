// ======================================================================
// 数据库管理类
// 负责Stardraft应用的SQLite数据库操作
// 使用 better-sqlite3 实现高性能本地数据存储
// ======================================================================

const Database = require('better-sqlite3');

class BookService {
  constructor() {
    // 使用现有的数据库文件
    this.db = new Database('stardraft.db');
    
    // 初始化模板相关表结构
    this.initDatabase();
  }

  // ====================================================================
  // 数据库初始化
  // ====================================================================
  
  /**
   * 初始化数据库表结构和触发器
   * 创建所有必要的数据表和自动更新时间戳的触发器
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

    // 创建模板表 - 存储AI模板
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        content TEXT NOT NULL,
        type TEXT NOT NULL,
        category TEXT,
        is_official BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // ------------------------------------------------------------------
    // 触发器创建 - 自动更新时间戳
    // ------------------------------------------------------------------
    
    // 为所有表创建更新时间戳触发器
    const tables = ['books', 'volumes', 'chapters', 'characters', 'outlines', 'chapter_outlines', 'templates'];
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
    const stmt = this.db.prepare(`
      INSERT INTO books (name, cover_image, description, genre, target_word_count)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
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
    return this.db.prepare('SELECT * FROM books ORDER BY created_at DESC').all();
  }

  /**
   * 根据ID获取书籍详情
   * @param {number} id - 书籍ID
   * @returns {Object|null} 书籍对象或null
   */
  getBookById(id) {
    return this.db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  }

  /**
   * 更新书籍信息
   * @param {number} id - 书籍ID
   * @param {Object} bookData - 更新的书籍数据
   * @returns {boolean} 更新是否成功
   */
  updateBook(id, bookData) {
    const stmt = this.db.prepare(`
      UPDATE books 
      SET name = ?, cover_image = ?, description = ?, genre = ?, target_word_count = ?
      WHERE id = ?
    `);
    const result = stmt.run(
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
    const stmt = this.db.prepare('DELETE FROM books WHERE id = ?');
    const result = stmt.run(id);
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
    const stmt = this.db.prepare(`
      INSERT INTO volumes (book_id, title, description)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(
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
    return this.db.prepare('SELECT * FROM volumes WHERE book_id = ? ORDER BY id').all(bookId);
  }

  /**
   * 更新分卷信息
   * @param {number} id - 分卷ID
   * @param {Object} volumeData - 更新的分卷数据
   * @returns {boolean} 更新是否成功
   */
  updateVolume(id, volumeData) {
    const stmt = this.db.prepare(`
      UPDATE volumes 
      SET title = ?, description = ?
      WHERE id = ?
    `);
    const result = stmt.run(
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
    const stmt = this.db.prepare('DELETE FROM volumes WHERE id = ?');
    const result = stmt.run(id);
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
    const stmt = this.db.prepare(`
      INSERT INTO chapters (book_id, volume_id, title, content, outline, word_count)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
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
    return this.db.prepare(`
      SELECT * FROM chapters 
      WHERE book_id = ? 
      ORDER BY created_at ASC
    `).all(bookId);
  }

  /**
   * 根据书籍ID获取章节列表（按ID升序排序）
   * @param {number} bookId - 书籍ID
   * @returns {Array} 章节数组
   */
  getChaptersByBookIdAsc(bookId) {
    return this.db.prepare(`
      SELECT * FROM chapters 
      WHERE book_id = ? 
      ORDER BY id ASC
    `).all(bookId);
  }

  /**
   * 根据分卷ID获取章节列表
   * @param {number} volumeId - 分卷ID
   * @returns {Array} 章节数组
   */
  getChaptersByVolumeId(volumeId) {
    return this.db.prepare('SELECT * FROM chapters WHERE volume_id = ? ORDER BY id').all(volumeId);
  }

  /**
   * 根据ID获取章节详情
   * @param {number} id - 章节ID
   * @returns {Object|null} 章节对象或null
   */
  getChapter(id) {
    return this.db.prepare('SELECT * FROM chapters WHERE id = ?').get(id);
  }

  /**
   * 更新章节信息
   * @param {number} id - 章节ID
   * @param {Object} chapterData - 更新的章节数据
   * @returns {boolean} 更新是否成功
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
    
    const stmt = this.db.prepare(`UPDATE chapters SET ${updates.join(', ')} WHERE id = ?`);
    params.push(id);
    
    const result = stmt.run(...params);
    return result.changes > 0;
  }

  /**
   * 删除章节
   * @param {number} id - 章节ID
   * @returns {boolean} 删除是否成功
   */
  deleteChapter(id) {
    const stmt = this.db.prepare('DELETE FROM chapters WHERE id = ?');
    const result = stmt.run(id);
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
    const stmt = this.db.prepare(`
      INSERT INTO characters (book_id, name, gender, age, appearance, personality, background, relationships, current_situation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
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
    return this.db.prepare('SELECT * FROM characters WHERE book_id = ? ORDER BY created_at DESC').all(bookId);
  }

  /**
   * 根据ID获取人物详情
   * @param {number} id - 人物ID
   * @returns {Object|null} 人物对象或null
   */
  getCharacterById(id) {
    return this.db.prepare('SELECT * FROM characters WHERE id = ?').get(id);
  }

  /**
   * 更新人物信息
   * @param {number} id - 人物ID
   * @param {Object} characterData - 更新的人物数据
   * @returns {boolean} 更新是否成功
   */
  updateCharacter(id, characterData) {
    const stmt = this.db.prepare(`
      UPDATE characters 
      SET name = ?, gender = ?, age = ?, appearance = ?, personality = ?, background = ?, relationships = ?, current_situation = ?
      WHERE id = ?
    `);
    const result = stmt.run(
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
    const stmt = this.db.prepare('DELETE FROM characters WHERE id = ?');
    const result = stmt.run(id);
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
    const stmt = this.db.prepare(`
      INSERT INTO outlines (book_id, content)
      VALUES (?, ?)
    `);
    const result = stmt.run(bookId, content);
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取故事大纲
   * @param {number} bookId - 书籍ID
   * @returns {Object|null} 大纲对象或null
   */
  getOutlineByBookId(bookId) {
    return this.db.prepare('SELECT * FROM outlines WHERE book_id = ?').get(bookId);
  }

  /**
   * 更新故事大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   * @returns {boolean} 更新是否成功
   */
  updateOutline(bookId, content) {
    // 先尝试更新，如果不存在则插入
    const updateStmt = this.db.prepare(`
      UPDATE outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE book_id = ?
    `);
    const updateResult = updateStmt.run(content, bookId);
    
    if (updateResult.changes === 0) {
      // 如果更新没有影响任何行，则插入新记录
      const insertStmt = this.db.prepare(`
        INSERT INTO outlines (book_id, content)
        VALUES (?, ?)
      `);
      const result = insertStmt.run(bookId, content);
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
    const stmt = this.db.prepare(`
      INSERT INTO chapter_outlines (book_id, content)
      VALUES (?, ?)
    `);
    const result = stmt.run(bookId, content);
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取章节大纲
   * @param {number} bookId - 书籍ID
   * @returns {Object|null} 章节大纲对象或null
   */
  getChapterOutlineByBookId(bookId) {
    return this.db.prepare('SELECT * FROM chapter_outlines WHERE book_id = ?').get(bookId);
  }

  /**
   * 更新章节大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   * @returns {boolean} 更新是否成功
   */
  updateChapterOutline(bookId, content) {
    // 先尝试更新，如果不存在则插入
    const updateStmt = this.db.prepare(`
      UPDATE chapter_outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE book_id = ?
    `);
    const updateResult = updateStmt.run(content, bookId);
    
    if (updateResult.changes === 0) {
      // 如果更新没有影响任何行，则插入新记录
      const insertStmt = this.db.prepare(`
        INSERT INTO chapter_outlines (book_id, content)
        VALUES (?, ?)
      `);
      const result = insertStmt.run(bookId, content);
      return result.changes > 0;
    }
    return updateResult.changes > 0;
  }
}

module.exports = BookService;
