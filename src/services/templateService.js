// ============================================================================
// 模板数据库服务
// 提供模板数据的持久化存储和管理功能
// 集成到现有的stardraft.db数据库中
// ============================================================================

const Database = require('better-sqlite3');

/**
 * 模板数据库服务类
 * 负责模板数据的增删改查和持久化存储
 */
class TemplateService {
  constructor() {
    // 使用现有的数据库文件
    this.db = new Database('stardraft.db');
    
    // 初始化模板相关表结构
    this.initDatabase();
  }

  /**
   * 初始化数据库表结构
   */
  initDatabase() {
    // 创建模板表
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

    // 创建更新时间戳触发器
    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS templates_updated_at
      AFTER UPDATE ON templates
      BEGIN
        UPDATE templates SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);
  }

  /**
   * 创建新模板
   * @param {Object} templateData - 模板数据对象
   * @returns {number} 新创建模板的ID
   */
  createTemplate(templateData) {
    const stmt = this.db.prepare(`
      INSERT INTO templates (name, description, content, type, category, is_official)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      templateData.name,
      templateData.description || '',
      templateData.content || '',
      templateData.type || '',
      templateData.category || '',
      templateData.is_official ? 1 : 0
    );
    return result.lastInsertRowid;
  }

  /**
   * 获取所有模板列表
   * @returns {Array} 模板数组
   */
  getTemplates() {
    return this.db.prepare('SELECT * FROM templates ORDER BY created_at DESC').all();
  }

  /**
   * 根据类型获取模板列表
   * @param {string} type - 模板类型
   * @returns {Array} 模板数组
   */
  getTemplatesByType(type) {
    return this.db.prepare('SELECT * FROM templates WHERE type = ? ORDER BY created_at DESC').all(type);
  }

  /**
   * 根据分类获取模板列表
   * @param {string} category - 模板分类
   * @returns {Array} 模板数组
   */
  getTemplatesByCategory(category) {
    return this.db.prepare('SELECT * FROM templates WHERE category = ? ORDER BY created_at DESC').all(category);
  }

  /**
   * 根据ID获取模板详情
   * @param {number} id - 模板ID
   * @returns {Object|null} 模板对象或null
   */
  getTemplateById(id) {
    return this.db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
  }

  /**
   * 更新模板信息
   * @param {number} id - 模板ID
   * @param {Object} templateData - 更新的模板数据
   * @returns {boolean} 更新是否成功
   */
  updateTemplate(id, templateData) {
    // 数据验证和清理
    const cleanData = {
      name: typeof templateData.name === 'string' ? templateData.name : '',
      description: typeof templateData.description === 'string' ? templateData.description : null,
      content: typeof templateData.content === 'string' ? templateData.content : '',
      type: typeof templateData.type === 'string' ? templateData.type : '',
      category: typeof templateData.category === 'string' ? templateData.category : null,
      is_official: typeof templateData.is_official === 'boolean' ? templateData.is_official : false
    };
    
    const stmt = this.db.prepare(`
      UPDATE templates 
      SET name = ?, description = ?, content = ?, type = ?, category = ?, is_official = ?
      WHERE id = ?
    `);
    const result = stmt.run(
      cleanData.name,
      cleanData.description,
      cleanData.content,
      cleanData.type,
      cleanData.category,
      cleanData.is_official ? 1 : 0,
      id
    );
    return result.changes > 0;
  }

  /**
   * 删除模板
   * @param {number} id - 模板ID
   * @returns {boolean} 删除是否成功
   */
  deleteTemplate(id) {
    const stmt = this.db.prepare('DELETE FROM templates WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  /**
   * 搜索模板
   * @param {string} keyword - 搜索关键词
   * @returns {Array} 匹配的模板数组
   */
  searchTemplates(keyword) {
    const searchKeyword = `%${keyword}%`;
    return this.db.prepare(`
      SELECT * FROM templates 
      WHERE name LIKE ? OR description LIKE ? OR content LIKE ?
      ORDER BY created_at DESC
    `).all(searchKeyword, searchKeyword, searchKeyword);
  }

  /**
   * 获取官方模板
   * @returns {Array} 官方模板数组
   */
  getOfficialTemplates() {
    return this.db.prepare('SELECT * FROM templates WHERE is_official = 1 ORDER BY created_at DESC').all();
  }

  /**
   * 批量插入模板
   * @param {Array} templates - 模板数组
   * @returns {Array} 插入成功的ID数组
   */
  batchCreateTemplates(templates) {
    const stmt = this.db.prepare(`
      INSERT INTO templates (name, description, content, type, category, is_official)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    
    const insertedIds = [];
    const transaction = this.db.transaction((templateArray) => {
      for (const template of templateArray) {
        const result = stmt.run(
          template.name,
          template.description || null,
          template.content,
          template.type,
          template.category || null,
          template.is_official || false
        );
        insertedIds.push(result.lastInsertRowid);
      }
    });
    
    transaction(templates);
    return insertedIds;
  }

  /**
   * 关闭数据库连接
   */
  close() {
    this.db.close();
  }
}

// 导出单例实例
const templateService = new TemplateService();

module.exports = {
  templateService: templateService,
  default: TemplateService
};