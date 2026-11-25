import { applyListings } from "../docs/paths/listings.paths.js";
import { fileURLToPath as resolveSwaggerPath } from "node:url";
import uploadPaths from "../docs/paths/uploads.paths.js";
import { applySchemaEnums } from "../docs/schemas/schema-enums.js";
import sessionPaths from "../docs/paths/sessions.paths.js";
import systemPaths from "../docs/paths/system.paths.js";
import mockPaths from "../docs/paths/mocks.paths.js";
import orderPaths from "../docs/paths/orders.paths.js";
import swaggerJSDoc from "swagger-jsdoc";

const swaggerOptions = {
  definition: {
    openapi: "3.0.3",
    info: {
      title: "ShipNow API",
      version: "1.0.0",
      description:
        "API REST de ShipNow desarrollada con Node.js, Express y MongoDB. Incluye gestión de usuarios, modelos de pedidos y entregas, generación de datos de prueba y monitoreo mediante Winston."
    },
    servers: [
      {
        url: "http://localhost:4000",
        description: "Servidor local de desarrollo"
      }
    ],
    tags: [
      {
        name: "Health",
        description: "Monitoreo y disponibilidad de la API"
      },
      {
        name: "Users",
        description: "Gestión y consulta de usuarios"
      },
      {
        name: "Orders",
        description: "Pedidos y generación de pedidos de prueba"
      },
      {
        name: "Deliveries",
        description: "Entregas y generación de entregas de prueba"
      },
      {
        name: "Mocks",
        description: "Generación e inserción de datos de prueba"
      },
      {
        name: "Logger",
        description: "Herramientas de validación del sistema de logging"
      }
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "currentUser",
          description: "Cookie HttpOnly con JWT obtenida mediante el login."
        }
      }
    }
  },
  apis: [
    resolveSwaggerPath(new URL("../docs/schemas/*.js", import.meta.url)),
    resolveSwaggerPath(new URL("../docs/paths/*.js", import.meta.url))
  ]
};

const swaggerSpec = swaggerJSDoc(swaggerOptions);
swaggerSpec.paths = { ...swaggerSpec.paths, ...mockPaths, ...systemPaths, ...sessionPaths, ...orderPaths, ...uploadPaths };

export default swaggerSpec;

applySchemaEnums(swaggerSpec);
applyListings(swaggerSpec);
