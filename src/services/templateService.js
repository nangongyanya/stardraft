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
    // 创建模板表（恢复category字段，与tags字段共存）
    this.db.exec(`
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
    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS templates_updated_at
      AFTER UPDATE ON templates
      BEGIN
        UPDATE templates SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `);
  }

  /**
   * 检查并添加缺失的数据库列
   */
  addMissingColumns() {
    try {
      // 获取表信息
      const tableInfo = this.db.prepare("PRAGMA table_info(templates)").all();
      const existingColumns = tableInfo.map(col => col.name);
      
      // 检查并添加缺失的列
      if (!existingColumns.includes('category')) {
        console.log('Adding missing column: category');
        this.db.exec('ALTER TABLE templates ADD COLUMN category TEXT');
      }
      
      if (!existingColumns.includes('tags')) {
        console.log('Adding missing column: tags');
        this.db.exec('ALTER TABLE templates ADD COLUMN tags TEXT');
      }
      
      if (!existingColumns.includes('default_params')) {
        console.log('Adding missing column: default_params');
        this.db.exec('ALTER TABLE templates ADD COLUMN default_params TEXT');
      }
      
      if (!existingColumns.includes('is_applied')) {
        console.log('Adding missing column: is_applied');
        this.db.exec('ALTER TABLE templates ADD COLUMN is_applied BOOLEAN DEFAULT FALSE');
      }
    } catch (error) {
      console.error('Error checking/adding missing columns:', error);
    }
  }

  /**
   * 创建新模板
   * @param {Object} templateData - 模板数据对象
   * @returns {number} 新创建模板的ID
   */
  createTemplate(templateData) {
    const stmt = this.db.prepare(`
      INSERT INTO templates (name, description, content, type, category, tags, default_params, is_official, is_applied)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    // 序列化参数配置和标签
    const defaultParamsJson = templateData.defaultParams ? 
      JSON.stringify(templateData.defaultParams) : null;
    const tagsJson = templateData.tags ? 
      JSON.stringify(templateData.tags) : null;
    
    const result = stmt.run(
      templateData.name,
      templateData.description || '',
      templateData.content || '',
      templateData.type || '',
      templateData.category || '',
      tagsJson,
      defaultParamsJson,
      templateData.is_official ? 1 : 0,
      templateData.is_applied ? 1 : 0  
    );
    return result.lastInsertRowid;
  }

  /**
   * 获取所有模板列表
   * @returns {Array} 模板数组
   */
  getTemplates() {
    const templates = this.db.prepare('SELECT * FROM templates ORDER BY created_at DESC').all();
    // 解析JSON字段
    return templates.map(template => {
      if (template.default_params) {
        try {
          template.default_params = JSON.parse(template.default_params);
        } catch (error) {
          console.error('解析模板参数配置失败:', error);
          template.default_params = [];
        }
      }
      if (template.tags) {
        try {
          template.tags = JSON.parse(template.tags);
        } catch (error) {
          console.error('解析模板标签失败:', error);
          template.tags = [];
        }
      }
      return template;
    });
  }

  /**
   * 根据类型获取模板列表
   * @param {string} type - 模板类型
   * @returns {Array} 模板数组
   */
  getTemplatesByType(type) {
    const templates = this.db.prepare('SELECT * FROM templates WHERE type = ? ORDER BY created_at DESC').all(type);
    return templates.map(template => {
      if (template.default_params) {
        try {
          template.default_params = JSON.parse(template.default_params);
        } catch (error) {
          template.default_params = [];
        }
      }
      if (template.tags) {
        try {
          template.tags = JSON.parse(template.tags);
        } catch (error) {
          template.tags = [];
        }
      }
      return template;
    });
  }

  /**
   * 根据标签获取模板列表
   * @param {string} tag - 模板标签
   * @returns {Array} 模板数组
   */
  getTemplatesByTag(tag) {
    const templates = this.db.prepare('SELECT * FROM templates ORDER BY created_at DESC').all();
    return templates
      .map(template => {
        if (template.default_params) {
          try {
            template.default_params = JSON.parse(template.default_params);
          } catch (error) {
            template.default_params = [];
          }
        }
        if (template.tags) {
          try {
            template.tags = JSON.parse(template.tags);
          } catch (error) {
            template.tags = [];
          }
        }
        return template;
      })
      .filter(template => template.tags && template.tags.includes(tag));
  }

  /**
   * 根据分类获取模板列表
   * @param {string} category - 模板分类
   * @returns {Array} 模板数组
   */
  getTemplatesByCategory(category) {
    const templates = this.db.prepare('SELECT * FROM templates WHERE category = ? ORDER BY created_at DESC').all(category);
    return templates.map(template => {
      if (template.default_params) {
        try {
          template.default_params = JSON.parse(template.default_params);
        } catch (error) {
          template.default_params = [];
        }
      }
      if (template.tags) {
        try {
          template.tags = JSON.parse(template.tags);
        } catch (error) {
          template.tags = [];
        }
      }
      return template;
    });
  }

  /**
   * 根据ID获取模板详情
   * @param {number} id - 模板ID
   * @returns {Object|null} 模板对象或null
   */
  getTemplateById(id) {
    const template = this.db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
    if (template) {
      if (template.default_params) {
        try {
          template.default_params = JSON.parse(template.default_params);
        } catch (error) {
          console.error('解析模板参数配置失败:', error);
          template.default_params = [];
        }
      }
      if (template.tags) {
        try {
          template.tags = JSON.parse(template.tags);
        } catch (error) {
          console.error('解析模板标签失败:', error);
          template.tags = [];
        }
      }
    }
    return template;
  }

  /**
   * 应用模板（更新应用状态为true）
   * @param {number} id - 模板ID
   * @returns {boolean} 更新是否成功
   */
  applyTemplate(id) {
    const stmt = this.db.prepare('UPDATE templates SET is_applied = 1 WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  /**
   * 取消应用模板（更新应用状态为false）
   * @param {number} id - 模板ID
   * @returns {boolean} 更新是否成功
   */
  unapplyTemplate(id) {
    const stmt = this.db.prepare('UPDATE templates SET is_applied = 0 WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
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
      tags: templateData.tags ? JSON.stringify(templateData.tags) : null,
      default_params: templateData.defaultParams ? JSON.stringify(templateData.defaultParams) : null,
      is_official: typeof templateData.is_official === 'boolean' ? templateData.is_official : false,
      is_applied: typeof templateData.is_applied === 'boolean' ? templateData.is_applied : false
    };
    
    const stmt = this.db.prepare(`
      UPDATE templates 
      SET name = ?, description = ?, content = ?, type = ?, category = ?, tags = ?, default_params = ?, is_official = ?, is_applied = ?
      WHERE id = ?
    `);
    const result = stmt.run(
      cleanData.name,
      cleanData.description,
      cleanData.content,
      cleanData.type,
      cleanData.category,
      cleanData.tags,
      cleanData.default_params,
      cleanData.is_official ? 1 : 0,
      cleanData.is_applied ? 1 : 0,  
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
    const templates = this.db.prepare(`
      SELECT * FROM templates 
      WHERE name LIKE ? OR description LIKE ? OR content LIKE ?
      ORDER BY created_at DESC
    `).all(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    
    return templates.map(template => {
      if (template.default_params) {
        try {
          template.default_params = JSON.parse(template.default_params);
        } catch (error) {
          template.default_params = [];
        }
      }
      if (template.tags) {
        try {
          template.tags = JSON.parse(template.tags);
        } catch (error) {
          template.tags = [];
        }
      }
      return template;
    });
  }

  /**
   * 获取官方模板
   * @returns {Array} 官方模板数组
   */
  getOfficialTemplates() {
    const templates = this.db.prepare('SELECT * FROM templates WHERE is_official = 1 ORDER BY created_at DESC').all();
    return templates
      .map(template => {
        if (template.default_params) {
          try {
            template.default_params = JSON.parse(template.default_params);
          } catch (error) {
            template.default_params = [];
          }
        }
        if (template.tags) {
          try {
            template.tags = JSON.parse(template.tags);
          } catch (error) {
            template.tags = [];
          }
        }
        return template;
      });
  }

  /**
   * 获取已应用的模板
   * @returns {Array} 已应用模板数组
   */
  getAppliedTemplates() {
    const templates = this.db.prepare('SELECT * FROM templates WHERE is_applied = 1 ORDER BY id DESC').all();
    return templates
      .map(template => {
        if (template.default_params) {
          try {
            template.default_params = JSON.parse(template.default_params);
          } catch (error) {
            template.default_params = [];
          }
        }
        if (template.tags) {
          try {
            template.tags = JSON.parse(template.tags);
          } catch (error) {
            template.tags = [];
          }
        }
        return template;
      });
  }

  /**
   * 批量插入模板
   * @param {Array} templates - 模板数组
   * @returns {Array} 插入成功的ID数组
   */
  batchCreateTemplates(templates) {
    const stmt = this.db.prepare(`
      INSERT INTO templates (name, description, content, type, category, default_params, is_official, is_applied)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const insertedIds = [];
    const transaction = this.db.transaction((templateArray) => {
      for (const template of templateArray) {
        const defaultParamsJson = template.defaultParams ? 
          JSON.stringify(template.defaultParams) : null;
          
        const result = stmt.run(
          template.name,
          template.description || null,
          template.content,
          template.type,
          template.category || null,
          defaultParamsJson,
          template.is_official || false,
          template.is_applied || false  // 添加应用状态字段，默认为false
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

module.exports = TemplateService;
