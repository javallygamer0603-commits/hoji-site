const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const nodemailer = require('nodemailer');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripe = stripeSecretKey ? require('stripe')(stripeSecretKey) : null;

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'hoji-secret-change-in-production';
const DB_PATH = path.join(__dirname, 'data', 'hoji.db');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const LESSONS_DIR = path.join(UPLOADS_DIR, 'lessons');

for (const dir of [path.join(__dirname, 'data'), UPLOADS_DIR, LESSONS_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, LESSONS_DIR),
  filename: (_req, file, cb) => {
    const safeBase = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safeBase}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /video\/(mp4|webm|quicktime|x-matroska)/.test(file.mimetype);
    cb(ok ? null : new Error('Formato de video invalido'), ok);
  }
});

let db;

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(__dirname));

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sanitizeText(value, max = 255) {
  return String(value || '').trim().slice(0, max);
}

function createToken(user) {
  return jwt.sign({ id: user.id, email: user.email, role: user.role, name: user.name }, JWT_SECRET, {
    expiresIn: '7d'
  });
}

function setAuthCookie(res, token) {
  res.cookie('hoji_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

function createRateLimiter(maxRequests, windowMs) {
  const memory = new Map();

  return (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const current = memory.get(key) || { count: 0, resetAt: now + windowMs };

    if (now > current.resetAt) {
      memory.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    current.count += 1;
    memory.set(key, current);

    if (current.count > maxRequests) {
      return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em instantes.' });
    }

    return next();
  };
}

const loginLimiter = createRateLimiter(8, 15 * 60 * 1000);
const resetLimiter = createRateLimiter(5, 15 * 60 * 1000);
const leadLimiter = createRateLimiter(10, 10 * 60 * 1000);

async function authMiddleware(req, res, next) {
  try {
    const token = req.cookies.hoji_token;
    if (!token) return res.status(401).json({ error: 'Nao autenticado' });

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await db.get('SELECT id, name, email, role FROM users WHERE id = ?', decoded.id);
    if (!user) return res.status(401).json({ error: 'Usuario invalido' });

    req.user = user;
    next();
  } catch (_error) {
    res.status(401).json({ error: 'Sessao invalida' });
  }
}

function adminMiddleware(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Acesso restrito ao administrador' });
  }
  next();
}

function parseCartItems(items) {
  if (!Array.isArray(items) || items.length === 0) return null;

  const parsed = items
    .map((item) => ({
      name: sanitizeText(item.name, 150),
      price: Number(item.price),
      quantity: Number(item.quantity)
    }))
    .filter((item) => item.name && item.price > 0 && item.quantity > 0 && item.quantity <= 999);

  return parsed.length ? parsed : null;
}

function computeTotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function createResetToken() {
  return crypto.randomBytes(24).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function runAlter(sql) {
  try {
    await db.run(sql);
  } catch (_error) {
    // ignore when already exists
  }
}

async function createDefaultAdmin() {
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@hoji.com';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin1234';

  const adminExists = await db.get('SELECT id FROM users WHERE email = ?', adminEmail);
  if (adminExists) return;

  const hash = await bcrypt.hash(adminPassword, 10);
  await db.run(
    'INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, datetime("now"))',
    ['Administrador Hoji', adminEmail, hash, 'admin']
  );
}

async function seedLessons() {
  const row = await db.get('SELECT COUNT(*) as c FROM lessons');
  if (row.c > 0) return;

  const defaults = [
    ['lesson-1', 'Aula 1: Posicionamento Digital', '', 1],
    ['lesson-2', 'Aula 2: Trafego Pago sem Desperdicio', '', 1],
    ['lesson-3', 'Aula 3: Conteudo que Gera Leads', '', 1],
    ['lesson-4', 'Aula 4: Funil de Conversao Rapido', '', 1],
    ['lesson-5', 'Aula 5: Escala e Metricas de Crescimento', '', 1]
  ];

  for (const lesson of defaults) {
    await db.run(
      'INSERT INTO lessons (lesson_id, title, video_url, is_published, created_at) VALUES (?, ?, ?, ?, datetime("now"))',
      lesson
    );
  }
}

async function seedCoupons() {
  const row = await db.get('SELECT COUNT(*) as c FROM coupons');
  if (row.c > 0) return;

  await db.run(
    'INSERT INTO coupons (code, type, value, active, created_at) VALUES (?, ?, ?, 1, datetime("now"))',
    ['HOJI10', 'percent', 10]
  );
  await db.run(
    'INSERT INTO coupons (code, type, value, active, created_at) VALUES (?, ?, ?, 1, datetime("now"))',
    ['BEMVINDO50', 'fixed', 50]
  );
}

async function initDb() {
  db = await open({ filename: DB_PATH, driver: sqlite3.Database });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'client',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      buyer_name TEXT NOT NULL,
      buyer_email TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      total REAL NOT NULL,
      discount_total REAL NOT NULL DEFAULT 0,
      coupon_code TEXT,
      status TEXT NOT NULL DEFAULT 'novo',
      items_json TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      stripe_session_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS course_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      lesson_id TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, lesson_id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lesson_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      video_url TEXT NOT NULL DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      value REAL NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversion_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      event_name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      source_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  await runAlter('ALTER TABLE orders ADD COLUMN discount_total REAL NOT NULL DEFAULT 0');
  await runAlter('ALTER TABLE orders ADD COLUMN coupon_code TEXT');
  await runAlter('ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT "pending"');
  await runAlter('ALTER TABLE orders ADD COLUMN stripe_session_id TEXT');

  await createDefaultAdmin();
  await seedLessons();
  await seedCoupons();
}

function getMailer() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || 'no-reply@hoji.com';

  if (!host || !user || !pass) return null;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });

  return { transporter, from };
}

