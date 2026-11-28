import {
  ROLES,
  ORDER_STATUS,
  DELIVERY_STATUS,
  ORDER_PRIORITY,
  EVENT_STATUS
} from "../../constants/index.js";

import {
  DEFAULT_PAGE,
  DEFAULT_LIMIT,
  MAX_PAGE,
  MAX_LIMIT
} from "../../utils/pagination.js";

const ref = name => ({
  $ref: "#/components/schemas/" + name
});

const integer = (minimum, maximum, defaultValue) => ({
  type: "integer",
  minimum,
  maximum,
  default: defaultValue
});

const query = (name, description, schema) => ({
  name,
  in: "query",
  required: false,
  description,
  schema
});

const string = { type: "string" };

const objectId = {
  type: "string",
  pattern: "^[a-fA-F0-9]{24}$"
};

const enumeration = values => ({
  type: "string",
  enum: Object.values(values)
});

const paginationParameters = () => [
  query(
    "page",
    "Numero de pagina.",
    integer(1, MAX_PAGE, DEFAULT_PAGE)
  ),
  query(
    "limit",
    "Cantidad maxima de registros por pagina.",
    integer(1, MAX_LIMIT, DEFAULT_LIMIT)
  )
];

const error = description => ({
  description,
  content: {
    "application/json": {
      schema: ref("ErrorResponse")
    }
  }
});

const success = schema => ({
  description: "Listado obtenido correctamente",
  content: {
    "application/json": { schema }
  }
});

const array = items => ({
  type: "array",
  items
});

const paginated = items => ({
  type: "object",
  required: ["status", "payload", "pagination"],
  properties: {
    status: {
      type: "string",
      enum: ["success"]
    },
    payload: array(items),
    pagination: ref("Pagination")
  }
});

const nullableInteger = {
  type: "integer",
  nullable: true
};

const nullableString = {
  type: "string",
  nullable: true
};

const dateTime = {
  type: "string",
  format: "date-time"
};

export const listingSchemas = {
  Pagination: {
    type: "object",
    required: [
      "page",
      "limit",
      "total",
      "totalPages",
      "hasPrevPage",
      "hasNextPage"
    ],
    properties: {
      page: integer(1, MAX_PAGE, DEFAULT_PAGE),
      limit: integer(1, MAX_LIMIT, DEFAULT_LIMIT),
      total: { type: "integer", minimum: 0 },
      totalPages: { type: "integer", minimum: 0 },
      hasPrevPage: { type: "boolean" },
      hasNextPage: { type: "boolean" }
    }
  },

  OrderListItem: {
    type: "object",
    properties: {
      _id: objectId,
      user: objectId,
      status: enumeration(ORDER_STATUS),
      priority: enumeration(ORDER_PRIORITY),
      total: { type: "number" },
      createdAt: dateTime,
      updatedAt: dateTime
    }
  },

  ProductListItem: {
    type: "object",
    properties: {
      _id: objectId,
      name: string,
      price: { type: "number" },
      img: string,
      category: string,
      subcat: string,
      aromas: array(string),
      sexo: string
    }
  },

  CartListItem: {
    type: "object",
    properties: {
      _id: objectId,
      products: array({
        type: "object",
        properties: {
          product: {
            type: "object",
            nullable: true,
            description: "Producto asociado al carrito."
          },
          quantity: { type: "number" }
        }
      })
    }
  },

  EventListItem: {
    type: "object",
    properties: {
      id: string,
      title: string,
      description: string,
      category: string,
      date: dateTime,
      location: string,
      capacity: { type: "integer" },
      price: { type: "number" },
      status: enumeration(EVENT_STATUS),
      organizer: {
        type: "object",
        nullable: true,
        description: "Informacion del organizador."
      }
    }
  },

  ProductListResponse: {
    type: "object",
    properties: {
      status: string,
      payload: array(ref("ProductListItem")),
      page: { type: "integer" },
      totalPages: { type: "integer", minimum: 0 },
      prevPage: nullableInteger,
      nextPage: nullableInteger,
      hasPrevPage: { type: "boolean" },
      hasNextPage: { type: "boolean" },
      prevLink: nullableString,
      nextLink: nullableString
    }
  },

  EventListResponse: {
    type: "object",
    properties: {
      data: array(ref("EventListItem")),
      page: { type: "integer" },
      limit: { type: "integer" },
      total: { type: "integer", minimum: 0 },
      totalPages: { type: "integer", minimum: 0 }
    }
  }
};

