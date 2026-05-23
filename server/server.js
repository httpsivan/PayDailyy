const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const fs = require('fs');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

const path = require('path');

const rootDir = path.join(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

// Serve frontend files from public/
app.use(express.static(publicDir));
// Serve node_modules under /vendor so index.html can reference them
app.use('/vendor', express.static(path.join(rootDir, 'node_modules')));

// Explicitly send index.html when visitors hit the root domain
app.get('/', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
});

// File Upload endpoint for product images (base64)
app.post('/api/upload', (req, res) => {
    const { name, data } = req.body;
    if (!name || !data) {
        return res.status(400).json({ success: false, message: 'Missing name or data' });
    }
    
    // Extract base64 content
    const matches = data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) {
        return res.status(400).json({ success: false, message: 'Invalid base64 data' });
    }
    
    const imageBuffer = Buffer.from(matches[2], 'base64');
    
    // Generate clean filename
    const cleanName = Date.now() + '_' + name.replace(/[^a-zA-Z0-9.\-_]/g, '');
    const relativePath = path.join('images', 'products', cleanName);
    const absolutePath = path.join(publicDir, relativePath);
    
    const dir = path.dirname(absolutePath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    
    fs.writeFile(absolutePath, imageBuffer, (err) => {
        if (err) {
            console.error('File write error:', err);
            return res.status(500).json({ success: false, message: 'Failed to save image file' });
        }
        
        // Return relative URL path (with forward slashes for the browser)
        res.json({ success: true, path: `images/products/${cleanName.replace(/\\/g, '/')}` });
    });
});

// ===================== DATABASE INITIALIZATION =====================
const dbDir = path.join(__dirname, 'data');
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}
const dbPath = path.join(dbDir, 'pos_database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database:', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        initializeDatabase();
    }
});

