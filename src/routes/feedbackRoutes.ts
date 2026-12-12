import { Router } from "express";
import {
  getAdminFeedback,
  getMyFeedback,
  postFeedback,
} from "../controllers/feedbackController";
import { requireAuth, requireRole } from "../middleware/auth";

const router = Router();

router.use(requireAuth);

/**
 * @openapi
 * /api/feedback:
 *   post:
 *     tags: [Feedback]
 *     summary: Enviar comentario o sugerencia sobre la app
 *     security:
 *       - bearerAuth: []
 * /api/feedback/mine:
 *   get:
 *     tags: [Feedback]
 *     summary: Listar mis comentarios enviados
 *     security:
 *       - bearerAuth: []
 * /api/feedback/admin:
 *   get:
 *     tags: [Feedback]
 *     summary: Listar todos los comentarios (solo admin)
 *     security:
 *       - bearerAuth: []
 */
router.post("/", postFeedback);
router.get("/mine", getMyFeedback);
router.get("/admin", requireRole("admin"), getAdminFeedback);

export default router;
