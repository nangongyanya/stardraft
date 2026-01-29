const Database = require('better-sqlite3');

class DatabaseManager {
  constructor() {
    this.db = new Database('stardraft.db');

    this.initDatabase();
  }

  initDatabase() {
    // 创建项目表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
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

    // 创建分卷表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS volumes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `);

    // 创建章节表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS chapters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        volume_id INTEGER,
        title TEXT NOT NULL,
        content TEXT,
        outline TEXT,
        word_count INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (volume_id) REFERENCES volumes(id) ON DELETE SET NULL
      )
    `);

    // 创建人物卡表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS characters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        gender TEXT,
        age INTEGER,
        appearance TEXT,
        personality TEXT,
        background TEXT,
        relationships TEXT,  -- JSON string
        prompt_template TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `);

    // 创建全局大纲表 - 添加UNIQUE约束
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL UNIQUE,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `);

    // 创建章节细纲表 - 添加UNIQUE约束
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS chapter_outlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        chapter_id INTEGER NOT NULL UNIQUE,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE
      )
    `);

    // 创建触发器，用于自动更新updated_at字段
    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS update_projects_updated_at
      AFTER UPDATE ON projects
      FOR EACH ROW BEGIN
        UPDATE projects SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);

    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS update_volumes_updated_at
      AFTER UPDATE ON volumes
      FOR EACH ROW BEGIN
        UPDATE volumes SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);

    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS update_chapters_updated_at
      AFTER UPDATE ON chapters
      FOR EACH ROW BEGIN
        UPDATE chapters SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);

    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS update_characters_updated_at
      AFTER UPDATE ON characters
      FOR EACH ROW BEGIN
        UPDATE characters SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);

    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS update_outlines_updated_at
      AFTER UPDATE ON outlines
      FOR EACH ROW BEGIN
        UPDATE outlines SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);

    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS update_chapter_outlines_updated_at
      AFTER UPDATE ON chapter_outlines
      FOR EACH ROW BEGIN
        UPDATE chapter_outlines SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);
  }

  // 项目相关操作
  createProject(project) {
    const stmt = this.db.prepare(`
      INSERT INTO projects (name, cover_image, description, genre, target_word_count, current_progress)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      project.name, 
      project.cover_image, 
      project.description, 
      project.genre, 
      project.target_word_count, 
      project.current_progress
    );
    return result.lastInsertRowid;
  }

  getProjects() {
    return this.db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all();
  }

  getProjectById(id) {
    return this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  }

  updateProject(id, project) {
    const fields = [];
    const values = [];
    
    if (project.name !== undefined) {
      fields.push('name = ?');
      values.push(project.name);
    }
    if (project.cover_image !== undefined) {
      fields.push('cover_image = ?');
      values.push(project.cover_image);
    }
    if (project.description !== undefined) {
      fields.push('description = ?');
      values.push(project.description);
    }
    if (project.genre !== undefined) {
      fields.push('genre = ?');
      values.push(project.genre);
    }
    if (project.target_word_count !== undefined) {
      fields.push('target_word_count = ?');
      values.push(project.target_word_count);
    }
    if (project.current_progress !== undefined) {
      fields.push('current_progress = ?');
      values.push(project.current_progress);
    }

    if (fields.length === 0) return false;

    values.push(id); // for WHERE clause
    
    const sql = `UPDATE projects SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    const stmt = this.db.prepare(sql);
    const result = stmt.run(...values);
    return result.changes > 0;
  }

  deleteProject(id) {
    const stmt = this.db.prepare('DELETE FROM projects WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  // 分卷相关操作
  createVolume(volume) {
    const stmt = this.db.prepare(`
      INSERT INTO volumes (project_id, title, description)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(volume.project_id, volume.title, volume.description);
    return result.lastInsertRowid;
  }

  getVolumesByProjectId(projectId) {
    return this.db.prepare('SELECT * FROM volumes WHERE project_id = ? ORDER BY id').all(projectId);
  }

  updateVolume(id, volume) {
    const fields = [];
    const values = [];
    
    if (volume.project_id !== undefined) {
      fields.push('project_id = ?');
      values.push(volume.project_id);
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

  deleteVolume(id) {
    const stmt = this.db.prepare('DELETE FROM volumes WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  // 章节相关操作
  createChapter(chapter) {
    const stmt = this.db.prepare(`
      INSERT INTO chapters (project_id, volume_id, title, content, outline)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      chapter.project_id, 
      chapter.volume_id, 
      chapter.title, 
      chapter.content, 
      chapter.outline
    );
    return result.lastInsertRowid;
  }

  getChaptersByProjectId(projectId) {
    return this.db.prepare(`
      SELECT * FROM chapters 
      WHERE project_id = ? 
      ORDER BY id
    `).all(projectId);
  }

  getChaptersByVolumeId(volumeId) {
    return this.db.prepare(`
      SELECT * FROM chapters 
      WHERE volume_id = ? 
      ORDER BY id
    `).all(volumeId);
  }

  updateChapter(id, chapter) {
    const fields = [];
    const values = [];
    
    if (chapter.project_id !== undefined) {
      fields.push('project_id = ?');
      values.push(chapter.project_id);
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

  deleteChapter(id) {
    const stmt = this.db.prepare('DELETE FROM chapters WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  // 人物卡相关操作
  createCharacter(character) {
    const stmt = this.db.prepare(`
      INSERT INTO characters (project_id, name, gender, age, appearance, personality, 
                             background, relationships, prompt_template)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      character.project_id, 
      character.name, 
      character.gender, 
      character.age, 
      character.appearance, 
      character.personality,
      character.background, 
      character.relationships, 
      character.prompt_template
    );
    return result.lastInsertRowid;
  }

  getCharactersByProjectId(projectId) {
    return this.db.prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY id').all(projectId);
  }

  updateCharacter(id, character) {
    const fields = [];
    const values = [];
    
    if (character.project_id !== undefined) {
      fields.push('project_id = ?');
      values.push(character.project_id);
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

  deleteCharacter(id) {
    const stmt = this.db.prepare('DELETE FROM characters WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  // 全局大纲相关操作
  createOutline(projectId, content) {
    // 先尝试更新，如果不存在则插入
    const updateStmt = this.db.prepare(`
      UPDATE outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ?
    `);
    const updateResult = updateStmt.run(content, projectId);
    
    if (updateResult.changes === 0) {
      // 如果更新没有影响任何行，则插入新记录
      const insertStmt = this.db.prepare(`
        INSERT INTO outlines (project_id, content)
        VALUES (?, ?)
      `);
      const result = insertStmt.run(projectId, content);
      return result.lastInsertRowid;
    }
    return this.getOutlineByProjectId(projectId).id;
  }

  getOutlineByProjectId(projectId) {
    return this.db.prepare('SELECT * FROM outlines WHERE project_id = ?').get(projectId);
  }

  updateOutline(projectId, content) {
    // 先尝试更新，如果不存在则插入
    const updateStmt = this.db.prepare(`
      UPDATE outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ?
    `);
    const updateResult = updateStmt.run(content, projectId);
    
    if (updateResult.changes === 0) {
      // 如果更新没有影响任何行，则插入新记录
      const insertStmt = this.db.prepare(`
        INSERT INTO outlines (project_id, content)
        VALUES (?, ?)
      `);
      const result = insertStmt.run(projectId, content);
      return result.changes > 0;
    }
    return updateResult.changes > 0;
  }

  // 章节细纲相关操作
  createChapterOutline(projectId, chapterId, content) {
    // 先尝试更新，如果不存在则插入
    const updateStmt = this.db.prepare(`
      UPDATE chapter_outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE chapter_id = ?
    `);
    const updateResult = updateStmt.run(content, chapterId);
    
    if (updateResult.changes === 0) {
      // 如果更新没有影响任何行，则插入新记录
      const insertStmt = this.db.prepare(`
        INSERT INTO chapter_outlines (project_id, chapter_id, content)
        VALUES (?, ?, ?)
      `);
      const result = insertStmt.run(projectId, chapterId, content);
      return result.lastInsertRowid;
    }
    return this.getChapterOutlineByChapterId(chapterId).id;
  }

  getChapterOutlineByChapterId(chapterId) {
    return this.db.prepare('SELECT * FROM chapter_outlines WHERE chapter_id = ?').get(chapterId);
  }

  updateChapterOutline(chapterId, content) {
    // 先查询章节对应的项目ID
    const chapterInfo = this.db.prepare('SELECT project_id FROM chapters WHERE id = ?').get(chapterId);
    
    if (!chapterInfo) {
      throw new Error(`Chapter with id ${chapterId} does not exist`);
    }
    
    // 尝试更新现有记录
    const updateStmt = this.db.prepare(`
      UPDATE chapter_outlines SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE chapter_id = ?
    `);
    const updateResult = updateStmt.run(content, chapterId);
    
    if (updateResult.changes === 0) {
      // 如果没有更新任何记录，说明该章节的大纲记录不存在，需要插入
      const insertStmt = this.db.prepare(`
        INSERT INTO chapter_outlines (project_id, chapter_id, content)
        VALUES (?, ?, ?)
      `);
      const result = insertStmt.run(chapterInfo.project_id, chapterId, content);
      return result.changes > 0;
    }
    return updateResult.changes > 0;
  }
}

module.exports = DatabaseManager;