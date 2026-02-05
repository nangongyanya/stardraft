const DatabaseService = require('./databaseService');

/**
 * 人物服务类
 */
class CharacterService extends DatabaseService {
  initDatabase() {
    // 创建人物表
    this.exec(`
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
    
    // 创建更新时间戳触发器
    this.createUpdateTimestampTrigger('characters');
  }

  /**
   * 创建新人物卡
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
   */
  getCharactersByBookId(bookId) {
    return this.all('SELECT * FROM characters WHERE book_id = ? ORDER BY created_at DESC', bookId);
  }

  /**
   * 根据ID获取人物详情
   */
  getCharacterById(id) {
    return this.get('SELECT * FROM characters WHERE id = ?', id);
  }

  /**
   * 更新人物信息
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
   */
  deleteCharacter(id) {
    const result = this.run('DELETE FROM characters WHERE id = ?', id);
    return result.changes > 0;
  }
}

module.exports = CharacterService;