async function applyCouponToSubtotal(code, subtotal) {
  const cleanCode = sanitizeText(code, 40).toUpperCase();
  if (!cleanCode) return { discount: 0, couponCode: null };

  const coupon = await db.get('SELECT code, type, value, active FROM coupons WHERE code = ?', cleanCode);
  if (!coupon || !coupon.active) return { discount: 0, couponCode: null };

  let discount = 0;
  if (coupon.type === 'percent') discount = subtotal * (coupon.value / 100);
  if (coupon.type === 'fixed') discount = coupon.value;

  discount = Math.max(0, Math.min(discount, subtotal));
  return { discount, couponCode: coupon.code };
}

async function resolveUserIdFromToken(req) {
  const token = req.cookies.hoji_token;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return decoded.id || null;
  } catch (_error) {
    return null;
  }
}

async function getPublishedLessons() {
  return db.all('SELECT lesson_id AS id, title, video_url, id AS sort_id FROM lessons WHERE is_published = 1 ORDER BY sort_id ASC');
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const name = sanitizeText(req.body.name, 120);
    const email = sanitizeText(req.body.email, 180).toLowerCase();
    const password = String(req.body.password || '');

    if (!name || !validateEmail(email) || password.length < 4) {
      return res.status(400).json({ error: 'Preencha nome, e-mail e senha valida' });
    }

    const existing = await db.get('SELECT id FROM users WHERE email = ?', email);
    if (existing) return res.status(409).json({ error: 'E-mail ja cadastrado' });

    const hash = await bcrypt.hash(password, 10);
    const result = await db.run(
      'INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, datetime("now"))',
      [name, email, hash, 'client']
    );

    const user = { id: result.lastID, name, email, role: 'client' };
    setAuthCookie(res, createToken(user));
    res.status(201).json({ user });
  } catch (_error) {
    res.status(500).json({ error: 'Erro ao registrar usuario' });
  }
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  try {
    const email = sanitizeText(req.body.email, 180).toLowerCase();
    const password = String(req.body.password || '');

    const user = await db.get('SELECT id, name, email, role, password_hash FROM users WHERE email = ?', email);
    if (!user) return res.status(401).json({ error: 'Credenciais invalidas' });

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) return res.status(401).json({ error: 'Credenciais invalidas' });

    const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    setAuthCookie(res, createToken(safeUser));
    res.json({ user: safeUser });
  } catch (_error) {
    res.status(500).json({ error: 'Erro ao fazer login' });
  }
});

