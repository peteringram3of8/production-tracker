const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const db = require('./db');

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── ORDERS ───────────────────────────────────────────────────────

// Get all orders with full data
app.get('/api/orders', (req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  const result = orders.map(o => {
    const products = db.prepare('SELECT * FROM products WHERE order_id = ? ORDER BY sort_order').all(o.id);
    const productsWithStages = products.map(p => ({
      ...p,
      stages: db.prepare('SELECT * FROM stages WHERE product_id = ? ORDER BY sort_order').all(p.id)
    }));
    const contacts = db.prepare('SELECT * FROM contacts WHERE order_id = ? ORDER BY contact_date DESC').all(o.id);
    return { ...o, products: productsWithStages, contacts };
  });
  res.json(result);
});

// Create order
app.post('/api/orders', (req, res) => {
  const { id, customer, placed_date, etc_date, products } = req.body;
  if (!id || !customer || !placed_date || !etc_date) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  const existing = db.prepare('SELECT id FROM orders WHERE id = ?').get(id);
  if (existing) return res.status(400).json({ error: 'Order ID already exists' });

  const insertOrder = db.prepare('INSERT INTO orders (id, customer, placed_date, etc_date) VALUES (?, ?, ?, ?)');
  const insertProduct = db.prepare('INSERT INTO products (order_id, name, qty, sort_order) VALUES (?, ?, ?, ?)');
  const insertStage = db.prepare('INSERT INTO stages (product_id, name, etc_days, sort_order) VALUES (?, ?, ?, ?)');

  const run = db.transaction(() => {
    insertOrder.run(id, customer, placed_date, etc_date);
    (products || []).forEach((p, pi) => {
      const pr = insertProduct.run(id, p.name, p.qty || 1, pi);
      (p.stages || []).forEach((s, si) => {
        insertStage.run(pr.lastInsertRowid, s.name, s.etc_days || 1, si);
      });
    });
  });
  run();
  res.json({ success: true, id });
});

// Update order
app.put('/api/orders/:id', (req, res) => {
  const { customer, placed_date, etc_date } = req.body;
  db.prepare('UPDATE orders SET customer = ?, placed_date = ?, etc_date = ? WHERE id = ?')
    .run(customer, placed_date, etc_date, req.params.id);
  res.json({ success: true });
});

// Delete order
app.delete('/api/orders/:id', (req, res) => {
  db.prepare('DELETE FROM orders WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ─── STAGES ───────────────────────────────────────────────────────

// Update stage
app.put('/api/stages/:id', (req, res) => {
  const { done, started_date, actual_days } = req.body;
  const stage = db.prepare('SELECT * FROM stages WHERE id = ?').get(req.params.id);
  if (!stage) return res.status(404).json({ error: 'Stage not found' });

  const newDone = done !== undefined ? (done ? 1 : 0) : stage.done;
  const newStarted = started_date !== undefined ? started_date : stage.started_date;
  const newActual = actual_days !== undefined ? actual_days : stage.actual_days;

  db.prepare('UPDATE stages SET done = ?, started_date = ?, actual_days = ? WHERE id = ?')
    .run(newDone, newStarted, newActual, req.params.id);
  res.json({ success: true });
});

// ─── CONTACTS ─────────────────────────────────────────────────────

// Add contact
app.post('/api/contacts', (req, res) => {
  const { order_id, contact_date, notes, deliverable, deliverable_due } = req.body;
  if (!order_id || !contact_date) return res.status(400).json({ error: 'Missing required fields' });
  const r = db.prepare('INSERT INTO contacts (order_id, contact_date, notes, deliverable, deliverable_due) VALUES (?, ?, ?, ?, ?)')
    .run(order_id, contact_date, notes || '', deliverable || '', deliverable_due || null);
  res.json({ success: true, id: r.lastInsertRowid });
});

// Mark deliverable done
app.put('/api/contacts/:id', (req, res) => {
  const { deliverable_done, notes, deliverable, deliverable_due } = req.body;
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE contacts SET deliverable_done = ?, notes = ?, deliverable = ?, deliverable_due = ? WHERE id = ?')
    .run(
      deliverable_done !== undefined ? (deliverable_done ? 1 : 0) : c.deliverable_done,
      notes !== undefined ? notes : c.notes,
      deliverable !== undefined ? deliverable : c.deliverable,
      deliverable_due !== undefined ? deliverable_due : c.deliverable_due,
      req.params.id
    );
  res.json({ success: true });
});

// Delete contact
app.delete('/api/contacts/:id', (req, res) => {
  db.prepare('DELETE FROM contacts WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ─── CSV/EXCEL IMPORT ─────────────────────────────────────────────

app.post('/api/import', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    let rows = [];
    const ext = req.file.originalname.split('.').pop().toLowerCase();

    if (ext === 'csv') {
      const { parse } = require('csv-parse/sync');
      rows = parse(req.file.buffer.toString(), { columns: true, skip_empty_lines: true, trim: true });
    } else if (ext === 'xlsx' || ext === 'xls') {
      const XLSX = require('xlsx');
      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
    } else {
      return res.status(400).json({ error: 'Unsupported file type. Use CSV or XLSX.' });
    }

    // Map common Fishbowl column names flexibly
    const get = (row, ...keys) => {
      for (const k of keys) {
        const found = Object.keys(row).find(rk => rk.toLowerCase().replace(/[^a-z0-9]/g,'').includes(k.toLowerCase().replace(/[^a-z0-9]/g,'')));
        if (found && row[found]) return String(row[found]).trim();
      }
      return '';
    };

    const insertOrder = db.prepare('INSERT OR IGNORE INTO orders (id, customer, placed_date, etc_date) VALUES (?, ?, ?, ?)');
    const insertProduct = db.prepare('INSERT INTO products (order_id, name, qty, sort_order) VALUES (?, ?, ?, ?)');

    let imported = 0;
    const run = db.transaction(() => {
      rows.forEach((row, i) => {
        const orderId = get(row, 'ordernum', 'ordernumber', 'order', 'sonum', 'sonumber', 'id', 'number') || `IMP-${i+1}`;
        const customer = get(row, 'customer', 'customername', 'client', 'company', 'billto') || 'Unknown';
        const placedDate = get(row, 'date', 'orderdate', 'placeddate', 'issuedate', 'created') || new Date().toISOString().split('T')[0];
        const etcDate = get(row, 'duedate', 'deliverydate', 'requireddate', 'expecteddate', 'shipdate', 'eta') || '';
        const productName = get(row, 'product', 'productname', 'item', 'itemname', 'description', 'partname', 'part') || 'Imported product';
        const qty = parseInt(get(row, 'qty', 'quantity', 'qtyordered', 'ordered')) || 1;

        const fmtDate = (d) => {
          if (!d) return new Date(Date.now() + 14*86400000).toISOString().split('T')[0];
          if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
          const parsed = new Date(d);
          return isNaN(parsed) ? new Date(Date.now() + 14*86400000).toISOString().split('T')[0] : parsed.toISOString().split('T')[0];
        };

        const r = insertOrder.run(orderId, customer, fmtDate(placedDate), fmtDate(etcDate));
        if (r.changes > 0) {
          insertProduct.run(orderId, productName, qty, 0);
          imported++;
        }
      });
    });
    run();
    res.json({ success: true, imported, total: rows.length });
  } catch (e) {
    res.status(500).json({ error: 'Import failed: ' + e.message });
  }
});

// Catch-all: serve index.html for SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Production Tracker running on port ${PORT}`));
