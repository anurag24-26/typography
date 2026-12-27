require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const { APP_PASSWORD, JWT_SECRET, MONGODB_URI, PORT, APP_KEY } = process.env;

// Mobile app sends x-app-key (no password). Web uses the password + JWT.
function isApp(req) {
  const k = req.headers['x-app-key'];
  if (!APP_KEY || typeof k !== 'string') return false;
  const a = crypto.createHash('sha256').update(k).digest();
  const b = crypto.createHash('sha256').update(APP_KEY).digest();
  return crypto.timingSafeEqual(a, b);
}

if (!APP_PASSWORD || !JWT_SECRET || !MONGODB_URI) {
  console.error('Missing required env vars. Check your .env file.');
  process.exit(1);
}

mongoose.connect(MONGODB_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));

// ---- Schema ----
const fileSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    content: { type: String, required: true },
    tag: { type: String, default: 'NOTE', trim: true, uppercase: true },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true } // automatically manages createdAt and updatedAt
);
const FileModel = mongoose.model('File', fileSchema);

// ---- Auth middleware ----
function auth(req, res, next) {
  if (isApp(req)) return next();
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// ---- Routes ----

// Login
app.post('/api/login', (req, res) => {
  const { password } = req.body;
  if (password !== APP_PASSWORD) {
    return res.status(401).json({ error: 'Wrong password' });
  }
  const token = jwt.sign({ ok: true }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token });
});

// List files (pinned first, then newest updated), with a short preview for the cards.
// Notes whose name or tag looks secret never send a preview.
const SECRET_NOTE = /recover|password|passwd|secret|token|api.?key|otp|\.env|credential|private/i;

app.get('/api/files', auth, async (req, res) => {
  const files = await FileModel.aggregate([
    { $sort: { pinned: -1, updatedAt: -1 } },
    {
      $project: {
        name: 1, tag: 1, pinned: 1, createdAt: 1, updatedAt: 1,
        preview: { $substrCP: ['$content', 0, 260] },
      },
    },
  ]);
  for (const f of files) {
    if (SECRET_NOTE.test(`${f.name} ${f.tag}`)) {
      f.preview = '';
      f.secret = true;
    }
  }
  res.json(files);
});

// Get single file (with content)
app.get('/api/files/:id', auth, async (req, res) => {
  try {
    const file = await FileModel.findById(req.params.id);
    if (!file) return res.status(404).json({ error: 'Not found' });
    res.json(file);
  } catch {
    res.status(400).json({ error: 'Invalid ID' });
  }
});

// Create new text file
app.post('/api/files', auth, async (req, res) => {
  const { name, content, tag, pinned } = req.body;
  if (!name || content === undefined) {
    return res.status(400).json({ error: 'name and content are required' });
  }
  const file = await FileModel.create({
    name,
    content,
    tag: tag || 'NOTE',
    pinned: !!pinned,
  });
  res.json(file);
});

// Update / Edit existing file (or toggle pin)
app.put('/api/files/:id', auth, async (req, res) => {
  try {
    const { name, content, tag, pinned } = req.body;
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (content !== undefined) updates.content = content;
    if (tag !== undefined) updates.tag = tag || 'NOTE';
    if (pinned !== undefined) updates.pinned = pinned;

    const file = await FileModel.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true }
    );
    if (!file) return res.status(404).json({ error: 'Not found' });
    res.json(file);
  } catch {
    res.status(400).json({ error: 'Update failed' });
  }
});

// Delete a file
app.delete('/api/files/:id', auth, async (req, res) => {
  await FileModel.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// ---- Claude connector ----
require('./mcp')(app, FileModel, process.env.MCP_SECRET);

const port = PORT || 3000;
app.listen(port, () => console.log(`Server running on port ${port}`));
