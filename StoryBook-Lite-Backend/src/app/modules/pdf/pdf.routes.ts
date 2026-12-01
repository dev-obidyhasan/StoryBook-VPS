import { Router } from 'express';
import multer from 'multer';
import { PDFController } from './pdf.controller';
import { AuthMiddleware } from '../../middlewares/auth.middleware';

const router = Router();

// Configure multer to use memory storage (no disk write)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB per image
  },
});

// All PDF routes require authentication
router.use(AuthMiddleware.authenticateJWT);

// POST /api/v1/pdf/generate/:id — generate PDF from template and uploaded images
// We accept any number of files with any field name (frontend should send image_1, image_2, etc)
router.post('/generate/:id', upload.any(), PDFController.generatePDF);

export const PDFRouter = router;