function initializeDatabase() {
    // Enable foreign key enforcement (SQLite has this OFF by default)
    db.run('PRAGMA foreign_keys = ON');

    db.serialize(() => {
        // ══════════════════════════════════════════════════════════
        // TABLE 1: products
        // Stores the product catalog — each row is one sellable item.
        // ══════════════════════════════════════════════════════════
        db.run(`CREATE TABLE IF NOT EXISTS products (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            name     TEXT    NOT NULL UNIQUE,
            category TEXT,
            price    REAL    NOT NULL,
            icon     TEXT,
            stock    INTEGER NOT NULL DEFAULT 0,
            sku      TEXT    UNIQUE,
            image    TEXT
        )`);

        // Migration: Add stock and sku columns to products if they do not exist
        db.run(`ALTER TABLE products ADD COLUMN stock INTEGER NOT NULL DEFAULT 0`, (err) => {
            if (err && !err.message.includes('duplicate column')) {
                console.error('Error adding stock column:', err.message);
            }
        });
        db.run(`ALTER TABLE products ADD COLUMN sku TEXT`, (err) => {
            if (err && !err.message.includes('duplicate column')) {
                console.error('Error adding sku column:', err.message);
            }
        });
        db.run(`ALTER TABLE products ADD COLUMN image TEXT`, (err) => {
            if (err && !err.message.includes('duplicate column')) {
                console.error('Error adding image column:', err.message);
            }
        });
        db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku ON products(sku)`);

        // ══════════════════════════════════════════════════════════
        // TABLE 2: cashiers
        // Stores staff who process transactions.
        // ══════════════════════════════════════════════════════════
        db.run(`CREATE TABLE IF NOT EXISTS cashiers (
            id   INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT    NOT NULL UNIQUE,
            role TEXT    DEFAULT 'Staff'
        )`);

        // ══════════════════════════════════════════════════════════
        // TABLE 2.5: users
        // Stores user accounts for authentication and login.
        // ══════════════════════════════════════════════════════════
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            name     TEXT    NOT NULL,
            username TEXT    NOT NULL UNIQUE,
            password TEXT    NOT NULL,
            role     TEXT    NOT NULL DEFAULT 'Staff',
            status   TEXT    NOT NULL DEFAULT 'Active'
        )`);

        // Seed default users if the table is empty
        db.get(`SELECT COUNT(*) AS cnt FROM users`, [], (err, row) => {
            if (!err && row && row.cnt === 0) {
                const stmt = db.prepare(`INSERT INTO users (name, username, password, role) VALUES (?, ?, ?, ?)`);
                stmt.run('Store Manager', 'manager', 'manager123', 'Manager');
                stmt.run('Jane Doe', 'staff', 'staff123', 'Staff');
                stmt.finalize(() => console.log('Users table seeded with default accounts.'));
            }
        });

        // ══════════════════════════════════════════════════════════
        // TABLE 3: transactions
        // One row per sale. Keeps the original TEXT columns for
        // backward-compatibility AND adds a cashier_id FK.
        // ══════════════════════════════════════════════════════════
        db.run(`CREATE TABLE IF NOT EXISTS transactions (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            orderId     TEXT,
            cartTotal   REAL,
            cashierName TEXT,
            cashier_id  INTEGER,
            date        TEXT,
            items       TEXT,
            FOREIGN KEY (cashier_id) REFERENCES cashiers(id)
        )`);

        // If the DB already existed with the old schema, add the new column safely
        db.run(`ALTER TABLE transactions ADD COLUMN cashier_id INTEGER REFERENCES cashiers(id)`, (err) => {
            // "duplicate column name" means it already exists — that's fine
            if (err && !err.message.includes('duplicate column')) {
                console.error('Error adding cashier_id column:', err.message);
            }
        });

        // ══════════════════════════════════════════════════════════
        // TABLE 4: transaction_items  (junction / bridge table)
        // Links transactions ↔ products in a many-to-many
        // relationship. Each row = one line item on the receipt.
        // ══════════════════════════════════════════════════════════
        db.run(`CREATE TABLE IF NOT EXISTS transaction_items (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            transaction_id INTEGER NOT NULL,
            product_id     INTEGER,
            product_name   TEXT    NOT NULL,
            quantity       INTEGER NOT NULL DEFAULT 1,
            price_at_sale  REAL    NOT NULL DEFAULT 0,
            FOREIGN KEY (transaction_id) REFERENCES transactions(id),
            FOREIGN KEY (product_id)     REFERENCES products(id)
        )`);

        // ── Seed the products table ONLY if it is empty (first-time setup) ──
        db.get(`SELECT COUNT(*) AS cnt FROM products`, [], (err, row) => {
            if (err || (row && row.cnt > 0)) {
                // Table already has data — check if we need to backfill SKU/stock for the initial items
                if (!err) {
                    console.log('Products table already has data. Checking for missing SKUs/stock...');
                    backfillMissingProductFields();
                }
                migrateExistingTransactions();
                return;
            }

            const seedProducts = [
                ['Ballpen Set (12pcs)',    'School Supplies',     15.00,  'fa-pen',              60, 'SS-001'],
                ['Notebook A4 (80 leaves)','School Supplies',     25.00,  'fa-book',             85, 'SS-002'],
                ['Ruler 30cm',             'School Supplies',     12.00,  'fa-ruler',             8, 'SS-003'],
                ['Scissors (Medium)',      'School Supplies',     35.00,  'fa-scissors',         40, 'SS-004'],
                ['Pencil HB (12pcs)',      'School Supplies',     18.00,  'fa-pencil',           15, 'SS-005'],
                ['Crayon Set (16 colors)', 'School Supplies',     45.00,  'fa-palette',          25, 'SS-006'],
                ['School Backpack (Blue)', 'Bags',                450.00, 'fa-bag-shopping',     21, 'BG-001'],
                ['Sling Bag (Black)',      'Bags',                320.00, 'fa-briefcase',         5, 'BG-002'],
                ['Pencil Case',            'Bags',                85.00,  'fa-box',              12, 'BG-003'],
                ['Cologne Spray 100ml',    'Perfumes & Colognes', 150.00, 'fa-spray-can',        30, 'PF-001'],
                ['Lavender Perfume 50ml',  'Perfumes & Colognes', 280.00, 'fa-bottle-droplet',    0, 'PF-002'],
                ['Flat Head Screwdriver',  'Hardware',            55.00,  'fa-screwdriver-wrench', 45, 'HW-001'],
                ['Extension Wire 3m',      'Hardware',            185.00, 'fa-plug',              4, 'HW-002'],
                ['Electrical Tape',        'Hardware',            25.00,  'fa-circle',           50, 'HW-003'],
            ];

            const stmt = db.prepare(`INSERT INTO products (name, category, price, icon, stock, sku) VALUES (?, ?, ?, ?, ?, ?)`);
            seedProducts.forEach(p => stmt.run(...p));
            stmt.finalize(() => {
                console.log('Products table seeded (first-time setup) with stock and SKU.');
                migrateExistingTransactions();
            });
        });
    });
}

