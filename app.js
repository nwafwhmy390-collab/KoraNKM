const express = require('express');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
require('dotenv').config();

const app = express();
const JWT_SECRET = process.env.JWT_SECRET;
const IS_VERCEL = Boolean(process.env.VERCEL);
// Vercel functions can only write to /tmp. This is ephemeral; use a managed DB for production data.
const DATA_DIR = IS_VERCEL ? '/tmp/korankm-data' : path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_PROMPT = 4000;

if (process.env.NODE_ENV === 'production' && (!JWT_SECRET || JWT_SECRET.length < 32)) {
  throw new Error('Production requires JWT_SECRET with at least 32 characters.');
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '32kb' }));
app.use(express.static(PUBLIC_DIR, { index: false, maxAge: '1h' }));

const freshDb = () => ({ users: [], articles: [], revisions: [], developmentTasks: [], audit: [] });
async function readDb() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try { return { ...freshDb(), ...JSON.parse(await fs.readFile(DB_FILE, 'utf8')) }; }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    let db = freshDb();
    // Seed Vercel's temporary storage with the checked-in demo data on cold start.
    try { db = { ...db, ...JSON.parse(await fs.readFile(path.join(__dirname, 'data', 'db.json'), 'utf8')) }; }
    catch (seedError) { if (seedError.code !== 'ENOENT') throw seedError; }
    await writeDb(db);
    return db;
  }
}
async function writeDb(db) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
  await fs.rename(tmp, DB_FILE);
}
async function ensureDeveloper() {
  const email = process.env.DEVELOPER_EMAIL?.trim().toLowerCase();
  const password = process.env.DEVELOPER_PASSWORD;
  if (!email || !password) return;
  if (password.length < 14) throw new Error('DEVELOPER_PASSWORD must be at least 14 characters.');
  const db = await readDb();
  const exists = db.users.some((u) => u.role === 'DEVELOPER');
  if (!exists) {
    db.users.push({ id: crypto.randomUUID(), email, passwordHash: await bcrypt.hash(password, 12), role: 'DEVELOPER', createdAt: new Date().toISOString() });
    await writeDb(db);
  }
}
function signToken(user) { return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET || 'local-development-only-change-this-secret', { expiresIn: '8h' }); }
function auth(req, res, next) {
  const token = req.cookies?.korankm_session || req.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'سجّل الدخول أولاً.' });
  try { req.claims = jwt.verify(token, JWT_SECRET || 'local-development-only-change-this-secret'); next(); }
  catch { res.status(401).json({ error: 'انتهت الجلسة، سجّل الدخول مجدداً.' }); }
}
async function developerOnly(req, res, next) {
  if (req.claims?.role !== 'DEVELOPER') return res.status(403).json({ error: 'هذه المساحة متاحة لحساب المطور فقط.' });
  const db = await readDb();
  const user = db.users.find((u) => u.id === req.claims.sub && u.role === 'DEVELOPER');
  if (!user) return res.status(403).json({ error: 'صلاحية المطور غير متاحة.' });
  req.user = user;
  next();
}
async function audit(db, user, action, detail = '') {
  db.audit.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), actor: user.email, action, detail: String(detail).slice(0, 300) });
  db.audit = db.audit.slice(0, 200);
}

