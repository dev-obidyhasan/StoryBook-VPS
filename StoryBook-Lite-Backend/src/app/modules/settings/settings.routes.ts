import { Router } from 'express';
import { AuthMiddleware } from '../../middlewares/auth.middleware';
import { RbacMiddleware } from '../../middlewares/rbac.middleware';
import validateRequest from '../../middlewares/validateRequest';
import { SettingsController } from './settings.controller';
import { updateSettingSchema } from './settings.validation';

const router = Router();

router.use(AuthMiddleware.authenticateJWT);
router.use(RbacMiddleware.requireSuperAdmin);

router.get('/', SettingsController.getSettings);
router.patch('/', validateRequest(updateSettingSchema), SettingsController.updateSetting);

export const SettingsRouter = router;