app.post('/api/auth/forgot-password', resetLimiter, async (req, res) => {
  const email = sanitizeText(req.body.email, 180).toLowerCase();
  if (!validateEmail(email)) return res.status(400).json({ error: 'Informe um e-mail valido' });

  const user = await db.get('SELECT id, email FROM users WHERE email = ?', email);
  if (!user) return res.json({ ok: true });

  const token = createResetToken();
  const tokenHash = hashToken(token);

  await db.run(
    'INSERT INTO password_resets (user_id, token_hash, expires_at, used, created_at) VALUES (?, ?, datetime("now", "+30 minutes"), 0, datetime("now"))',
    [user.id, tokenHash]
  );

  const resetLink = `${req.protocol}://${req.get('host')}/reset-password.html?token=${token}`;
  const mailer = getMailer();

  if (mailer) {
    await mailer.transporter.sendMail({
      from: mailer.from,
      to: user.email,
      subject: 'Recuperacao de senha - Hoji',
      text: `Use este link para redefinir sua senha: ${resetLink}`
    });
  } else {
    console.log('Reset link (sem SMTP configurado):', resetLink);
  }

  res.json({ ok: true });
});

app.post('/api/auth/reset-password', resetLimiter, async (req, res) => {
  const token = sanitizeText(req.body.token, 200);
  const newPassword = String(req.body.newPassword || '');

  if (!token || newPassword.length < 4) {
    return res.status(400).json({ error: 'Dados invalidos para redefinir senha' });
  }

  const tokenHash = hashToken(token);
  const reset = await db.get(
    `SELECT id, user_id FROM password_resets
     WHERE token_hash = ? AND used = 0 AND expires_at > datetime("now")
     ORDER BY id DESC LIMIT 1`,
    tokenHash
  );

  if (!reset) return res.status(400).json({ error: 'Token invalido ou expirado' });

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, reset.user_id]);
  await db.run('UPDATE password_resets SET used = 1 WHERE id = ?', [reset.id]);

  res.json({ ok: true });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('hoji_token');
  res.json({ ok: true });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({ user: req.user });
});

app.get('/api/lessons', async (_req, res) => {
  const lessons = await getPublishedLessons();
  res.json({ lessons: lessons.map(({ sort_id, ...rest }) => rest) });
});

app.get('/api/progress', authMiddleware, async (req, res) => {
  const rows = await db.all('SELECT lesson_id, completed FROM course_progress WHERE user_id = ?', req.user.id);
  const progress = rows.reduce((acc, row) => {
    acc[row.lesson_id] = Boolean(row.completed);
    return acc;
  }, {});

  res.json({ progress });
});

app.put('/api/progress', authMiddleware, async (req, res) => {
  const lessonId = sanitizeText(req.body.lessonId, 80);
  const completed = req.body.completed ? 1 : 0;
  const lessons = await getPublishedLessons();
  const index = lessons.findIndex((lesson) => lesson.id === lessonId);

  if (index < 0) return res.status(400).json({ error: 'Aula invalida' });

  if (completed === 1 && index > 0) {
    const prevLessonId = lessons[index - 1].id;
    const prev = await db.get(
      'SELECT completed FROM course_progress WHERE user_id = ? AND lesson_id = ?',
      [req.user.id, prevLessonId]
    );

    if (!prev || !prev.completed) {
      return res.status(400).json({ error: 'Conclua a aula anterior antes de continuar.' });
    }
  }

  await db.run(
    `INSERT INTO course_progress (user_id, lesson_id, completed, updated_at)
     VALUES (?, ?, ?, datetime("now"))
     ON CONFLICT(user_id, lesson_id)
     DO UPDATE SET completed = excluded.completed, updated_at = datetime("now")`,
    [req.user.id, lessonId, completed]
  );

  res.json({ ok: true });
});

app.get('/api/certificate', authMiddleware, async (req, res) => {
  const lessons = await getPublishedLessons();
  const doneRows = await db.all('SELECT lesson_id FROM course_progress WHERE user_id = ? AND completed = 1', req.user.id);
  const done = new Set(doneRows.map((row) => row.lesson_id));
  const eligible = lessons.length > 0 && lessons.every((lesson) => done.has(lesson.id));

  if (!eligible) {
    return res.status(400).json({ error: 'Certificado disponivel somente apos concluir todas as aulas.' });
  }

  const certificateId = crypto.createHash('md5').update(`${req.user.id}:${new Date().toISOString().slice(0, 10)}`).digest('hex').slice(0, 10).toUpperCase();

  res.json({
    eligible: true,
    name: req.user.name,
    date: new Date().toISOString(),
    certificateId
  });
});

