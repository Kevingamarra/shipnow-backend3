import { applyDeliveryDocumentation } from "../docs/paths/deliveries.paths.js";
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
applyDeliveryDocumentation(swaggerSpec);


// Contratos actualizados de mocks y seed.
const seedOperation =
  swaggerSpec.paths["/api/mocks/seed"].post;

seedOperation.description =
  "Genera usuarios, repartidores, productos, pedidos y envios " +
  "en una transaccion MongoDB. No disponible en produccion.";

const seedResponse =
  seedOperation.responses["201"] ??
  seedOperation.responses["200"];

const seedMedia =
  seedResponse.content["application/json"];

const seedSchema = seedMedia.schema;

const resolveSchema = schema => {
  if (!schema.$ref) return schema;

  return swaggerSpec.components.schemas[
    schema.$ref.split("/").pop()
  ];
};

const resolvedSeedSchema = resolveSchema(seedSchema);

seedMedia.schema = structuredClone(resolvedSeedSchema);

seedMedia.schema.properties ??= {};

seedMedia.schema.properties.productos = {
  type: "integer",
  minimum: 1,
  maximum: 100
};

if (seedMedia.example) {
  seedMedia.example.productos =
    seedMedia.example.usuarios ?? 1;
}

for (const resource of [
  "users", "drivers", "orders", "deliveries"
]) {
  const operation =
    swaggerSpec.paths["/api/mocks/" + resource].get;

  operation.description =
    "Genera datos ficticios sin persistirlos. " +
    "Cantidad entera entre 1 y 100. " +
    "No disponible en produccion.";

  if (resource === "orders" || resource === "deliveries") {
    operation.description +=
      " Las referencias son sinteticas y no representan " +
      "documentos persistidos.";
  }
}

swaggerSpec.paths["/api/mocks/deliveries"].get.description +=
  " Incluye codigo de tracking e historial inicial PENDING.";

swaggerSpec.paths["/api/mocks/orders"].get.description +=
  " Incluye un producto y un total consistente.";
