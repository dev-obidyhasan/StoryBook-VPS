import { Router } from 'express';
import { AuthRouter } from '../modules/auth/auth.routes';
import { FilesRouter } from '../modules/files/files.routes';
import { TemplateRouter } from '../modules/templates/templates.routes';
import { PDFRouter } from '../modules/pdf/pdf.routes';
import { AdminRouter } from '../modules/admin/admin.routes';
import { SettingsRouter } from '../modules/settings/settings.routes';
import { OrderRouter } from '../modules/orders/orders.routes';
import { PresetsRouter } from '../modules/presets/presets.routes';

const router = Router();

const moduleRouters: { path: string; route: Router }[] = [
  { path: '/auth', route: AuthRouter },
  { path: '/files', route: FilesRouter },
  { path: '/templates', route: TemplateRouter },
  { path: '/pdf', route: PDFRouter },
  { path: '/admin', route: AdminRouter },
  { path: '/settings', route: SettingsRouter },
  { path: '/orders', route: OrderRouter },
  { path: '/presets', route: PresetsRouter },
];

moduleRouters.forEach((r) => router.use(r.path, r.route));

export default router;