// ===================== DATA MIGRATION =====================
// Backfills transaction_items + cashier_id for any old transactions
// that were saved before the normalized tables existed.
function migrateExistingTransactions() {
    const sql = `
        SELECT t.id, t.items, t.cashierName, t.cashier_id
        FROM transactions t
        LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
        WHERE ti.id IS NULL
          AND t.items IS NOT NULL
          AND t.items != ''
    `;

    db.all(sql, [], (err, rows) => {
        if (err || !rows || rows.length === 0) {
            if (rows && rows.length === 0) console.log('No transactions need migration.');
            return;
        }

        console.log(`Migrating ${rows.length} existing transaction(s) to normalized tables...`);

        rows.forEach(row => {
            // ── Backfill cashier_id ──
            if (row.cashierName && !row.cashier_id) {
                db.run(`INSERT OR IGNORE INTO cashiers (name) VALUES (?)`, [row.cashierName]);
                db.get(`SELECT id FROM cashiers WHERE name = ?`, [row.cashierName], (err, cashier) => {
                    if (cashier) {
                        db.run(`UPDATE transactions SET cashier_id = ? WHERE id = ?`, [cashier.id, row.id]);
                    }
                });
            }

            // ── Parse the items TEXT blob → individual transaction_items rows ──
            const itemsArr = row.items.split(',');
            itemsArr.forEach(iStr => {
                const match = iStr.trim().match(/(.+?)(?: x(\d+))?$/);
                if (match) {
                    const name = match[1].trim();
                    const qty  = parseInt(match[2] || 1);

                    db.get(`SELECT id, price FROM products WHERE name = ?`, [name], (err, product) => {
                        db.run(
                            `INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, price_at_sale) VALUES (?, ?, ?, ?, ?)`,
                            [row.id, product ? product.id : null, name, qty, product ? product.price : 0]
                        );
                    });
                }
            });
        });

        console.log('Migration complete.');
    });
}

function backfillMissingProductFields() {
    // 1. Rename old product names to match index.html
    db.run(`UPDATE products SET name = 'Notebook A4 (80 leaves)' WHERE name = 'Notebook A4 (80 lvs)'`);
    db.run(`UPDATE products SET name = 'Lavender Perfume 50ml', price = 280.00 WHERE name = 'Pocket Perfume 30ml'`);

    // 2. Backfill default stocks and SKUs for the standard items
    const backfills = [
        ['SS-001', 60, 'Ballpen Set (12pcs)'],
        ['SS-002', 85, 'Notebook A4 (80 leaves)'],
        ['SS-003', 8,  'Ruler 30cm'],
        ['SS-004', 40, 'Scissors (Medium)'],
        ['SS-005', 15, 'Pencil HB (12pcs)'],
        ['SS-006', 25, 'Crayon Set (16 colors)'],
        ['BG-001', 21, 'School Backpack (Blue)'],
        ['BG-002', 5,  'Sling Bag (Black)'],
        ['BG-003', 12, 'Pencil Case'],
        ['PF-001', 30, 'Cologne Spray 100ml'],
        ['PF-002', 0,  'Lavender Perfume 50ml'],
        ['HW-001', 45, 'Flat Head Screwdriver'],
        ['HW-002', 4,  'Extension Wire 3m'],
        ['HW-003', 50, 'Electrical Tape'],
    ];

    backfills.forEach(([sku, stock, name]) => {
        db.run(
            `UPDATE products SET sku = COALESCE(sku, ?), stock = CASE WHEN stock = 0 OR stock IS NULL THEN ? ELSE stock END WHERE name = ?`,
            [sku, stock, name]
        );
    });
}

// ===================== API ROUTES =====================

// ===================== USER AUTH & MANAGEMENT =====================

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get(`SELECT * FROM users WHERE username = ? AND password = ?`, [username, password], (err, row) => {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        if (!row) return res.status(401).json({ success: false, message: 'Invalid credentials' });
        if (row.status !== 'Active') return res.status(403).json({ success: false, message: 'Account is inactive' });
        
        // Exclude password from the response
        const { password: _, ...user } = row;
        res.json({ success: true, user });
    });
});

app.get('/api/users', (req, res) => {
    db.all(`SELECT id, name, username, role, status FROM users ORDER BY role, name`, [], (err, rows) => {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        res.json(rows);
    });
});

