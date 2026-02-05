// ======================================================================
// 数据库服务基类
// 提供通用的数据库操作方法和错误处理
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
   * 执行SQL语句（用于表创建等DDL操作）
   * @param {string} sql - SQL语句
   */
  exec(sql) {
    try {
      return this.db.exec(sql);
    } catch (error) {
      console.error('Database EXEC error:', error);
      throw new Error(`数据库执行失败: ${error.message}`);
    }
  }

  /**
   * 创建更新时间戳触发器
   * @param {string} tableName - 表名
   */
  createUpdateTimestampTrigger(tableName) {
    const sql = `
      CREATE TRIGGER IF NOT EXISTS ${tableName}_updated_at
      AFTER UPDATE ON ${tableName}
      BEGIN
        UPDATE ${tableName} SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END
    `;
    this.exec(sql);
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

module.exports = DatabaseService;