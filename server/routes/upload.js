const express = require('express');
const router = express.Router();
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('cloudinary').v2;

// 1. Authenticate with your free Cloudinary account
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// 2. Tell Multer to send files straight to Cloudinary instead of local storage
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'task-manager-uploads',
    allowed_formats: ['jpg', 'png', 'jpeg', 'pdf'] // Add or remove formats as needed
  },
});

const upload = multer({ storage: storage });

// 3. The actual upload endpoint
router.post('/', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  // Cloudinary generates a permanent URL for your database
  res.json({ imageUrl: req.file.path });
});

module.exports = router;