app.post('/api/users', (req, res) => {
    const { name, username, password, role, status } = req.body;
    db.run(
        `INSERT INTO users (name, username, password, role, status) VALUES (?, ?, ?, ?, ?)`,
        [name, username, password, role || 'Staff', status || 'Active'],
        function(err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    return res.status(400).json({ success: false, message: 'Username already exists' });
                }
                return res.status(500).json({ success: false, message: 'Database error' });
            }
            res.json({ success: true, id: this.lastID });
        }
    );
});

app.put('/api/users/:id', (req, res) => {
    const { name, username, role, status } = req.body;
    db.run(
        `UPDATE users SET name = ?, username = ?, role = ?, status = ? WHERE id = ?`,
        [name, username, role, status, req.params.id],
        function(err) {
            if (err) return res.status(500).json({ success: false, message: 'Database error' });
            res.json({ success: true });
        }
    );
});

app.put('/api/users/:id/reset', (req, res) => {
    // Reset to a default password "Welcome123"
    db.run(`UPDATE users SET password = 'Welcome123' WHERE id = ?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        res.json({ success: true, message: 'Password reset to Welcome123' });
    });
});

app.delete('/api/users/:id', (req, res) => {
    db.run(`DELETE FROM users WHERE id = ?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        res.json({ success: true });
    });
});

// POST  /api/sales  — save a new sale
// Accepts the SAME body shape the frontend already sends:
//   { orderId, cartTotal, cashierName, date, items }
// Now also writes to the normalized tables behind the scenes.
app.post('/api/sales', (req, res) => {
    const { orderId, cartTotal, cashierName, date, items } = req.body;

    // Step 1 — upsert cashier
    db.run(`INSERT OR IGNORE INTO cashiers (name) VALUES (?)`, [cashierName], function () {
        db.get(`SELECT id FROM cashiers WHERE name = ?`, [cashierName], (err, cashier) => {
            const cashierId = cashier ? cashier.id : null;

            // Step 2 — insert into transactions (keeps the items TEXT for backward compat)
            const query = `INSERT INTO transactions (orderId, cartTotal, cashierName, cashier_id, date, items) VALUES (?, ?, ?, ?, ?, ?)`;
            db.run(query, [orderId, cartTotal, cashierName, cashierId, date, items], function (err) {
                if (err) return res.status(500).json({ error: 'Failed to save transaction' });

                const transactionId = this.lastID;

                // Step 3 — parse the items string and insert into transaction_items
                if (items) {
                    const itemsArr = items.split(',');
                    itemsArr.forEach(iStr => {
                        const match = iStr.trim().match(/(.+?)(?: x(\d+))?$/);
                        if (match) {
                            const name = match[1].trim();
                            const qty  = parseInt(match[2] || 1);

                            db.get(`SELECT id, price FROM products WHERE name = ?`, [name], (err, product) => {
                                db.run(
                                    `INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, price_at_sale) VALUES (?, ?, ?, ?, ?)`,
                                    [transactionId, product ? product.id : null, name, qty, product ? product.price : 0]
                                );
                                // Decrement stock
                                if (product) {
                                    db.run(
                                        `UPDATE products SET stock = CASE WHEN stock - ? < 0 THEN 0 ELSE stock - ? END WHERE id = ?`,
                                        [qty, qty, product.id]
                                    );
                                }
                            });
                        }
                    });
                }

                res.status(201).json({ success: true });
            });
        });
    });
});

// GET  /api/sales  — fetch all sales (same response shape as before)
app.get('/api/sales', (req, res) => {
    db.all("SELECT * FROM transactions ORDER BY id DESC", [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Failed to retrieve transactions' });
        res.json({ success: true, data: rows });
    });
});

// ── NEW ENDPOINTS (use the normalized data) ──────────────────────

// GET  /api/sales/:id/items  — line-item breakdown for one transaction
app.get('/api/sales/:id/items', (req, res) => {
    db.all(
        `SELECT ti.quantity, ti.product_name, ti.price_at_sale,
                p.category, p.icon
         FROM   transaction_items ti
         LEFT JOIN products p ON p.id = ti.product_id
         WHERE  ti.transaction_id = ?`,
        [req.params.id],
        (err, rows) => {
            if (err) return res.status(500).json({ error: 'Failed to retrieve items' });
            res.json({ success: true, data: rows });
        }
    );
});

