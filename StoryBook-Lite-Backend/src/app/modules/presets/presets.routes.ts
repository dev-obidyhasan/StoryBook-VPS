import { Router } from 'express';
import { AuthMiddleware } from '../../middlewares/auth.middleware';
import validateRequest from '../../middlewares/validateRequest';
import { PresetsController } from './presets.controller';
import { createPresetSchema } from './presets.validation';

const router = Router();

router.use(AuthMiddleware.authenticateJWT);
router.get('/', PresetsController.listPresets);
router.post('/', validateRequest(createPresetSchema), PresetsController.createPreset);
router.delete('/:id', PresetsController.deletePreset);

export const PresetsRouter = router;

