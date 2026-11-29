import { deliverySchemas } from "../schemas/delivery.schemas.js";
import {
  DELIVERY_PROOF_STATES,
  MAX_DELIVERY_PROOFS
} from "../../utils/deliveryProofValidation.js";

const ref = name => ({
  $ref: "#/components/schemas/" + name
});

const json = schema => ({
  "application/json": { schema }
});

const descriptions = {
  400: "Solicitud o datos invalidos",
  401: "Autenticacion requerida o identidad invalida",
  403: "Permisos insuficientes",
  404: "Recurso inexistente o no accesible",
  409: "Conflicto de estado, version o integridad",
  413: "Archivo o solicitud demasiado grande",
  415: "Codificacion no compatible",
  500: "Error interno sin informacion privada"
};

const idParameter = {
  name: "id",
  in: "path",
  required: true,
  description: "Identificador MongoDB del envio",
  schema: {
    type: "string",
    pattern: "^[a-fA-F0-9]{24}$"
  }
};

const codeParameter = {
  name: "code",
  in: "path",
  required: true,
  description: "Codigo de seguimiento",
  schema: {
    type: "string",
    pattern: "^SN-[A-Fa-f0-9]{16}$",
    example: "SN-A1B2C3D4E5F60718"
  }
};

const errorResponses = codes =>
  Object.fromEntries(codes.map(code => [
    String(code),
    {
      description: descriptions[code],
      content: json(ref("ErrorResponse"))
    }
  ]));

function operation({
  operationId,
  summary,
  description,
  roles,
  parameter,
  body,
  bodyRequired = true,
  multipart = false,
  success = 200,
  responseSchema = "DeliveryDetail",
  message = false,
  errors = [400, 401, 403, 404, 409, 500]
}) {
  const responseProperties = {
    status: {
      type: "string",
      enum: ["success"]
    },
    payload: ref(responseSchema)
  };

  if (message) {
    responseProperties.message = {
      type: "string"
    };
  }

  return {
    operationId,
    tags: ["Deliveries"],
    summary,
    description,
    security: [{ cookieAuth: [] }],
    "x-allowed-roles": roles,

    ...(parameter
      ? { parameters: [parameter] }
      : {}),

    ...(body
      ? {
          requestBody: {
            required: bodyRequired,
            content: {
              [multipart
                ? "multipart/form-data"
                : "application/json"]: {
                  schema: ref(body)
                }
            }
          }
        }
      : {}),

    responses: {
      [String(success)]: success === 204
        ? {
            description: "Envio eliminado. Sin cuerpo de respuesta."
          }
        : {
            description: "Operacion exitosa",
            content: json({
              type: "object",
              required: ["status", "payload"],
              properties: responseProperties
            })
          },

      ...errorResponses(errors)
    }
  };
}

const admin = ["ADMIN"];
const readers = ["ADMIN", "DRIVER", "USER"];
const writers = ["ADMIN", "DRIVER"];

const ownership =
  "ADMIN puede consultar cualquier envio. " +
  "DRIVER solo los asignados. USER solo los de sus pedidos. " +
  "Un envio ajeno devuelve 404.";

export const deliveryOperations = {
  "/api/deliveries": {
    post: operation({
      operationId: "createDelivery",
      summary: "Crear envio",
      description:
        "Solo ADMIN. Valida pedido y repartidor. " +
        "Genera codigo unico e historial inicial PENDING.",
      roles: admin,
      body: "DeliveryCreateRequest",
      success: 201
    })
  },

  "/api/deliveries/{id}": {
    get: operation({
      operationId: "getDeliveryById",
      summary: "Consultar envio",
      description: ownership,
      roles: readers,
      parameter: idParameter
    }),

    patch: operation({
      operationId: "updateDelivery",
      summary: "Actualizar datos del envio",
      description:
        "Solo ADMIN. Permite modificar repartidor y fecha estimada " +
        "segun el estado. No permite cambiar directamente el estado " +
        "ni el codigo de tracking. Utiliza control de version.",
      roles: admin,
      parameter: idParameter,
      body: "DeliveryUpdateRequest"
    }),

    delete: operation({
      operationId: "deleteDelivery",
      summary: "Eliminar envio pendiente",
      description:
        "Solo ADMIN. Eliminacion fisica de envios PENDING " +
        "sin comprobantes, con historial inicial valido y " +
        "sin movimientos posteriores.",
      roles: admin,
      parameter: idParameter,
      success: 204
    })
  },

  "/api/deliveries/{id}/status": {
    patch: operation({
      operationId: "updateDeliveryStatus",
      summary: "Registrar movimiento de tracking",
      description:
        "ADMIN puede ejecutar transiciones validas. " +
        "DRIVER asignado puede registrar salida a transito, " +
        "reparto, entrega, fallo y reintento segun el estado. " +
        "El movimiento actualiza atomicamente estado e historial.",
      roles: writers,
      parameter: idParameter,
      body: "DeliveryTransitionRequest"
    })
  },

  "/api/deliveries/{id}/cancel": {
    patch: operation({
      operationId: "cancelDelivery",
      summary: "Cancelar envio",
      description:
        "Solo ADMIN. Estados permitidos: PENDING, CONFIRMED, " +
        "PREPARING y FAILED. Conserva el historial.",
      roles: admin,
      parameter: idParameter,
      body: "DeliveryCancellationRequest",
      bodyRequired: false
    })
  },

  "/api/deliveries/tracking/{code}": {
    get: operation({
      operationId: "getDeliveryTracking",
      summary: "Consultar seguimiento por codigo",
      description:
        ownership + " No es un endpoint publico.",
      roles: readers,
      parameter: codeParameter,
      responseSchema: "DeliveryTrackingSummary"
    })
  },

  "/api/deliveries/{id}/history": {
    get: operation({
      operationId: "getDeliveryHistory",
      summary: "Consultar historial de seguimiento",
      description:
        ownership +
        " USER no recibe notas, ubicaciones ni responsables. " +
        "DRIVER no recibe responsables. " +
        "Los datos historicos faltantes no se inventan.",
      roles: readers,
      parameter: idParameter,
      responseSchema: "DeliveryTrackingHistory"
    })
  },

  "/api/deliveries/{id}/proof": {
    post: operation({
      operationId: "addDeliveryProof",
      summary: "Adjuntar comprobante de entrega",
      description:
        "ADMIN o DRIVER asignado con permisos vigentes. " +
        "Estados permitidos: " +
        DELIVERY_PROOF_STATES.join(", ") +
        ". Maximo " + MAX_DELIVERY_PROOFS +
        " comprobantes por envio. PDF, JPEG o PNG, " +
        "hasta 5 MiB por archivo. Solo campo file.",
      roles: writers,
      parameter: idParameter,
      body: "DeliveryProofRequest",
      multipart: true,
      success: 201,
      responseSchema: "DeliveryProofResult",
      message: true,
      errors: [400, 401, 403, 404, 409, 413, 415, 500]
    })
  }
};

export function applyDeliveryDocumentation(spec) {
  Object.assign(
    spec.components.schemas,
    deliverySchemas
  );

  for (const [route, methods] of Object.entries(
    deliveryOperations
  )) {
    spec.paths[route] ??= {};

    Object.assign(spec.paths[route], methods);
  }

  const tag = spec.tags.find(
    item => item.name === "Deliveries"
  );

  if (tag) {
    tag.description =
      "Gestion de envios, tracking, historial y comprobantes.";
  }

  spec.paths["/api/deliveries"].get[
    "x-allowed-roles"
  ] = ["ADMIN"];
}
