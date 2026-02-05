// ============================================================================
// 模板数据库服务
// 继承DatabaseService基类
// ============================================================================

const DatabaseService = require('./databaseService');

/**
 * 模板数据库服务类
 * 负责模板数据的增删改查和持久化存储
 */
class TemplateService extends DatabaseService {
  /**
   * 初始化数据库表结构
   */
  initDatabase() {
    // 创建模板表（包含所有必要字段）
    this.exec(`
      CREATE TABLE IF NOT EXISTS templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        content TEXT NOT NULL,
        type TEXT NOT NULL,
        category TEXT,
        tags TEXT,
        default_params TEXT,
        is_official BOOLEAN DEFAULT FALSE,
        is_applied BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 检查并添加缺失的列
    this.addMissingColumns();

    // 创建更新时间戳触发器
    this.createUpdateTimestampTrigger('templates');
  }

  /**
   * 检查并添加缺失的数据库列
   * @private
   */
  addMissingColumns() {
    try {
      // 获取表信息
      const tableInfo = this.db.prepare("PRAGMA table_info(templates)").all();
      const existingColumns = tableInfo.map(col => col.name);
      
      // 需要确保存在的列
      const requiredColumns = [
        { name: 'category', sql: 'ALTER TABLE templates ADD COLUMN category TEXT' },
        { name: 'tags', sql: 'ALTER TABLE templates ADD COLUMN tags TEXT' },
        { name: 'default_params', sql: 'ALTER TABLE templates ADD COLUMN default_params TEXT' },
        { name: 'is_applied', sql: 'ALTER TABLE templates ADD COLUMN is_applied BOOLEAN DEFAULT FALSE' }
      ];
      
      // 检查并添加缺失的列
      requiredColumns.forEach(column => {
        if (!existingColumns.includes(column.name)) {
          console.log(`添加缺失的列: ${column.name}`);
          this.exec(column.sql);
        }
      });
    } catch (error) {
      console.error('检查/添加缺失列时出错:', error);
    }
  }

  /**
   * 解析模板数据中的JSON字段
   * @private
   * @param {Object} template - 模板对象
   * @returns {Object} 解析后的模板对象
   */
  parseTemplateFields(template) {
    if (!template) return null;
    
    // 解析默认参数配置
    if (template.default_params) {
      try {
        template.default_params = JSON.parse(template.default_params);
      } catch (error) {
        console.warn('解析模板参数配置失败:', error);
        template.default_params = [];
      }
    } else {
      template.default_params = [];
    }
    
    // 解析标签
    if (template.tags) {
      try {
        template.tags = JSON.parse(template.tags);
      } catch (error) {
        console.warn('解析模板标签失败:', error);
        template.tags = [];
      }
    } else {
      template.tags = [];
    }
    
    return template;
  }

  /**
   * 序列化模板数据中的对象字段为JSON
   * @private
   * @param {Object} templateData - 模板数据对象
   * @returns {Object} 序列化后的数据对象
   */
  serializeTemplateFields(templateData) {
    return {
      name: typeof templateData.name === 'string' ? templateData.name : '',
      description: typeof templateData.description === 'string' ? templateData.description : '',
      content: typeof templateData.content === 'string' ? templateData.content : '',
      type: typeof templateData.type === 'string' ? templateData.type : '',
      category: typeof templateData.category === 'string' ? templateData.category : '',
      tags: templateData.tags ? JSON.stringify(templateData.tags) : null,
      default_params: templateData.defaultParams ? JSON.stringify(templateData.defaultParams) : null,
      is_official: typeof templateData.is_official === 'boolean' ? templateData.is_official : false,
      is_applied: typeof templateData.is_applied === 'boolean' ? templateData.is_applied : false
    };
  }

  /**
   * 创建新模板
   */
  createTemplate(templateData) {
    const serializedData = this.serializeTemplateFields(templateData);
    
    const sql = `
      INSERT INTO templates (name, description, content, type, category, tags, default_params, is_official, is_applied)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const result = this.run(
      sql,
      serializedData.name,
      serializedData.description,
      serializedData.content,
      serializedData.type,
      serializedData.category,
      serializedData.tags,
      serializedData.default_params,
      serializedData.is_official ? 1 : 0,
      serializedData.is_applied ? 1 : 0
    );
    
    return result.lastInsertRowid;
  }

  /**
   * 获取所有模板列表
   */
  getTemplates() {
    const templates = this.all('SELECT * FROM templates ORDER BY created_at DESC');
    return templates.map(template => this.parseTemplateFields(template));
  }

  /**
   * 根据类型获取模板列表
   */
  getTemplatesByType(type) {
    const templates = this.all('SELECT * FROM templates WHERE type = ? ORDER BY created_at DESC', type);
    return templates.map(template => this.parseTemplateFields(template));
  }

  /**
   * 根据分类获取模板列表
   */
  getTemplatesByCategory(category) {
    const templates = this.all('SELECT * FROM templates WHERE category = ? ORDER BY created_at DESC', category);
    return templates.map(template => this.parseTemplateFields(template));
  }

  /**
   * 根据标签获取模板列表
   */
  getTemplatesByTag(tag) {
    const templates = this.getTemplates();
    return templates.filter(template => 
      template.tags && Array.isArray(template.tags) && template.tags.includes(tag)
    );
  }

  /**
   * 根据ID获取模板详情
   */
  getTemplateById(id) {
    const template = this.get('SELECT * FROM templates WHERE id = ?', id);
    return this.parseTemplateFields(template);
  }

  /**
   * 根据是否应用获取模板列表
   */
  getTemplatesByApplied(isApplied) {
    const templates = this.all('SELECT * FROM templates WHERE is_applied = ? ORDER BY id DESC', isApplied ? 1 : 0 );
    return templates.map(template => this.parseTemplateFields(template));
  }

  /**
   * 更新模板信息
   */
  updateTemplate(id, templateData) {
    const serializedData = this.serializeTemplateFields(templateData);
    
    const sql = `
      UPDATE templates 
      SET name = ?, description = ?, content = ?, type = ?, category = ?, tags = ?, default_params = ?, is_official = ?, is_applied = ?
      WHERE id = ?
    `;
    
    const result = this.run(
      sql,
      serializedData.name,
      serializedData.description,
      serializedData.content,
      serializedData.type,
      serializedData.category,
      serializedData.tags,
      serializedData.default_params,
      serializedData.is_official ? 1 : 0,
      serializedData.is_applied ? 1 : 0,
      id
    );
    
    return result.changes > 0;
  }

  /**
   * 删除模板
   */
  deleteTemplate(id) {
    const result = this.run('DELETE FROM templates WHERE id = ?', id);
    return result.changes > 0;
  }

  /**
   * 应用模板（更新应用状态为true）
   */
  applyTemplate(id) {
    const result = this.run('UPDATE templates SET is_applied = 1 WHERE id = ?', id);
    return result.changes > 0;
  }

  /**
   * 取消应用模板（更新应用状态为false）
   */
  unapplyTemplate(id) {
    const result = this.run('UPDATE templates SET is_applied = 0 WHERE id = ?', id);
    return result.changes > 0;
  }

  /**
   * 搜索模板
   */
  searchTemplates(keyword) {
    const sql = `
      SELECT * FROM templates 
      WHERE name LIKE ? OR description LIKE ? OR content LIKE ?
      ORDER BY created_at DESC
    `;
    
    const templates = this.all(
      sql,
      `%${keyword}%`, 
      `%${keyword}%`, 
      `%${keyword}%`
    );
    
    return templates.map(template => this.parseTemplateFields(template));
  }

  /**
   * 获取官方模板
   */
  getOfficialTemplates() {
    const templates = this.all('SELECT * FROM templates WHERE is_official = 1 ORDER BY id DESC');
    return templates.map(template => this.parseTemplateFields(template));
  }

  /**
   * 获取已应用模板
   */
  getAppliedTemplates() {
    const templates = this.all('SELECT * FROM templates WHERE is_applied = 1 ORDER BY id DESC');
    return templates.map(template => this.parseTemplateFields(template));
  }

  /**
   * 批量插入模板
   */
  batchCreateTemplates(templates) {
    const sql = `
      INSERT INTO templates (name, description, content, type, category, default_params, is_official, is_applied)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const stmt = this.db.prepare(sql);
    const insertedIds = [];
    
    const transaction = this.transaction((templateArray) => {
      for (const template of templateArray) {
        const defaultParamsJson = template.defaultParams ? 
          JSON.stringify(template.defaultParams) : null;
          
        const result = stmt.run(
          template.name || '',
          template.description || null,
          template.content || '',
          template.type || '',
          template.category || null,
          defaultParamsJson,
          template.is_official || false,
          template.is_applied || false
        );
        
        insertedIds.push(result.lastInsertRowid);
      }
    });
    
    transaction(templates);
    return insertedIds;
  }
}

module.exports = TemplateService;