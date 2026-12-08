import json
import sqlite3

class Archive:
    def __init__(self, path):
        self.path = str(path)
        self.db = sqlite3.connect(self.path, timeout=0, check_same_thread=False)
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS checkpoint(id INTEGER PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS receipts(seq INTEGER PRIMARY KEY, tick INTEGER, kind TEXT, entity TEXT, body TEXT);
        """)
        self.pending = []
        self.blocker = None

    def append(self, record):
        self.pending.append(record)

    def checkpoint(self, state):
        body = json.dumps(state, separators=(",",":"))
        batch, self.pending = self.pending, []
        try:
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self.db.executemany("INSERT INTO receipts VALUES(?,?,?,?,?)",
                    [(e["seq"],e["tick"],e["kind"],e["entity"],json.dumps(e["data"])) for e in batch])
                self.db.execute("INSERT OR REPLACE INTO checkpoint VALUES(1,?)", (body,))
        except sqlite3.OperationalError as exc:
            if exc.sqlite_errorcode in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED):
                return False
            raise
        del self.pending[:len(batch)]
        return True

    def read(self):
        row = self.db.execute("SELECT body FROM checkpoint WHERE id=1").fetchone()
        return json.loads(row[0]) if row else None

    def lock(self, enabled):
        if enabled and self.blocker is None:
            self.blocker = sqlite3.connect(self.path, timeout=0, check_same_thread=False)
            self.blocker.execute("BEGIN IMMEDIATE")
        elif not enabled and self.blocker is not None:
            self.blocker.close()
            self.blocker = None

    def close(self):
        self.lock(False)
        self.db.close()