app.post('/api/leads', leadLimiter, async (req, res) => {
  try {
    const name = sanitizeText(req.body.name, 120);
    const email = sanitizeText(req.body.email, 180).toLowerCase();
    const phone = sanitizeText(req.body.phone, 60);
    const message = sanitizeText(req.body.message, 1000);
    const website = sanitizeText(req.body.website, 255);

    // honeypot anti-spam
    if (website) return res.status(201).json({ ok: true });

    if (!name || !validateEmail(email) || !phone || message.length < 5) {
      return res.status(400).json({ error: 'Preencha os campos corretamente' });
    }

    await db.run(
      'INSERT INTO leads (name, email, phone, message, created_at) VALUES (?, ?, ?, ?, datetime("now"))',
      [name, email, phone, message]
    );

    res.status(201).json({ ok: true });
  } catch (_error) {
    res.status(500).json({ error: 'Erro ao salvar lead' });
  }
});

app.post('/api/events', async (req, res) => {
  try {
    const userId = await resolveUserIdFromToken(req);
    const eventName = sanitizeText(req.body.event, 80);
    const sourcePath = sanitizeText(req.body.path || req.get('referer') || '', 255);
    const payload = req.body.data && typeof req.body.data === 'object' ? req.body.data : {};
    const payloadJson = JSON.stringify(payload).slice(0, 2000);

    if (!eventName) return res.status(400).json({ error: 'Evento invalido' });

    await db.run(
      'INSERT INTO conversion_events (user_id, event_name, payload_json, source_path, created_at) VALUES (?, ?, ?, ?, datetime("now"))',
      [userId, eventName, payloadJson, sourcePath || '/',]
    );

    res.status(201).json({ ok: true });
  } catch (_error) {
    res.status(500).json({ error: 'Erro ao registrar evento' });
  }
});

app.post('/api/coupons/validate', async (req, res) => {
  const items = parseCartItems(req.body.items);
  const couponCode = sanitizeText(req.body.couponCode, 40);
  if (!items) return res.status(400).json({ error: 'Carrinho invalido' });

  const subtotal = computeTotal(items);
  const coupon = await applyCouponToSubtotal(couponCode, subtotal);

  res.json({
    valid: Boolean(coupon.couponCode),
    couponCode: coupon.couponCode,
    subtotal,
    discount: coupon.discount,
    total: subtotal - coupon.discount
  });
});

app.post('/api/orders', async (req, res) => {
  try {
    const userId = await resolveUserIdFromToken(req);
    const buyerName = sanitizeText(req.body.buyerName, 120);
    const buyerEmail = sanitizeText(req.body.buyerEmail, 180).toLowerCase();
    const paymentMethod = sanitizeText(req.body.paymentMethod, 50);
    const couponCode = sanitizeText(req.body.couponCode, 40);
    const items = parseCartItems(req.body.items);

    if (!buyerName || !validateEmail(buyerEmail) || !paymentMethod || !items) {
      return res.status(400).json({ error: 'Dados do pedido invalidos' });
    }

    const subtotal = computeTotal(items);
    const coupon = await applyCouponToSubtotal(couponCode, subtotal);
    const total = subtotal - coupon.discount;

    const result = await db.run(
      `INSERT INTO orders (
        user_id, buyer_name, buyer_email, payment_method, total, discount_total, coupon_code, status, items_json, payment_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime("now"))`,
      [userId, buyerName, buyerEmail, paymentMethod, total, coupon.discount, coupon.couponCode, 'novo', JSON.stringify(items), 'pending']
    );

    res.status(201).json({ ok: true, orderId: result.lastID, total, discount: coupon.discount });
  } catch (_error) {
    res.status(500).json({ error: 'Erro ao salvar pedido' });
  }
});

app.get('/api/orders/my', authMiddleware, async (req, res) => {
  const rows = await db.all(
    'SELECT id, payment_method, total, discount_total, coupon_code, status, payment_status, created_at, items_json FROM orders WHERE user_id = ? ORDER BY id DESC',
    req.user.id
  );

  res.json({
    orders: rows.map((row) => ({
      ...row,
      items: JSON.parse(row.items_json)
    }))
  });
});