// GET  /api/products  — full product catalog
app.get('/api/products', (req, res) => {
    db.all("SELECT * FROM products ORDER BY category, name", [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Failed to retrieve products' });
        res.json({ success: true, data: rows });
    });
});

// POST /api/products  — add a new product
app.post('/api/products', (req, res) => {
    const { name, category, price, icon, stock, sku, image } = req.body;
    if (!name || price === undefined) {
        return res.status(400).json({ success: false, message: 'Name and price are required' });
    }
    db.run(
        `INSERT INTO products (name, category, price, icon, stock, sku, image) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [name, category || null, price, icon || 'fa-box', stock || 0, sku || null, image || null],
        function (err) {
            if (err) {
                if (err.message.includes('UNIQUE') && err.message.includes('sku')) {
                    return res.status(409).json({ success: false, message: 'Product SKU already exists' });
                }
                if (err.message.includes('UNIQUE')) {
                    return res.status(409).json({ success: false, message: 'Product name already exists' });
                }
                return res.status(500).json({ success: false, message: 'Failed to add product: ' + err.message });
            }
            res.status(201).json({ success: true, id: this.lastID });
        }
    );
});

// PUT /api/products/:id  — update an existing product
app.put('/api/products/:id', (req, res) => {
    const productId = req.params.id;
    const { name, category, price, icon, stock, sku, image } = req.body;
    if (!name || price === undefined) {
        return res.status(400).json({ success: false, message: 'Name and price are required' });
    }
    
    // Check old image first
    db.get(`SELECT image FROM products WHERE id = ?`, [productId], (err, row) => {
        const oldImage = row ? row.image : null;
        
        db.run(
            `UPDATE products SET name = ?, category = ?, price = ?, icon = ?, stock = ?, sku = ?, image = ? WHERE id = ?`,
            [name, category || null, price, icon || 'fa-box', stock || 0, sku || null, image || null, productId],
            function (err) {
                if (err) {
                    if (err.message.includes('UNIQUE') && err.message.includes('sku')) {
                        return res.status(409).json({ success: false, message: 'Product SKU already exists' });
                    }
                    if (err.message.includes('UNIQUE')) {
                        return res.status(409).json({ success: false, message: 'Product name already exists' });
                    }
                    return res.status(500).json({ success: false, message: 'Failed to update product: ' + err.message });
                }
                if (this.changes === 0) {
                    return res.status(404).json({ success: false, message: 'Product not found' });
                }
                
                // Cleanup old image if it was replaced or removed
                if (oldImage && oldImage !== image) {
                    const fullPath = path.join(publicDir, oldImage);
                    fs.unlink(fullPath, (unlinkErr) => {
                        if (unlinkErr && unlinkErr.code !== 'ENOENT') {
                            console.error('Error deleting old image file:', unlinkErr.message);
                        }
                    });
                }
                
                res.json({ success: true });
            }
        );
    });
});

// DELETE /api/products/:id  — remove a product from the catalog
app.delete('/api/products/:id', (req, res) => {
    const productId = req.params.id;
    // Get the product's image first so we can delete it
    db.get(`SELECT image FROM products WHERE id = ?`, [productId], (err, row) => {
        const imageFile = row ? row.image : null;
        
        // Nullify the FK in transaction_items so we keep history, then delete the product
        db.run(`UPDATE transaction_items SET product_id = NULL WHERE product_id = ?`, [productId], (err) => {
            if (err) console.error('Error nullifying transaction_items FK:', err.message);
            db.run(`DELETE FROM products WHERE id = ?`, [productId], function (err) {
                if (err) return res.status(500).json({ success: false, message: 'Failed to delete product' });
                if (this.changes === 0) return res.status(404).json({ success: false, message: 'Product not found' });
                
                // If product had an image, delete it from disk
                if (imageFile) {
                    const fullPath = path.join(publicDir, imageFile);
                    fs.unlink(fullPath, (unlinkErr) => {
                        if (unlinkErr && unlinkErr.code !== 'ENOENT') {
                            console.error('Error deleting image file:', unlinkErr.message);
                        }
                    });
                }
                
                res.json({ success: true });
            });
        });
    });
});

// GET  /api/cashiers  — all cashiers
app.get('/api/cashiers', (req, res) => {
    db.all("SELECT * FROM cashiers ORDER BY name", [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Failed to retrieve cashiers' });
        res.json({ success: true, data: rows });
    });
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