function listing({
  tag,
  summary,
  description,
  filters = [],
  schema,
  admin = false
}) {
  return {
    tags: [tag],
    summary,
    description,
    security: admin ? [{ cookieAuth: [] }] : [],
    parameters: [
      ...paginationParameters(),
      ...filters
    ],
    responses: {
      200: success(schema),
      400: error("Parametros de consulta invalidos"),
      ...(admin ? {
        401: error("Autenticacion requerida"),
        403: error("Permisos insuficientes")
      } : {}),
      500: error("Error interno del servidor")
    }
  };
}

export const listingOperations = {
  "/api/users": listing({
    tag: "Users",
    summary: "Listar usuarios",
    description:
      "Acceso exclusivo ADMIN. No devuelve contrasenas ni documentos.",
    admin: true,
    filters: [
      query("role", "Rol del usuario.", enumeration(ROLES))
    ],
    schema: paginated(ref("User"))
  }),

  "/api/orders": listing({
    tag: "Orders",
    summary: "Listar pedidos",
    description:
      "Listado paginado por fecha descendente. Excluye productos y comprobantes del listado.",
    filters: [
      query("status", "Estado del pedido.", enumeration(ORDER_STATUS)),
      query("priority", "Prioridad.", enumeration(ORDER_PRIORITY)),
      query("user", "ID del usuario.", objectId)
    ],
    schema: paginated(ref("OrderListItem"))
  }),

  "/api/deliveries": listing({
    tag: "Deliveries",
    summary: "Listar entregas",
    description:
      "Acceso exclusivo ADMIN. Ordenado por fecha de creacion descendente.",
    admin: true,
    filters: [
      query("status", "Estado de la entrega.", enumeration(DELIVERY_STATUS)),
      query("driver", "ID del repartidor.", objectId),
      query("order", "ID del pedido.", objectId)
    ],
    schema: paginated(ref("Delivery"))
  }),

  "/api/products": listing({
    tag: "Products",
    summary: "Listar productos",
    description:
      "Listado paginado con filtro por categoria y ordenamiento por precio.",
    filters: [
      query("category", "Categoria del producto.", {
        type: "string",
        maxLength: 100
      }),
      query("sort", "Orden por precio.", {
        type: "string",
        enum: ["asc", "desc"]
      })
    ],
    schema: ref("ProductListResponse")
  }),

  "/api/carts": listing({
    tag: "Carts",
    summary: "Listar carritos",
    description:
      "Listado paginado de carritos con sus productos asociados.",
    schema: paginated(ref("CartListItem"))
  }),

  "/api/events": listing({
    tag: "Events",
    summary: "Listar eventos",
    description:
      "Listado paginado de eventos con filtros y ordenamiento ascendente.",
    filters: [
      query("status", "Estado del evento.", enumeration(EVENT_STATUS)),
      query("category", "Categoria.", {
        type: "string",
        maxLength: 150
      }),
      query("location", "Ubicacion.", {
        type: "string",
        maxLength: 150
      }),
      query("dateFrom", "Fecha inicial.", string),
      query("dateTo", "Fecha final.", string),
      query("sort", "Campo de ordenamiento.", {
        type: "string",
        default: "date",
        enum: [
          "date",
          "price",
          "title",
          "capacity",
          "createdAt",
          "updatedAt",
          "category",
          "location",
          "status"
        ]
      })
    ],
    schema: ref("EventListResponse")
  })
};

export function applyListings(spec) {
  Object.assign(
    spec.components.schemas,
    listingSchemas
  );

  for (const [route, operation] of Object.entries(
    listingOperations
  )) {
    spec.paths[route] ??= {};
    spec.paths[route].get = operation;
  }

  for (const [name, description] of [
    ["Products", "Consulta de productos"],
    ["Carts", "Consulta de carritos"],
    ["Events", "Consulta de eventos"]
  ]) {
    if (!spec.tags.some(tag => tag.name === name)) {
      spec.tags.push({ name, description });
    }
  }

  for (const tag of spec.tags) {
    if (tag.name === "Orders") {
      tag.description = "Gestion y consulta de pedidos";
    }

    if (tag.name === "Deliveries") {
      tag.description = "Consulta de entregas";
    }
  }

  spec.servers = [{
    url: "/",
    description: "Servidor actual de ShipNow"
  }];

  spec.components.schemas.Order.properties.status.description =
    "Estado permitido del pedido. Puede actualizarse mediante PATCH /api/orders/{id}/status.";
}
