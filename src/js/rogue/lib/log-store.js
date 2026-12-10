const DATABASE = 'RoguathiaLogs';
const STORE = 'events';
const FLUSH_INTERVAL = 250;

let databasePromise = null;
let pending = [];
let timer = null;
let operations = Promise.resolve();

let runId = null;
let revision = 0;
let generation = 0;
let failedEvents = 0;
let queuedEvents = 0;
let lastError = null;

function openDatabase() {
  if(databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);

    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, {
        keyPath: 'id',
        autoIncrement: true
      });

      store.createIndex(
        'displayCategory',
        ['displayType', 'id']
      );
    };

    request.onsuccess = () => {
      const db = request.result;

      db.onversionchange = () => {
        db.close();
        databasePromise = null;
      };

      resolve(db);
    };

    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      reject(new Error('Log database is blocked.'));
    };
  });

  return databasePromise;
}

// Serialize database operations, including clearing and exporting.
function enqueue(operation) {
  const result = operations.then(operation);

  operations = result.catch(() => {});

  return result;
}

function transaction(mode, operation) {
  return openDatabase().then(db => {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result;

      tx.oncomplete = () => resolve(result);

      tx.onabort = () => {
        reject(tx.error || new Error('Log transaction aborted.'));
      };

      try {
        operation(tx.objectStore(STORE), value => {
          result = value;
        });
      } catch(error) {
        tx.abort();
        reject(error);
      }
    });
  });
}

function flush() {
  if(timer !== null) {
    clearTimeout(timer);
    timer = null;
  }

  if(!pending.length) return operations;

  const batch = pending;
  pending = [];
  queuedEvents += batch.length;

  return enqueue(() => {
    return transaction('readwrite', store => {
      batch.forEach(event => store.add(event));
    }).then(() => {
      queuedEvents -= batch.length;
      revision++;
    }, error => {
      queuedEvents -= batch.length;
      failedEvents += batch.length;
      lastError = String(error);
      console.error('Roguathia log storage failed:', error);
    });
  });
}

function finiteNumber(value) {
  return typeof value === 'number' &&
    Number.isFinite(value) ? value : null;
}

function add(event) {
  // Explicit primitive fields only.
  // Never retain a live character or world object.
  const record = {
    runId,
    timestamp: Date.now(),
    type: String(event.type || 'System'),
    message: String(event.message || ''),
    turn: finiteNumber(event.turn),
    floor: finiteNumber(event.floor),
    visible: event.visible !== false
  };

  record.displayType = record.visible ? record.type : '';

  if(event.entityId != null) {
    record.entityId = String(event.entityId);
  }

  if(event.entityName != null) {
    record.entityName = String(event.entityName);
  }

  if(event.group != null) {
    record.group = String(event.group);
  }

  if(event.stack != null) {
    record.stack = String(event.stack);
  }

  pending.push(record);

  if(timer === null) {
    timer = setTimeout(flush, FLUSH_INTERVAL);
  }
}

function beginRun() {
  const random = new Uint32Array(4);
  window.crypto.getRandomValues(random);

  runId = Date.now().toString(36) + '-' +
    Array.from(random).map(n => n.toString(16)).join('-');

  add({
    type: 'Meta',
    message: 'A new adventure begins.',
    turn: 0,
    floor: 1
  });

  return runId;
}

// Return only the newest matching records.
// Older pages use an exclusive record-ID boundary.
function recent(categories, limit = 100, beforeId = null) {
  flush();

  const upper = beforeId === null ?
    Number.MAX_SAFE_INTEGER : beforeId - 1;

  return enqueue(() => {
    return transaction('readonly', (store, done) => {
      const results = [];

      if(!categories.length || upper < 1) {
        done([]);
        return;
      }

      const index = store.index('displayCategory');

      let remaining = categories.length;

      categories.forEach(category => {
        const range = IDBKeyRange.bound(
          [category, 1],
          [category, upper]
        );

        const request = index.openCursor(range, 'prev');

        let count = 0;

        const finishCategory = () => {
          remaining--;

          if(remaining !== 0) return;

          results.sort((a, b) => a.id - b.id);

          done(results.slice(-limit));
        };

        request.onsuccess = () => {
          const cursor = request.result;

          if(!cursor || count >= limit) {
            finishCategory();
            return;
          }

          results.push(cursor.value);
          count++;

          cursor.continue();
        };
      });
    });
  });
}

function count() {
  flush();

  return enqueue(() => {
    return transaction('readonly', (store, done) => {
      const request = store.count();

      request.onsuccess = () => done(request.result);
    });
  });
}

function clear() {
  flush();

  return enqueue(() => {
    return transaction('readwrite', store => {
      store.clear();
    }).then(() => {
      failedEvents = 0;
      lastError = null;
      revision++;
      generation++;
    });
  });
}

function exportBlob() {
  flush();

  return enqueue(() => {
    return transaction('readonly', (store, done) => {
      const chunks = [
        JSON.stringify({
          format: 'RoguathiaLogs',
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          storageFailuresThisSession: failedEvents
        }) + '\n'
      ];

      let lines = [];

      const request = store.openCursor();

      request.onsuccess = () => {
        const cursor = request.result;

        if(!cursor) {
          if(lines.length) {
            chunks.push(lines.join('') );
          }

          done(new Blob(chunks, {
            type: 'application/x-ndjson'
          }));

          return;
        }

        lines.push(JSON.stringify(cursor.value) + '\n');

        if(lines.length >= 1000) {
          chunks.push(lines.join(''));
          lines = [];
        }

        cursor.continue();
      };
    });
  });
}

function download() {
  return exportBlob().then(blob => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = 'roguathia-logs-' +
      new Date().toISOString().replace(/[:.]/g, '-') +
      '.jsonl';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
}

function status() {
  return {
    runId,
    revision,
    generation,
    pendingEvents: pending.length + queuedEvents,
    failedEvents,
    lastError
  };
}

const LogStore = {
  add,
  beginRun,
  flush,
  recent,
  count,
  clear,
  exportBlob,
  download,
  status
};

window.RoguathiaLogs = LogStore;

export default LogStore;
