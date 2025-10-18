const winston = require('winston');
const path = require('path');
const fs = require('fs');

class Logger {
  constructor(config = {}) {
    this.config = {
      nivel: config.nivel || 'info',
      salvar_arquivo: config.salvar_arquivo !== false,
      pasta_logs: config.pasta_logs || './logs',
      incluir_timestamp: config.incluir_timestamp !== false,
      logs_coloridos: config.logs_coloridos !== false
    };

    // Criar pasta de logs se não existir
    if (this.config.salvar_arquivo && !fs.existsSync(this.config.pasta_logs)) {
      fs.mkdirSync(this.config.pasta_logs, { recursive: true });
    }

    this.transports = this.createTransports();
    this.logger = winston.createLogger({
      level: this.config.nivel,
      transports: this.transports
    });

    // Emitter para broadcast de logs para a interface
    this.listeners = [];
  }

  createTransports() {
    const transports = [];

    // Console transport com cores
    const consoleFormat = winston.format.combine(
      winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      winston.format.printf(({ timestamp, level, message, topico, metadata }) => {
        const icons = {
          info: 'ℹ',
          warn: '⚠',
          error: '✗',
          debug: '🔍'
        };
        
        const icon = icons[level] || 'ℹ';
        const topicoStr = topico ? `[${topico}] ` : '';
        const timestampStr = this.config.incluir_timestamp ? `[${timestamp}] ` : '';
        
        return `${timestampStr}${icon} ${level.toUpperCase().padEnd(5)} ${topicoStr}${message}`;
      })
    );

    if (this.config.logs_coloridos) {
      transports.push(new winston.transports.Console({
        format: winston.format.combine(
          winston.format.colorize(),
          consoleFormat
        )
      }));
    } else {
      transports.push(new winston.transports.Console({
        format: consoleFormat
      }));
    }

    // File transport (JSON Lines)
    if (this.config.salvar_arquivo) {
      const date = new Date().toISOString().split('T')[0];
      const filename = `log-${date}.jsonl`;
      const filepath = path.join(this.config.pasta_logs, filename);

      transports.push(new winston.transports.File({
        filename: filepath,
        format: winston.format.combine(
          winston.format.timestamp(),
          winston.format.json()
        )
      }));
    }

    return transports;
  }

  log(level, message, topico = null, metadata = {}) {
    const logData = {
      level,
      message,
      topico,
      metadata
    };

    this.logger.log(logData);

    // Broadcast para listeners (interface web)
    this.broadcast({
      timestamp: new Date().toISOString(),
      level,
      message,
      topico,
      metadata
    });
  }

  info(message, topico = null, metadata = {}) {
    this.log('info', message, topico, metadata);
  }

  warn(message, topico = null, metadata = {}) {
    this.log('warn', message, topico, metadata);
  }

  error(message, topico = null, metadata = {}) {
    this.log('error', message, topico, metadata);
  }

  debug(message, topico = null, metadata = {}) {
    this.log('debug', message, topico, metadata);
  }

  // Sistema de broadcast para interface web
  addListener(callback) {
    this.listeners.push(callback);
  }

  removeListener(callback) {
    const index = this.listeners.indexOf(callback);
    if (index > -1) {
      this.listeners.splice(index, 1);
    }
  }

  broadcast(logData) {
    this.listeners.forEach(callback => {
      try {
        callback(logData);
      } catch (err) {
        console.error('Erro ao broadcast log:', err);
      }
    });
  }
}

module.exports = Logger;