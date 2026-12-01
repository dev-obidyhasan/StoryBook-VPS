import { Router } from 'express';
import { AuthMiddleware } from '../../middlewares/auth.middleware';
import { RbacMiddleware } from '../../middlewares/rbac.middleware';

const router = Router();

router.use(AuthMiddleware.authenticateJWT);
router.use(RbacMiddleware.requireSuperAdmin);

// Future admin routes can go here

export const AdminRouter = router;
