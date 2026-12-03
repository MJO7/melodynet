const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');

// Uploaded images live beside the committed audio clips, so the existing
// /media static mount serves them with no extra route.
const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_BYTES = 5 * 1024 * 1024;          // 5 MB per image
const EXTENSION = {                          // allow-list by MIME type, not by request filename
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  // Random name: never reuse the client's filename, which could contain ".."
  filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${EXTENSION[file.mimetype]}`),
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!EXTENSION[file.mimetype]) {
      return cb(Object.assign(new Error('Only JPEG, PNG, WebP or GIF images are allowed'), { status: 400 }));
    }
    cb(null, true);
  },
});

const router = express.Router();

// POST /uploads  (multipart field "image", requires auth)
// Returns an absolute URL because posts validate image_url as an http(s) URL.
router.post('/uploads', requireAuth, (req, res) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: `Images can be up to ${MAX_BYTES / (1024 * 1024)} MB` });
      }
      return res.status(err.status || 400).json({ error: err.message });
    }
    if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

    const pathname = `/media/uploads/${req.file.filename}`;
    res.status(201).json({
      url: `${req.protocol}://${req.get('host')}${pathname}`,
      path: pathname,
      bytes: req.file.size,
    });
  });
});

module.exports = router;
