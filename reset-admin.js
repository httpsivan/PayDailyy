const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, 'server', 'data', 'pos_database.sqlite');

if (!fs.existsSync(dbPath)) {
    console.error('Error: Database file not found at', dbPath);
    console.error('Make sure you have started the server at least once.');
    process.exit(1);
}

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database:', err.message);
        process.exit(1);
    }
});

console.log('Connecting to local database...');

db.run(`UPDATE users SET password = 'manager123' WHERE username = 'manager'`, function(err) {
    if (err) {
        console.error('Failed to reset password:', err.message);
    } else if (this.changes === 0) {
        console.log('Manager account not found. It may have been deleted or renamed.');
    } else {
        console.log('✅ Success! The Manager password has been reset to: manager123');
    }
    db.close();
});
