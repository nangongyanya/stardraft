// ======================================================================
// 数据库管理类
// 负责Stardraft应用的SQLite数据库操作
// 使用 better-sqlite3 实现高性能本地数据存储
// ======================================================================

const Database = require('better-sqlite3');

class DatabaseManager {
  constructor() {
    // 初始化数据库连接
    this.db = new Database('stardraft.db');
    
    // 初始化数据库表结构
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

    // 创建人物卡表 - 存储角色信息
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS characters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        gender TEXT,
        age INTEGER,
        appearance TEXT,
        personality TEXT,
        background TEXT,
        current_situation TEXT,
        relationships TEXT,
        prompt_template TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);

    // 创建故事大纲表 - 存储书籍整体大纲
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL UNIQUE,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);

    // 创建章节大纲表 - 存储章节规划大纲
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS chapter_outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
      )
    `);

    // ------------------------------------------------------------------
    // 自动时间戳更新触发器
    // ------------------------------------------------------------------
    
    // 为所有表创建自动更新updated_at字段的触发器
    const tables = ['books', 'volumes', 'chapters', 'characters', 'outlines', 'chapter_outlines'];
    
    tables.forEach(table => {
      this.db.exec(`
        CREATE TRIGGER IF NOT EXISTS update_${table}_updated_at
        AFTER UPDATE ON ${table}
        FOR EACH ROW BEGIN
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
   * @param {Object} book - 书籍数据对象
   * @returns {number} 新创建书籍的ID
   */
  createBook(book) {
    const stmt = this.db.prepare(`
      INSERT INTO books (name, cover_image, description, genre, target_word_count, current_progress)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      book.name, 
      book.cover_image, 
      book.description, 
      book.genre, 
      book.target_word_count, 
      book.current_progress
    );
    return result.lastInsertRowid;
  }

  /**
   * 获取所有书籍列表
   * @returns {Array} 书籍数组，按更新时间倒序排列
   */
  getBooks() {
    return this.db.prepare('SELECT * FROM books ORDER BY updated_at DESC').all();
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
   * @param {Object} book - 更新的书籍数据
   * @returns {boolean} 更新是否成功
   */
  updateBook(id, book) {
    const fields = [];
    const values = [];
    
    // 动态构建更新字段
    if (book.name !== undefined) {
      fields.push('name = ?');
      values.push(book.name);
    }
    if (book.cover_image !== undefined) {
      fields.push('cover_image = ?');
      values.push(book.cover_image);
    }
    if (book.description !== undefined) {
      fields.push('description = ?');
      values.push(book.description);
    }
    if (book.genre !== undefined) {
      fields.push('genre = ?');
      values.push(book.genre);
    }
    if (book.target_word_count !== undefined) {
      fields.push('target_word_count = ?');
      values.push(book.target_word_count);
    }
    if (book.current_progress !== undefined) {
      fields.push('current_progress = ?');
      values.push(book.current_progress);
    }

    if (fields.length === 0) return false;

    values.push(id); // WHERE条件参数
    
    const sql = `UPDATE books SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    const stmt = this.db.prepare(sql);
    const result = stmt.run(...values);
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
   * @param {Object} volume - 分卷数据对象
   * @returns {number} 新创建分卷的ID
   */
  createVolume(volume) {
    const stmt = this.db.prepare(`
      INSERT INTO volumes (book_id, title, description)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(volume.book_id, volume.title, volume.description);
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
   * @param {Object} volume - 更新的分卷数据
   * @returns {boolean} 更新是否成功
   */
  updateVolume(id, volume) {
    const fields = [];
    const values = [];
    
    if (volume.book_id !== undefined) {
      fields.push('book_id = ?');
      values.push(volume.book_id);
    }
    if (volume.title !== undefined) {
      fields.push('title = ?');
      values.push(volume.title);
    }
    if (volume.description !== undefined) {
      fields.push('description = ?');
      values.push(volume.description);
    }

    if (fields.length === 0) return false;

    values.push(id);
    
    const sql = `UPDATE volumes SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    const stmt = this.db.prepare(sql);
    const result = stmt.run(...values);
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
   * @param {Object} chapter - 章节数据对象
   * @returns {number} 新创建章节的ID
   */
  createChapter(chapter) {
    // 计算字数（简单计算，包含中英文）
    const wordCount = chapter.content ? chapter.content.length : 0;
    
    const stmt = this.db.prepare(`
      INSERT INTO chapters (book_id, volume_id, title, content, outline, word_count)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      chapter.book_id, 
      chapter.volume_id, 
      chapter.title, 
      chapter.content, 
      chapter.outline,
      wordCount
    );
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取章节列表（倒序）
   * @param {number} bookId - 书籍ID
   * @returns {Array} 章节数组
   */
  getChaptersByBookId(bookId) {
    return this.db.prepare(`
      SELECT * FROM chapters 
      WHERE book_id = ? 
      ORDER BY id DESC
    `).all(bookId);
  }

  /**
   * 根据书籍ID获取章节列表（正序）
   * @param {number} bookId - 书籍ID
   * @returns {Array} 章节数组
   */
  getChaptersByBookIdAsc(bookId) {
    return this.db.prepare(`
      SELECT * FROM chapters 
      WHERE book_id = ? 
      ORDER BY id
    `).all(bookId);
  }

  /**
   * 根据分卷ID获取章节列表
   * @param {number} volumeId - 分卷ID
   * @returns {Array} 章节数组
   */
  getChaptersByVolumeId(volumeId) {
    return this.db.prepare(`
      SELECT * FROM chapters 
      WHERE volume_id = ? 
      ORDER BY id DESC
    `).all(volumeId);
  }

  /**
   * 更新章节信息
   * @param {number} id - 章节ID
   * @param {Object} chapter - 更新的章节数据
   * @returns {boolean} 更新是否成功
   */
  updateChapter(id, chapter) {
    const fields = [];
    const values = [];
    
    if (chapter.book_id !== undefined) {
      fields.push('book_id = ?');
      values.push(chapter.book_id);
    }
    if (chapter.volume_id !== undefined) {
      fields.push('volume_id = ?');
      values.push(chapter.volume_id);
    }
    if (chapter.title !== undefined) {
      fields.push('title = ?');
      values.push(chapter.title);
    }
    if (chapter.content !== undefined) {
      fields.push('content = ?');
      values.push(chapter.content);
      // 同时更新字数统计
      fields.push('word_count = ?');
      const wordCount = chapter.content ? chapter.content.length : 0;
      values.push(wordCount);
    }
    if (chapter.outline !== undefined) {
      fields.push('outline = ?');
      values.push(chapter.outline);
    }

    if (fields.length === 0) return false;

    values.push(id);
    
    const sql = `UPDATE chapters SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    const stmt = this.db.prepare(sql);
    const result = stmt.run(...values);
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
   * @param {Object} character - 人物数据对象
   * @returns {number} 新创建人物的ID
   */
  createCharacter(character) {
    const stmt = this.db.prepare(`
      INSERT INTO characters (book_id, name, gender, age, appearance, personality, 
                             background, current_situation, relationships, prompt_template)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      character.book_id, 
      character.name, 
      character.gender, 
      character.age, 
      character.appearance, 
      character.personality,
      character.background, 
      character.current_situation,
      character.relationships, 
      character.prompt_template
    );
    return result.lastInsertRowid;
  }

  /**
   * 根据书籍ID获取人物列表
   * @param {number} bookId - 书籍ID
   * @returns {Array} 人物数组
   */
  getCharactersByBookId(bookId) {
    return this.db.prepare('SELECT * FROM characters WHERE book_id = ? ORDER BY id').all(bookId);
  }

  /**
   * 更新人物信息
   * @param {number} id - 人物ID
   * @param {Object} character - 更新的人物数据
   * @returns {boolean} 更新是否成功
   */
  updateCharacter(id, character) {
    const fields = [];
    const values = [];
    
    if (character.book_id !== undefined) {
      fields.push('book_id = ?');
      values.push(character.book_id);
    }
    if (character.name !== undefined) {
      fields.push('name = ?');
      values.push(character.name);
    }
    if (character.gender !== undefined) {
      fields.push('gender = ?');
      values.push(character.gender);
    }
    if (character.age !== undefined) {
      fields.push('age = ?');
      values.push(character.age);
    }
    if (character.appearance !== undefined) {
      fields.push('appearance = ?');
      values.push(character.appearance);
    }
    if (character.personality !== undefined) {
      fields.push('personality = ?');
      values.push(character.personality);
    }
    if (character.background !== undefined) {
      fields.push('background = ?');
      values.push(character.background);
    }
    if (character.current_situation !== undefined) {
      fields.push('current_situation = ?');
      values.push(character.current_situation);
    }
    if (character.relationships !== undefined) {
      fields.push('relationships = ?');
      values.push(character.relationships);
    }
    if (character.prompt_template !== undefined) {
      fields.push('prompt_template = ?');
      values.push(character.prompt_template);
    }

    if (fields.length === 0) return false;

    values.push(id);
    
    const sql = `UPDATE characters SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    const stmt = this.db.prepare(sql);
    const result = stmt.run(...values);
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
   * 创建或更新故事大纲
   * @param {number} bookId - 书籍ID
   * @param {string} content - 大纲内容
   * @returns {number} 大纲ID
   */
  createOutline(bookId, content) {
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
      return result.lastInsertRowid;
    }
    return this.getOutlineByBookId(bookId).id;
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

// 导出数据库管理类
module.exports = DatabaseManager;