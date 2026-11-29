import { DELIVERY_STATUS } from "../../constants/index.js";

const id = {
  type: "string",
  pattern: "^[a-fA-F0-9]{24}$",
  example: "507f1f77bcf86cd799439011"
};

const date = {
  type: "string",
  format: "date-time"
};

const nullableDate = {
  ...date,
  nullable: true
};

const status = {
  type: "string",
  enum: Object.values(DELIVERY_STATUS)
};

const trackingCode = {
  type: "string",
  pattern: "^SN-[A-F0-9]{16}$",
  example: "SN-A1B2C3D4E5F60718"
};

const notes = {
  type: "string",
  maxLength: 500
};

const location = {
  type: "string",
  maxLength: 200
};

const ref = name => ({
  $ref: "#/components/schemas/" + name
});

const summaryProperties = {
  _id: id,
  trackingCode: {
    ...trackingCode,
    nullable: true
  },
  status,
  estimatedDeliveryAt: nullableDate,
  shippedAt: nullableDate,
  deliveredAt: nullableDate,
  cancelledAt: nullableDate,
  createdAt: date
};

export const deliverySchemas = {
  DeliveryCreateRequest: {
    type: "object",
    additionalProperties: false,
    required: ["order", "driver"],
    properties: {
      order: id,
      driver: id,
      estimatedDeliveryAt: nullableDate
    }
  },

  DeliveryUpdateRequest: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      driver: id,
      estimatedDeliveryAt: nullableDate
    }
  },

  DeliveryTransitionRequest: {
    type: "object",
    additionalProperties: false,
    required: ["status"],
    properties: {
      status,
      notes,
      location
    }
  },

  DeliveryCancellationRequest: {
    type: "object",
    additionalProperties: false,
    properties: {
      notes,
      location
    }
  },

  DeliveryTrackingSummary: {
    type: "object",
    required: Object.keys(summaryProperties),
    properties: summaryProperties
  },

  DeliveryDetail: {
    type: "object",
    properties: {
      ...summaryProperties,
      order: id,
      driver: id,
      updatedAt: date
    }
  },

  DeliveryTrackingEvent: {
    type: "object",
    required: [
      "previousStatus",
      "status",
      "occurredAt"
    ],
    properties: {
      previousStatus: {
        ...status,
        nullable: true,
        enum: [...Object.values(DELIVERY_STATUS), null]
      },
      status,
      occurredAt: date,
      notes: {
        ...notes,
        description: "Visible para ADMIN y DRIVER."
      },
      location: {
        ...location,
        description: "Visible para ADMIN y DRIVER."
      },
      changedBy: {
        ...id,
        nullable: true,
        description: "Visible exclusivamente para ADMIN."
      }
    }
  },

  DeliveryTrackingHistory: {
    type: "object",
    required: [
      ...Object.keys(summaryProperties),
      "historyAvailable",
      "totalEvents",
      "history"
    ],
    properties: {
      ...summaryProperties,
      historyAvailable: {
        type: "boolean"
      },
      totalEvents: {
        type: "integer",
        minimum: 0,
        maximum: 100
      },
      history: {
        type: "array",
        maxItems: 100,
        items: ref("DeliveryTrackingEvent")
      }
    }
  },

  DeliveryProofMetadata: {
    type: "object",
    properties: {
      originalName: {
        type: "string"
      },
      filename: {
        type: "string"
      },
      path: {
        type: "string",
        example: "deliveries/example.pdf"
      },
      mimeType: {
        type: "string",
        enum: [
          "application/pdf",
          "image/jpeg",
          "image/png"
        ]
      },
      size: {
        type: "integer",
        minimum: 1,
        maximum: 5242880
      },
      documentType: {
        type: "string",
        enum: ["DELIVERY_PROOF"]
      },
      uploadedAt: date
    }
  },

  DeliveryProofResult: {
    type: "object",
    required: [
      "_id",
      "status",
      "proof",
      "totalProofs"
    ],
    properties: {
      _id: id,
      status,
      proof: ref("DeliveryProofMetadata"),
      totalProofs: {
        type: "integer",
        minimum: 1,
        maximum: 20
      }
    }
  },

  DeliveryProofRequest: {
    type: "object",
    additionalProperties: false,
    required: ["file"],
    properties: {
      file: {
        type: "string",
        format: "binary",
        description: "PDF, JPEG o PNG. Maximo 5 MiB."
      }
    }
  }
};
