/**
 * @swagger
 * components:
 *   schemas:
 *     HealthResponse:
 *       type: object
 *       additionalProperties: false
 *       required:
 *         - status
 *         - message
 *         - environment
 *         - uptime
 *         - timestamp
 *         - services
 *       properties:
 *         status:
 *           type: string
 *           enum:
 *             - ok
 *             - degraded
 *         message:
 *           type: string
 *         environment:
 *           type: string
 *           enum:
 *             - development
 *             - test
 *             - production
 *         uptime:
 *           type: integer
 *           minimum: 0
 *           description: Tiempo de actividad del proceso en segundos
 *         timestamp:
 *           type: string
 *           format: date-time
 *         services:
 *           type: object
 *           additionalProperties: false
 *           required:
 *             - database
 *           properties:
 *             database:
 *               type: string
 *               enum:
 *                 - connected
 *                 - unavailable
 */