app.use((req, _res, next) => {
  req.cookies = {};
  for (const part of (req.get('cookie') || '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key) req.cookies[key] = decodeURIComponent(value.join('='));
  }
  next();
});
// Prepare on cold starts before serving API requests. Vercel may discard /tmp at any time.
const ready = ensureDeveloper();
app.use(async (_req, _res, next) => { try { await ready; next(); } catch (error) { next(error); } });

app.get('/health', (_req, res) => res.json({ ok: true, service: 'KoraNKM' }));
app.get('/', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
app.get('/studio', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'studio.html')));
app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password || email.length > 200 || password.length > 200) return res.status(400).json({ error: 'تحقق من البريد وكلمة المرور.' });
  const db = await readDb();
  const user = db.users.find((u) => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
  const token = signToken(user);
  res.setHeader('Set-Cookie', `korankm_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  res.json({ ok: true, role: user.role, redirect: user.role === 'DEVELOPER' ? '/studio' : '/' });
});
app.post('/api/auth/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'korankm_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/auth/me', auth, async (req, res) => {
  const db = await readDb();
  const user = db.users.find((u) => u.id === req.claims.sub);
  if (!user) return res.status(401).json({ error: 'الحساب غير متاح.' });
  res.json({ email: user.email, role: user.role });
});
app.get('/api/articles', async (_req, res) => {
  const db = await readDb();
  res.json(db.articles.slice(0, 50).map(({ id, title, summary, category, author, createdAt }) => ({ id, title, summary, category, author, createdAt })));
});
app.get('/api/studio/overview', auth, developerOnly, async (req, res) => {
  const db = await readDb();
  res.json({ project: 'KoraNKM', aiConfigured: Boolean(process.env.AI_API_KEY && process.env.AI_API_URL), tasks: db.developmentTasks.slice(0, 30), audit: db.audit.slice(0, 50), files: ['server.js', 'app.js', 'public/index.html', 'public/app.js', 'public/styles.css', 'public/studio.html', 'data/db.json'] });
});
app.post('/api/studio/ai', auth, developerOnly, async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  if (!prompt || prompt.length > MAX_PROMPT) return res.status(400).json({ error: `اكتب طلباً من 1 إلى ${MAX_PROMPT} حرف.` });
  const db = await readDb();
  const task = { id: crypto.randomUUID(), prompt, status: 'queued', createdAt: new Date().toISOString(), proposal: null };
  db.developmentTasks.unshift(task);
  await audit(db, req.user, 'ai_request', prompt.slice(0, 150));
  await writeDb(db);
  if (!process.env.AI_API_KEY || !process.env.AI_API_URL) {
    task.status = 'needs_configuration';
    task.proposal = 'لم يتم ضبط مزود AI بعد. أضف AI_API_URL وAI_API_KEY وAI_MODEL إلى إعدادات الخادم.';
    await writeDb(db);
    return res.json({ task });
  }
  try {
    const endpoint = new URL(process.env.AI_API_URL);
    if (endpoint.protocol !== 'https:' && process.env.NODE_ENV === 'production') throw new Error('AI endpoint must use HTTPS in production.');
    const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.AI_API_KEY}` }, body: JSON.stringify({ model: process.env.AI_MODEL || 'gpt-4o-mini', messages: [
      { role: 'system', content: 'أنت مساعد تطوير لمشروع KoraNKM. قدم تحليلاً وخطة وتغييرات مقترحة كنص فقط. لا تطلب أسراراً، لا تغيّر صلاحيات المالك أو حساب المطور الرئيسي، لا تنفذ أوامر shell. كل اقتراح يحتاج موافقة بشرية.' },
      { role: 'user', content: prompt }
    ], temperature: 0.2 }) });
    if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
    const body = await response.json();
    task.status = 'proposal_ready';
    task.proposal = String(body.choices?.[0]?.message?.content || 'لم يرجع المزود محتوى مقترحاً.').slice(0, 12000);
  } catch (error) {
    task.status = 'provider_error';
    task.proposal = 'تعذر الاتصال بمزود الذكاء الاصطناعي. تحقق من إعدادات الخادم وسجلات الاستضافة.';
    console.error('AI provider request failed:', error.message);
  }
  await writeDb(db);
  res.json({ task });
});
app.post('/api/studio/tasks/:id/approve', auth, developerOnly, async (req, res) => {
  const db = await readDb();
  const task = db.developmentTasks.find((item) => item.id === req.params.id);
  if (!task) return res.status(404).json({ error: 'المهمة غير موجودة.' });
  task.status = 'approved_for_manual_implementation';
  task.approvedAt = new Date().toISOString();
  await audit(db, req.user, 'manual_approval', task.id);
  await writeDb(db);
  res.json({ ok: true, task });
});
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'حدث خطأ داخلي.' });
});

app.locals.ready = ready;
module.exports = app;