app.post('/api/payments/stripe/checkout', async (req, res) => {
  try {
    if (!stripe) return res.status(400).json({ error: 'Stripe nao configurado no servidor' });

    const userId = await resolveUserIdFromToken(req);
    const buyerName = sanitizeText(req.body.buyerName, 120);
    const buyerEmail = sanitizeText(req.body.buyerEmail, 180).toLowerCase();
    const couponCode = sanitizeText(req.body.couponCode, 40);
    const items = parseCartItems(req.body.items);

    if (!buyerName || !validateEmail(buyerEmail) || !items) {
      return res.status(400).json({ error: 'Dados invalidos para checkout' });
    }

    const subtotal = computeTotal(items);
    const coupon = await applyCouponToSubtotal(couponCode, subtotal);
    const total = subtotal - coupon.discount;

    const order = await db.run(
      `INSERT INTO orders (
        user_id, buyer_name, buyer_email, payment_method, total, discount_total, coupon_code, status, items_json, payment_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime("now"))`,
      [userId, buyerName, buyerEmail, 'Cartao', total, coupon.discount, coupon.couponCode, 'aguardando_pagamento', JSON.stringify(items), 'pending']
    );

    const lineItems = items.map((item) => ({
      quantity: item.quantity,
      price_data: {
        currency: 'brl',
        product_data: { name: item.name },
        unit_amount: Math.round(item.price * 100)
      }
    }));

    if (coupon.discount > 0) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: 'brl',
          product_data: { name: `Desconto ${coupon.couponCode}` },
          unit_amount: -Math.round(coupon.discount * 100)
        }
      });
    }

    const origin = `${req.protocol}://${req.get('host')}`;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: buyerEmail,
      line_items: lineItems,
      success_url: `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?checkout=cancel`
    });

    await db.run('UPDATE orders SET stripe_session_id = ? WHERE id = ?', [session.id, order.lastID]);
    res.json({ url: session.url, orderId: order.lastID });
  } catch (_error) {
    res.status(500).json({ error: 'Falha ao iniciar checkout Stripe' });
  }
});

app.post('/api/payments/stripe/confirm', async (req, res) => {
  try {
    if (!stripe) return res.status(400).json({ error: 'Stripe nao configurado no servidor' });

    const sessionId = sanitizeText(req.body.sessionId, 200);
    if (!sessionId) return res.status(400).json({ error: 'SessionId ausente' });

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const paid = session.payment_status === 'paid';

    await db.run(
      'UPDATE orders SET payment_status = ?, status = ? WHERE stripe_session_id = ?',
      [paid ? 'paid' : 'pending', paid ? 'em_andamento' : 'aguardando_pagamento', sessionId]
    );

    res.json({ ok: true, paid });
  } catch (_error) {
    res.status(500).json({ error: 'Falha ao confirmar pagamento Stripe' });
  }
});

app.get('/api/admin/orders', authMiddleware, adminMiddleware, async (_req, res) => {
  const rows = await db.all(
    `SELECT o.id, o.buyer_name, o.buyer_email, o.payment_method, o.total, o.discount_total, o.coupon_code, o.status, o.items_json, o.created_at,
            o.payment_status, o.stripe_session_id, u.email AS user_email
     FROM orders o
     LEFT JOIN users u ON u.id = o.user_id
     ORDER BY o.id DESC`
  );

  res.json({
    orders: rows.map((row) => ({
      ...row,
      items: JSON.parse(row.items_json)
    }))
  });
});

