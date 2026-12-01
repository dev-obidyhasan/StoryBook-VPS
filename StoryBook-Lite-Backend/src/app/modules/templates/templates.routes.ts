import { Router } from 'express';
import { TemplateController } from './templates.controller';
import { AuthMiddleware } from '../../middlewares/auth.middleware';
import { RbacMiddleware } from '../../middlewares/rbac.middleware';
import validateRequest from '../../middlewares/validateRequest';
import { TemplateValidation } from './templates.validation';

const router = Router();

// All template routes require authentication
router.use(AuthMiddleware.authenticateJWT);

// GET /api/v1/templates/active — list active templates (used by users)
router.get('/active', TemplateController.getActiveTemplates);

// GET /api/v1/templates — paginated list with filters
router.get('/', TemplateController.getTemplates);

// GET /api/v1/templates/:id — full template detail with all pages
router.get('/:id', TemplateController.getTemplateById);

// ─── Super Admin only ─────────────────────────────────────────────

// POST /api/v1/templates — create new book template
router.post(
  '/',
  RbacMiddleware.requireSuperAdmin,
  validateRequest(TemplateValidation.CreateTemplateSchema),
  TemplateController.createTemplate,
);

// PATCH /api/v1/templates/:id — update template metadata
router.patch(
  '/:id',
  RbacMiddleware.requireSuperAdmin,
  validateRequest(TemplateValidation.UpdateTemplateSchema),
  TemplateController.updateTemplate,
);

// DELETE /api/v1/templates/:id — delete template
router.delete(
  '/:id',
  RbacMiddleware.requireSuperAdmin,
  TemplateController.deleteTemplate,
);

// PATCH /api/v1/templates/:id/pages — bulk update pages
router.patch(
  '/:id/pages',
  RbacMiddleware.requireSuperAdmin,
  validateRequest(TemplateValidation.BulkUpdatePagesSchema),
  TemplateController.updateTemplatePages,
);

export const TemplateRouter = router;
