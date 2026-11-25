/**
 * @swagger
 * /api/health:
 *   get:
 *     tags:
 *       - Health
 *     summary: Consultar el estado de disponibilidad de la API
 *     description: >
 *       Endpoint publico de monitoreo.
 *       Informa el ambiente, tiempo de actividad,
 *       fecha de consulta y estado de conexion de MongoDB.
 *       No requiere autenticacion ni expone credenciales.
 *     operationId: getHealth
 *     security: []
 *     responses:
 *       200:
 *         description: API activa y MongoDB conectado
 *         headers:
 *           Cache-Control:
 *             schema:
 *               type: string
 *               example: no-store
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HealthResponse'
 *             example:
 *               status: ok
 *               message: Servidor activo
 *               environment: production
 *               uptime: 120
 *               timestamp: '2026-11-24T23:00:00.000Z'
 *               services:
 *                 database: connected
 *       503:
 *         description: MongoDB temporalmente no disponible
 *         headers:
 *           Cache-Control:
 *             schema:
 *               type: string
 *               example: no-store
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HealthResponse'
 *             example:
 *               status: degraded
 *               message: Servicio temporalmente no disponible
 *               environment: production
 *               uptime: 120
 *               timestamp: '2026-11-24T23:00:00.000Z'
 *               services:
 *                 database: unavailable
 */