app.patch('/api/admin/orders/:id/status', authMiddleware, adminMiddleware, async (req, res) => {
  const id = Number(req.params.id);
  const status = sanitizeText(req.body.status, 40);
  const allowed = ['novo', 'aguardando_pagamento', 'em_andamento', 'concluido', 'cancelado'];

  if (!allowed.includes(status)) return res.status(400).json({ error: 'Status invalido' });

  await db.run('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
  res.json({ ok: true });
});

app.get('/api/admin/leads', authMiddleware, adminMiddleware, async (_req, res) => {
  const leads = await db.all('SELECT * FROM leads ORDER BY id DESC');
  res.json({ leads });
});

app.get('/api/admin/users', authMiddleware, adminMiddleware, async (_req, res) => {
  const users = await db.all('SELECT id, name, email, role, created_at FROM users ORDER BY id DESC');
  res.json({ users });
});

app.get('/api/admin/lessons', authMiddleware, adminMiddleware, async (_req, res) => {
  const lessons = await db.all('SELECT id, lesson_id, title, video_url, is_published, created_at FROM lessons ORDER BY id ASC');
  res.json({ lessons });
});

app.post('/api/admin/lessons', authMiddleware, adminMiddleware, async (req, res) => {
  const lessonId = sanitizeText(req.body.lessonId, 80) || `lesson-${Date.now()}`;
  const title = sanitizeText(req.body.title, 160);
  const videoUrl = sanitizeText(req.body.videoUrl, 500);
  const isPublished = req.body.isPublished ? 1 : 0;

  if (!title) return res.status(400).json({ error: 'Titulo da aula e obrigatorio' });

  await db.run(
    'INSERT INTO lessons (lesson_id, title, video_url, is_published, created_at) VALUES (?, ?, ?, ?, datetime("now"))',
    [lessonId, title, videoUrl, isPublished]
  );

  res.status(201).json({ ok: true });
});

app.patch('/api/admin/lessons/:id', authMiddleware, adminMiddleware, async (req, res) => {
  const id = Number(req.params.id);
  const title = sanitizeText(req.body.title, 160);
  const videoUrl = sanitizeText(req.body.videoUrl, 500);
  const isPublished = req.body.isPublished ? 1 : 0;

  if (!title) return res.status(400).json({ error: 'Titulo da aula e obrigatorio' });

  await db.run('UPDATE lessons SET title = ?, video_url = ?, is_published = ? WHERE id = ?', [title, videoUrl, isPublished, id]);
  res.json({ ok: true });
});

app.delete('/api/admin/lessons/:id', authMiddleware, adminMiddleware, async (req, res) => {
  const id = Number(req.params.id);
  await db.run('DELETE FROM lessons WHERE id = ?', [id]);
  res.json({ ok: true });
});

app.post('/api/admin/uploads/lesson-video', authMiddleware, adminMiddleware, upload.single('video'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Arquivo nao enviado' });
  res.status(201).json({ ok: true, url: `/uploads/lessons/${req.file.filename}` });
});

app.get('/api/admin/password-resets', authMiddleware, adminMiddleware, async (_req, res) => {
  const rows = await db.all(
    `SELECT pr.id, u.email, pr.expires_at, pr.used, pr.created_at
     FROM password_resets pr
     JOIN users u ON u.id = pr.user_id
     ORDER BY pr.id DESC LIMIT 100`
  );

  res.json({ resets: rows });
});

app.get('/api/admin/coupons', authMiddleware, adminMiddleware, async (_req, res) => {
  const coupons = await db.all('SELECT id, code, type, value, active, created_at FROM coupons ORDER BY id DESC');
  res.json({ coupons });
});

app.get('/api/admin/events', authMiddleware, adminMiddleware, async (_req, res) => {
  const events = await db.all(
    `SELECT ce.id, ce.event_name, ce.payload_json, ce.source_path, ce.created_at, u.email AS user_email
     FROM conversion_events ce
     LEFT JOIN users u ON u.id = ce.user_id
     ORDER BY ce.id DESC
     LIMIT 500`
  );

  res.json({
    events: events.map((entry) => ({
      ...entry,
      payload: JSON.parse(entry.payload_json || '{}')
    }))
  });
});

app.post('/api/admin/coupons', authMiddleware, adminMiddleware, async (req, res) => {
  const code = sanitizeText(req.body.code, 40).toUpperCase();
  const type = sanitizeText(req.body.type, 10);
  const value = Number(req.body.value);

  if (!code || !['percent', 'fixed'].includes(type) || Number.isNaN(value) || value <= 0) {
    return res.status(400).json({ error: 'Cupom invalido' });
  }

  await db.run(
    'INSERT INTO coupons (code, type, value, active, created_at) VALUES (?, ?, ?, 1, datetime("now"))',
    [code, type, value]
  );

  res.status(201).json({ ok: true });
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, stripeEnabled: Boolean(stripe) });
});

app.use((error, _req, res, _next) => {
  if (error && error.message === 'Formato de video invalido') {
    return res.status(400).json({ error: error.message });
  }

  if (error && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Arquivo muito grande. Limite: 200MB' });
  }

  return res.status(500).json({ error: 'Erro interno do servidor' });
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor Hoji rodando em http://localhost:${PORT}`);
      if (!stripe) console.log('Stripe desativado. Defina STRIPE_SECRET_KEY para habilitar checkout real.');
    });
  })
  .catch((error) => {
    console.error('Falha ao iniciar banco de dados:', error);
    process.exit(1);
  });
