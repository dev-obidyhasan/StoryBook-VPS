import { Router } from 'express';
import multer from 'multer';
import { OrderController } from './orders.controller';
import { AuthMiddleware } from '../../middlewares/auth.middleware';
import validateRequest from '../../middlewares/validateRequest';
import { OrderValidation } from './orders.validation';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB per image file
    files: 200,
  },
});

const singleImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB — preserve high-resolution originals for print-quality PDFs
    files: 1,
  },
});

router.use(AuthMiddleware.authenticateJWT);

router.post(
  '/',
  validateRequest(OrderValidation.createOrderZodSchema),
  OrderController.createOrder,
);

router.get('/:id', OrderController.getOrderById);

router.patch(
  '/:id/enhancement',
  validateRequest(OrderValidation.updateEnhancementSchema),
  OrderController.updateOrderEnhancement,
);

router.post(
  '/:id/pages/:pageNumber/image',
  singleImageUpload.single('image'),
  OrderController.uploadOrderPageImage,
);

router.post('/:id/generate', upload.any(), OrderController.generateOrderPDF);

export const OrderRouter = router;
