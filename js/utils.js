'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const Store = require('electron-store');

const DEFAULTS = {
  windowSizeMini: [360, 225],
  windowSizeFeed: [650, 760],
  windowSizeDefault: [375, 560],
  windowSizeLogin: [420, 560],
  opacity: 1,
  alwaysOnTop: true,
  autoPause: false,
  hideShortcut: process.platform === 'darwin' ? 'Alt+W' : 'Ctrl+E',
  proxy: ''
};

const store = new Store({ defaults: DEFAULTS });

function formatTimestamp(date) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function getLogFilePath() {
  try {
    return path.join(app.getPath('userData'), 'bilimini.log');
  } catch (_) {
    return path.join(__dirname, '..', 'bilimini.log');
  }
}

function writeLog({ message, data, type, override }) {
  try {
    const logFile = getLogFilePath();
    const now = formatTimestamp(new Date());
    const indent = '\r\n' + ' '.repeat(26);
    let body = String(message || '').replace(/\r?\n/g, indent);
    if (data !== undefined && data !== null) {
      try {
        body += `${indent}${typeof data === 'string' ? data : JSON.stringify(data)}`;
      } catch (_) {
        body += `${indent}[Unserializable data]`;
      }
    }
    const line = type
      ? `* ${now} ${type} > ${body}\r\n`
      : `${now} ${body}\r\n`;

    if (override) {
      fs.writeFile(logFile, line, () => {});
    } else {
      fs.appendFile(logFile, line, () => {});
    }
  } catch (_) {
    // Ignore log I/O failures so app never crashes on logging
  }
}

const config = {
  defaults: DEFAULTS,
  get(key) {
    const val = store.get(key);
    return val !== undefined ? val : DEFAULTS[key];
  },
  getAll() {
    const result = {};
    for (const key of Object.keys(DEFAULTS)) {
      result[key] = config.get(key);
    }
    return result;
  },
  set(key, value) {
    if (key && typeof key === 'object') {
      for (const k of Object.keys(key)) {
        store.set(k, key[k]);
        writeLog({ message: `更新用户设置：SET ${k} = ${JSON.stringify(key[k])}` });
      }
    } else {
      store.set(key, value);
      writeLog({ message: `更新用户设置：SET ${key} = ${JSON.stringify(value)}` });
    }
  },
  delete(key) {
    store.delete(key);
  }
};

module.exports = {
  config,
  getLogFilePath,
  log(message, data, override) {
    writeLog({ message, data, override });
  },
  error(message, data, override) {
    writeLog({ message, data, override, type: 'ERROR' });
  }
};
