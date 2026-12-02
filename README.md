# ShipNow - Backend III

## Entrega final: Testing, performance y escalabilidad

API REST desarrollada con Node.js, Express y MongoDB, orientada a la gestion de usuarios, productos, carritos, pedidos, entregas, eventos y tickets.

El proyecto implementa una arquitectura por capas, autenticacion mediante Passport y JWT, autorizacion por roles, documentacion OpenAPI, almacenamiento de archivos, logging, pruebas automatizadas y ejecucion mediante Docker.

La entrega del Modulo 8 incorpora mejoras de rendimiento, escalabilidad, configuracion por entorno y preparacion para despliegue.


> Estado de la entrega final: 1269/1269 pruebas automatizadas
> y 17/17 validaciones de infraestructura aprobadas localmente.
> Las evidencias del Modulo 8 corresponden a versiones anteriores.

## Indice

- [Tecnologias](#1-tecnologias)
- [Arquitectura](#2-arquitectura)
- [Requisitos](#3-requisitos)
- [Instalacion](#4-instalacion)
- [Variables de entorno](#5-variables-de-entorno)
- [Ejecucion local](#6-ejecucion-local)
- [Autenticacion y autorizacion](#7-autenticacion-y-autorizacion)
- [Endpoints de la API](#8-endpoints-de-la-api)
- [Paginacion y filtros](#9-paginacion-y-filtros)
- [Performance y escalabilidad](#10-performance-y-escalabilidad)
- [Gestion de archivos](#11-gestion-de-archivos)
- [Health Check](#12-health-check)
- [Logging y manejo de errores](#13-logging-y-manejo-de-errores)
- [Politica de endpoints internos](#14-politica-de-endpoints-internos)
- [Documentacion Swagger](#15-documentacion-swagger)
- [Testing automatizado](#16-testing-automatizado)
  - [Integracion continua](#integracion-continua-con-github-actions)
- [Docker](#17-docker)
  - [Docker Compose](#ejecucion-con-docker-compose)
- [Resultados de validacion](#18-resultados-de-validacion-del-modulo-8)
  - [Validacion posterior a la devolucion](#validacion-posterior-a-la-devolucion)
- [Consideraciones para un despliegue real](#19-consideraciones-para-un-despliegue-real)
- [Repositorio](#20-repositorio)

## 1. Tecnologias

- Node.js 22.
- Express 5.
- MongoDB y Mongoose.
- Passport.js.
- JSON Web Token.
- Bcrypt.
- Multer.
- Winston y Winston Daily Rotate File.
- Nodemailer.
- Swagger y OpenAPI 3.0.3.
- Mocha, Chai y Supertest.
- Node.js Test Runner.
- MongoDB Memory Server.
- Docker.
- Docker Compose.
- GitHub Actions.

## 2. Arquitectura

```text
src/
  config/
  constants/
  controllers/
  docs/
    paths/
    schemas/
  dto/
  errors/
  middlewares/
  mocks/
  models/
  repositories/
  routes/
  services/
  utils/
  app.js
  server.js

scripts/
  runFunctionalTests.js
  validateInfrastructure.sh

tests/
  functional/
  helpers/
  config.test.js
  security-policy.test.js
  swagger.test.js
  swagger-health.test.js
  swagger-listings.test.js
  swagger-deliveries.test.js
  architecture.test.js
  delivery-*.test.js
  tracking-*.test.js

.env.example
.dockerignore
.gitignore
Dockerfile
docker-compose.yml
.github/workflows/ci.yml
package.json
package-lock.json
README.md
```

### Responsabilidades

- Routes: definicion de endpoints y middlewares.
- Controllers: recepcion de solicitudes y respuestas HTTP.
- Services: reglas de negocio y validaciones.
- Repositories: acceso a MongoDB.
- Models: esquemas, relaciones e indices.
- DTO: control de los datos expuestos.
- Middlewares: autenticacion, autorizacion, logging y errores.
- Config: configuracion centralizada de servicios.
- Docs: definiciones OpenAPI reutilizables.
- Utils: utilidades compartidas.

## 3. Requisitos

- Node.js 22.
- npm.
- Git.
- MongoDB local o MongoDB Atlas para ejecutar la API.
- MongoDB configurado como replica set para operaciones transaccionales.
- Docker para ejecutar la version contenerizada.
- Docker Compose v2 o posterior con soporte para up --wait.
- Conexion a Internet para instalar dependencias y descargar inicialmente el binario de MongoDB utilizado por las pruebas.

Las pruebas automatizadas no requieren una cuenta de MongoDB Atlas ni una base de datos externa.

## 4. Instalacion

```bash
git clone https://github.com/Kevingamarra/shipnow-backend3.git
cd shipnow-backend3
npm ci --include=dev --ignore-scripts=false
```

Crear la configuracion local:

```bash
cp .env.example .env
```

Completar MONGODB_URI y JWT_SECRET antes de iniciar la aplicacion.

Para generar un secreto aleatorio:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Guardar el resultado exclusivamente en el entorno privado.

No versionar archivos .env, credenciales, cookies ni secretos.

## 5. Variables de entorno

| Variable | Valor o comportamiento |
| --- | --- |
| PORT | 4000 por defecto |
| NODE_ENV | development, test o production |
| MONGODB_URI | URI de MongoDB obligatoria |
| JWT_SECRET | Secreto obligatorio; minimo 32 bytes en produccion |
| JWT_EXPIRES_IN | 1h por defecto |
| UPLOADS_DIR | uploads por defecto |
| LOGS_DIR | logs por defecto |
| LOG_LEVEL | debug en desarrollo y testing; info en produccion |
| SWAGGER_ENABLED | Configuracion opcional mediante true o false |
| MAIL_ENABLED | Permite habilitar o deshabilitar el correo |
| MAIL_SECURE | Configuracion TLS del transporte SMTP |
| MAIL_HOST | Servidor SMTP |
| MAIL_PORT | Puerto SMTP |
| MAIL_USER | Usuario SMTP |
| MAIL_PASS | Credencial SMTP |
| MAIL_FROM | Remitente |

Ejemplo de configuracion local:

```dotenv
PORT=4000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/shipnow?replicaSet=rs0
JWT_SECRET=
JWT_EXPIRES_IN=1h
UPLOADS_DIR=uploads
LOGS_DIR=logs
LOG_LEVEL=debug
SWAGGER_ENABLED=true
MAIL_ENABLED=false
MAIL_SECURE=
MAIL_HOST=
MAIL_PORT=
MAIL_USER=
MAIL_PASS=
MAIL_FROM=
```

El ejemplo requiere completar JWT_SECRET y disponer de un replica set accesible.

### Validacion de configuracion

La configuracion se valida al iniciar la aplicacion.

Se controlan las variables obligatorias, los puertos, el entorno, la duracion del JWT, los niveles de logging y la configuracion SMTP.

Una configuracion critica invalida impide iniciar el servidor.

Las credenciales SMTP son necesarias cuando el envio de correo se encuentra habilitado.

## 6. Ejecucion local

Desarrollo:

```bash
npm run dev
```

Ejecucion normal:

```bash
npm start
```

Ejecucion con configuracion de produccion:

```bash
NODE_ENV=production LOG_LEVEL=info SWAGGER_ENABLED=false npm start
```

Las variables externas tienen prioridad sobre los valores cargados desde .env.

URL predeterminada:

```text
http://localhost:4000
```

## 7. Autenticacion y autorizacion

La aplicacion utiliza Passport.js para las estrategias de registro, login y usuario actual.

Las contrasenas se almacenan mediante hashing asincrono con bcrypt y 10 rondas.

La autenticacion utiliza JWT mediante la cookie currentUser.

### Configuracion de la cookie

- HttpOnly: impide el acceso directo desde JavaScript del navegador.
- SameSite: lax.
- Secure: habilitado en produccion.
- Duracion de la cookie: sincronizada con la expiracion configurada del JWT.

La expiracion del JWT se configura mediante JWT_EXPIRES_IN.
La duracion de la cookie se sincroniza con dicha configuracion.
La autenticacion JWT utiliza exclusivamente el algoritmo HS256.
La duracion maxima admitida del token es de 30 dias.

En produccion debe utilizarse HTTPS para el manejo seguro de la cookie.

La estrategia current valida el JWT y recupera el usuario desde MongoDB. Las respuestas de registro y usuario actual utilizan un DTO para controlar los datos expuestos.

El logout elimina la cookie del cliente. No revoca por si mismo un JWT previamente emitido.

Roles disponibles:

- ADMIN.
- ORGANIZER.
- USER.
- DRIVER.

Los endpoints protegidos responden HTTP 401 cuando no existe una autenticacion valida y HTTP 403 cuando el rol no dispone de los permisos requeridos.

### Ejemplos de sesiones

Ejecutar estos ejemplos en un entorno local de desarrollo con datos ficticios.

Registro:

```bash
curl -X POST http://localhost:4000/api/sessions/register \
  -H "Content-Type: application/json" \
  -d '{"first_name":"Demo","last_name":"ShipNow","email":"demo@example.com","password":"Demo-Test-123!"}'
```

Login:

```bash
curl -X POST http://localhost:4000/api/sessions/login \
  -H "Content-Type: application/json" \
  -c usercookies.txt \
  -d '{"email":"demo@example.com","password":"Demo-Test-123!"}'
```

Consultar usuario autenticado:

```bash
curl -b usercookies.txt \
  http://localhost:4000/api/sessions/current
```

Cerrar sesion:

```bash
curl -X POST \
  -b usercookies.txt \
  -c usercookies.txt \
  http://localhost:4000/api/sessions/logout
```

Los ejemplos utilizan credenciales ficticias. No deben reutilizarse como credenciales reales.

El archivo usercookies.txt contiene informacion de sesion y no debe versionarse.

## 8. Endpoints de la API

### Sistema

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| GET | /api/health | Publico |
| GET | /api/docs/ | Segun configuracion |

### Sesiones

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| POST | /api/sessions/register | Publico |
| POST | /api/sessions/login | Publico |
| GET | /api/sessions/current | Autenticado |
| POST | /api/sessions/logout | Publico |

### Usuarios

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| GET | /api/users | ADMIN |
| POST | /api/users/:id/documents | ADMIN |

### Productos

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| GET | /api/products | Publico |
| GET | /api/products/:pid | Publico |
| POST | /api/products | Publico |
| DELETE | /api/products/:pid | Publico |

### Carritos

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| GET | /api/carts | Publico |
| GET | /api/carts/:cid | Publico |
| POST | /api/carts | Publico |
| POST | /api/carts/:cid/products/:pid | Publico |
| PUT | /api/carts/:cid | Publico |
| PUT | /api/carts/:cid/products/:pid | Publico |
| DELETE | /api/carts/:cid/products/:pid | Publico |
| DELETE | /api/carts/:cid | Publico |

### Pedidos

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| GET | /api/orders | Publico |
| GET | /api/orders/:id | Publico |
| POST | /api/orders | Publico |
| PATCH | /api/orders/:id/status | Publico |
| POST | /api/orders/:id/proof | Publico |

### Entregas

| Método | Endpoint | Roles admitidos por la ruta |
|---|---|---|
| GET | `/api/deliveries` | ADMIN |
| POST | `/api/deliveries` | ADMIN |
| GET | `/api/deliveries/:id` | ADMIN, DRIVER, USER |
| PATCH | `/api/deliveries/:id` | ADMIN |
| PATCH | `/api/deliveries/:id/status` | ADMIN, DRIVER |
| GET | `/api/deliveries/tracking/:code` | ADMIN, DRIVER, USER |
| GET | `/api/deliveries/:id/history` | ADMIN, DRIVER, USER |
| PATCH | `/api/deliveries/:id/cancel` | ADMIN |
| DELETE | `/api/deliveries/:id` | ADMIN |
| POST | `/api/deliveries/:id/proof` | ADMIN, DRIVER |

Todas las rutas de entregas requieren autenticación.
Los roles de la tabla son condiciones de entrada; los servicios aplican
restricciones adicionales de acceso y reglas de negocio.

### Eventos

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| GET | /api/events | Publico |
| GET | /api/events/:id | Publico |
| POST | /api/events | ORGANIZER o ADMIN |
| PUT | /api/events/:id | ORGANIZER o ADMIN |
| PATCH | /api/events/:id/status | ORGANIZER o ADMIN |
| POST | /api/events/:eid/tickets | Autenticado |
| GET | /api/events/:eid/tickets | ORGANIZER o ADMIN |

### Tickets

| Metodo | Endpoint | Acceso |
| --- | --- | --- |
| GET | /api/tickets/my-tickets | Autenticado |
| PATCH | /api/tickets/:tid/cancel | Propietario o ADMIN |

### Endpoints internos

Disponibles exclusivamente en desarrollo y testing.

| Metodo | Endpoint |
| --- | --- |
| GET | /api/mocks/users |
| GET | /api/mocks/drivers |
| GET | /api/mocks/orders |
| GET | /api/mocks/deliveries |
| POST | /api/mocks/seed |
| GET | /api/logger/test |

El acceso indicado refleja los controles implementados actualmente.

Las operaciones comerciales publicas mantienen el comportamiento de los modulos anteriores. Antes de un despliegue publico real deben revisarse sus permisos y controles de propiedad.

### Transacciones de MongoDB

La generacion de datos de prueba mediante el endpoint de seed utiliza una transaccion para agrupar la creacion de usuarios, repartidores, pedidos y entregas.

Si una operacion de la transaccion falla, los cambios de esa transaccion se revierten.

Estas operaciones requieren MongoDB configurado como replica set.

El runner funcional y el entorno Docker de evaluacion incluyen un replica set para reproducir este comportamiento.

El endpoint de seed permanece deshabilitado en produccion.

### Estados y transiciones de entregas

| Estado actual | Transiciones permitidas |
|---|---|
| PENDING | CONFIRMED, CANCELLED |
| CONFIRMED | PREPARING, CANCELLED |
| PREPARING | IN_TRANSIT, CANCELLED |
| IN_TRANSIT | OUT_FOR_DELIVERY |
| OUT_FOR_DELIVERY | DELIVERED, FAILED |
| FAILED | IN_TRANSIT, CANCELLED |
| DELIVERED | Ninguna |
| CANCELLED | Ninguna |

Los estados DELIVERED y CANCELLED son terminales.
Las operaciones específicas pueden imponer restricciones adicionales.

### Tracking

- Código de tracking inmutable con formato SN seguido de un guion y 16 caracteres hexadecimales en mayúsculas.
- Índice único parcial para códigos de tracking.
- Historial de estados con actor, fecha, notas y ubicación.
- Máximo de 100 eventos de tracking por entrega.
- Validación de referencias y reglas de transición.
- Control de versiones en operaciones de actualización.

## 9. Paginacion y filtros

Se implementa una utilidad centralizada de paginacion para limitar el volumen de datos recuperados desde MongoDB.

| Parametro | Predeterminado | Maximo |
| --- | --- | --- |
| page | 1 | 10000 |
| limit | 10 | 100 |

Los valores deben ser enteros positivos.

Se rechazan valores negativos, decimales, parametros duplicados y valores superiores a los limites establecidos mediante HTTP 400.

### Filtros disponibles

| Endpoint | Filtros adicionales |
| --- | --- |
| /api/users | role |
| /api/orders | status, priority, user |
| /api/deliveries | status, driver, order |
| /api/products | category, sort |
| /api/carts | Sin filtros adicionales |
| /api/events | status, category, location, dateFrom, dateTo, sort |

Los listados de tickets tambien utilizan paginacion.

### Ejemplos

```bash
curl "http://localhost:4000/api/products?page=1&limit=10&sort=asc"

curl "http://localhost:4000/api/orders?page=1&limit=5&status=PENDING"

curl "http://localhost:4000/api/events?page=1&limit=10&status=published"

curl "http://localhost:4000/api/carts?page=1&limit=5"
```

Para usuarios y entregas se requiere una cookie de administrador valida.

```bash
curl -b admincookies.txt \
  "http://localhost:4000/api/users?page=1&limit=10&role=USER"

curl -b admincookies.txt \
  "http://localhost:4000/api/deliveries?page=1&limit=10&status=PENDING"
```

### Metadatos de paginacion

Usuarios, pedidos, entregas y carritos utilizan una estructura con payload y pagination.

```json
{
  "status": "success",
  "payload": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "totalPages": 0,
    "hasPrevPage": false,
    "hasNextPage": false
  }
}
```

Productos conserva su contrato de paginacion anterior, incluyendo payload, totalPages, prevPage, nextPage, page, hasPrevPage, hasNextPage, prevLink y nextLink.

Eventos utiliza data, page, limit, total y totalPages.

Las respuestas mantienen los contratos particulares de cada recurso.

## 10. Performance y escalabilidad

### Optimizaciones implementadas

- Paginacion mediante skip y limit.
- Filtros aplicados directamente en MongoDB.
- Conteo mediante countDocuments.
- Proyecciones de campos en listados.
- Consultas lean cuando corresponde.
- Ejecucion concurrente de consultas independientes.
- Ordenamiento determinista mediante _id.
- Indices simples y compuestos.
- Agregacion para calcular ocupacion de eventos.
- Hashing asincrono de contrasenas.
- Operaciones asincronas de almacenamiento.
- Limites de archivos y volumen de respuestas.
- Reduccion de logging en produccion.

Los listados de usuarios excluyen contrasenas y documentos privados.

Los listados de pedidos excluyen productos y comprobantes para reducir el volumen de las respuestas.

### Indices incorporados

Los modelos definen indices simples y compuestos
para optimizar filtros, ordenamientos y consultas.

Delivery declara cinco indices explicitos:

- Fecha de creacion e identificador.
- Estado, fecha de creacion e identificador.
- Repartidor, fecha de creacion e identificador.
- Pedido, fecha de creacion e identificador.
- Codigo de tracking mediante indice unico parcial.

El detalle de los criterios de indexacion de los
demas modelos se presenta en Indices vigentes.

### Benchmarks

Se realizaron pruebas automatizadas sobre conjuntos controlados de 1000 documentos, comparando consultas con indices y recorridos naturales de coleccion.

| Consulta | Con indice | Recorrido natural | Reduccion |
| --- | ---: | ---: | ---: |
| Productos por categoria | 10 | 1000 | 99% |
| Productos por categoria y precio ascendente | 10 | 1000 | 99% |
| Productos por categoria y precio descendente | 10 | 1000 | 99% |
| Pedidos por usuario y fecha | 10 | 1000 | 99% |

Los valores representan documentos examinados mediante explain, no tiempos de respuesta.

Las pruebas utilizan indices explicitamente seleccionados para demostrar su eficiencia. No garantizan la seleccion automatica del mismo plan para cualquier distribucion de datos.

Para colecciones de gran volumen puede considerarse paginacion por cursor en lugar de offsets elevados.

### Indices vigentes

| Modelo | Índices y criterios principales |
|---|---|
| Delivery | Fecha de creación, estado, repartidor, pedido y tracking único. |
| Order | Fecha de creación, estado, prioridad y usuario. |
| Product | Precio, categoría y orden estable por identificador. |
| Event | Fecha, categoría, estado y ubicación. |
| Ticket | Usuario, evento, estado y fecha de creación. |
| User | Email único y rol. |

Las consultas incorporan índices compuestos, paginación, proyecciones
y lecturas lean cuando corresponde.

## 11. Gestion de archivos

La aplicacion utiliza Multer con almacenamiento en disco.

### Restricciones

- Un archivo por solicitud.
- Campo multipart denominado file.
- Tamano maximo de 5 MiB: 5242880 bytes.
- Formatos PDF, JPEG y PNG.
- Validacion de MIME y firma binaria.
- Nombres generados mediante UUID y timestamp.
- Metadatos almacenados en MongoDB.
- Rutas de almacenamiento relativas y portables.
- Limpieza de archivos ante errores de validacion o persistencia.

### Directorios

```text
uploads/
  users/
  orders/
```

El directorio raiz puede configurarse mediante UPLOADS_DIR.

En produccion se recomienda utilizar almacenamiento externo al repositorio o un volumen persistente.

### Documento de usuario

```bash
curl -X POST \
  -b admincookies.txt \
  -F "file=@documento.pdf;type=application/pdf" \
  -F "documentType=DNI" \
  "http://localhost:4000/api/users/USER_ID/documents"
```

Tipos documentales:

- DNI.
- LICENSE.
- OTHER.

### Comprobante de pedido

```bash
curl -X POST \
  -F "file=@comprobante.pdf;type=application/pdf" \
  "http://localhost:4000/api/orders/ORDER_ID/proof"
```

Reemplazar USER_ID y ORDER_ID por identificadores existentes y utilizar archivos locales validos.

### Respuestas

| Codigo | Significado |
| --- | --- |
| 201 | Archivo almacenado correctamente |
| 400 | Archivo o solicitud invalida |
| 401 | Autenticacion requerida |
| 403 | Permisos insuficientes |
| 404 | Recurso inexistente |
| 413 | Archivo superior al limite |
| 500 | Error interno controlado |

La validacion de firma binaria no sustituye un analisis antivirus ni una validacion completa del contenido.

Los archivos aceptados se conservan como documentos asociados a sus registros. Una politica de expiracion, eliminacion definitiva y retencion documental debe definirse segun los requisitos del negocio.

### Comprobantes de entregas

| Método | Endpoint |
|---|---|
| POST | `/api/users/:id/documents` |
| POST | `/api/orders/:id/proof` |
| POST | `/api/deliveries/:id/proof` |

- Formato multipart/form-data con campo `file`.
- Formatos admitidos: PDF, JPEG y PNG.
- Tamaño máximo: 5 MiB por archivo.
- Nombres generados mediante UUID.
- Directorios separados para usuarios, pedidos y entregas.
- Validación de firma de archivo en el servicio de comprobantes de entregas.
- Máximo de 20 comprobantes por entrega.

## 12. Health Check

Endpoint:

```bash
curl -i http://localhost:4000/api/health
```

Respuesta HTTP 200 cuando MongoDB se encuentra conectado:

```json
{
  "status": "ok",
  "message": "Servidor activo",
  "environment": "production",
  "uptime": 120,
  "timestamp": "2026-01-01T12:00:00.000Z",
  "services": {
    "database": "connected"
  }
}
```

Respuesta HTTP 503 cuando la conexion no esta disponible:

```json
{
  "status": "degraded",
  "message": "Servicio temporalmente no disponible",
  "environment": "production",
  "uptime": 120,
  "timestamp": "2026-01-01T12:00:00.000Z",
  "services": {
    "database": "unavailable"
  }
}
```

Los valores de uptime y timestamp son ilustrativos.

El endpoint informa el estado de conexion de Mongoose, utiliza Cache-Control: no-store y no expone credenciales ni URI de conexion.

Docker utiliza este endpoint para determinar el estado de salud del contenedor.

## 13. Logging y manejo de errores

Winston centraliza los registros de la aplicacion.

Niveles disponibles:

- fatal.
- error.
- warning.
- info.
- http.
- debug.

Configuracion predeterminada:

- Desarrollo y testing: debug.
- Produccion: info.

Los logs se almacenan en LOGS_DIR y se emiten por consola.

Se utiliza rotacion diaria, un limite de 20 MB por archivo y una retencion configurada de 14 dias.

Los registros HTTP excluyen los query strings para evitar registrar parametros potencialmente sensibles.

El manejo centralizado de errores devuelve respuestas JSON y evita exponer stack traces al cliente.

## 14. Politica de endpoints internos

| Recurso | development | test | production |
| --- | --- | --- | --- |
| API principal | Habilitado | Habilitado | Habilitado |
| Health Check | Habilitado | Habilitado | Habilitado |
| Mocks | Habilitado | Habilitado | Deshabilitado |
| Logger de prueba | Habilitado | Habilitado | Deshabilitado |
| Swagger | Habilitado por defecto | Habilitado por defecto | Deshabilitado por defecto |

Los endpoints de mocks y logger de prueba no se montan en produccion y responden HTTP 404.

Swagger puede habilitarse explicitamente mediante:

```dotenv
SWAGGER_ENABLED=true
```

Cuando Swagger se habilita en produccion, las rutas internas de mocks y logger se excluyen de la documentacion expuesta.

## 15. Documentacion Swagger

URL:

```text
http://localhost:4000/api/docs/
```

La especificacion utiliza OpenAPI 3.0.3.

Incluye:

- Operaciones definidas en los contratos OpenAPI vigentes.
- Exclusiones de operaciones internas en produccion.
- Esquemas reutilizables de solicitudes y respuestas.
- Contratos actualizados para el dominio de entregas.
- Los seis listados principales.
- Parametros de paginacion y filtros.
- Autenticacion mediante cookie.
- Solicitudes multipart.
- Respuestas HTTP y errores.
- Health Check.
- URL relativa del servidor.

La especificacion cubre las operaciones principales, pero no representa todavia la totalidad de las rutas implementadas.

## 16. Testing automatizado

Instalar las dependencias de desarrollo:

```bash
npm ci --include=dev --ignore-scripts=false
npm ls --depth=0
```

Ejecutar las seis suites automatizadas:

```bash
npm test
```

| Comando | Suite | Pruebas aprobadas en la validación registrada |
|---|---|---:|
| `npm run test:config` | Configuración | 75 |
| `npm run test:functional` | Mocha, Chai y Supertest | 662 |
| `npm run test:swagger` | Contratos OpenAPI | 48 |
| `npm run test:security` | Políticas de seguridad | 24 |
| `npm run test:architecture` | Arquitectura | 15 |
| `npm run test:delivery` | Dominio y persistencia de entregas | 445 |
| `npm test` | Total de las seis suites | 1269 |

Las validaciones de infraestructura se contabilizan por separado.

### Aislamiento

El runner funcional crea automaticamente:

- Un replica set temporal de MongoDB.
- Una base de datos exclusiva denominada shipnow_test.
- Un secreto JWT aleatorio.
- Directorios temporales de uploads y logs.
- Una configuracion de testing independiente.

El correo se deshabilita durante las pruebas.

No se requiere iniciar manualmente la API ni configurar MongoDB Atlas.

Al finalizar se cierran los recursos temporales y se eliminan los directorios de prueba.

### Validacion de infraestructura

Requiere Docker Engine y Docker Compose disponibles.

```bash
npm run test:infra
```

El script utiliza un entorno temporal aislado y valida
la infraestructura sin utilizar la base de datos real.

### Resultados de la entrega final

| Control | Resultado registrado |
|---|---|
| Testing automatizado | 1269/1269 |
| Pruebas fallidas | 0 |
| Infraestructura | 17/17 |
| Sintaxis JavaScript | 150/150 |
| Vulnerabilidades de dependencias completas | 0 |
| Vulnerabilidades de producción | 0 |

Los resultados corresponden a las validaciones locales registradas.
No representan una nueva ejecución ni una certificación de seguridad.

### Auditoria de dependencias

```bash
npm audit --audit-level=low
npm audit --omit=dev --audit-level=low
```

Los resultados corresponden al momento de la auditoria.

### Integracion continua con GitHub Actions

El workflow ShipNow CI contiene dos jobs independientes:

- testing: seis suites, sintaxis, auditorias e integridad.
- infrastructure: validacion real mediante Docker Compose.

Ambos utilizan Ubuntu 24.04 y Node.js 22.
El job de infraestructura tiene un limite de 30 minutos.

La configuracion YAML actualizada fue validada localmente.
La ejecución remota del workflow actualizado fue aprobada
en [GitHub Actions #4](https://github.com/Kevingamarra/shipnow-backend3/actions/runs/46956399417).

| Validación remota | Resultado | Duración |
| --- | --- | --- |
| Testing and security | Aprobado | 37 segundos |
| Docker infrastructure | Aprobado | 1 minuto y 25 segundos |
| Resultado general | 2/2 jobs aprobados | 1 minuto y 33 segundos |

- Rama validada: `main`.
- Commit validado: `8095a571256397902ae755c099adf4c82fa5d294`.
- Ejecución: `46956399417`.
- Estado general: `Success`.
- Fecha: 2 de diciembre de 2026.
- Entorno de testing aislado, sin credenciales reales de MongoDB Atlas.
- Dos advertencias no bloqueantes por la obsolescencia del runtime
  Node.js 20 de `actions/checkout@v4` y `actions/setup-node@v4`.

Las ejecuciones anteriores se conservan en la seccion 18.

Historial: https://github.com/Kevingamarra/shipnow-backend3/actions

## 17. Docker

### Caracteristicas de la imagen

- Construccion multi-stage con imagen base node:22-bookworm-slim.
- Instalacion mediante npm ci --omit=dev.
- Dependencias de produccion exclusivamente.
- Usuario node sin privilegios root.
- Codigo fuente sin permisos de escritura.
- Puerto interno 4000.
- Health Check integrado.
- Configuracion mediante variables externas.
- Volumenes para uploads y logs.

### Construccion

Desde la raiz del repositorio:

```bash
docker build -t shipnow:1.0.0 -t shipnow:latest .
```

Consultar la imagen:

```bash
docker image ls shipnow
```

### Ejecucion con MongoDB externo

Configurar un archivo .env privado con una URI de MongoDB accesible desde Docker, un JWT_SECRET valido y las variables necesarias.

```bash
docker volume create shipnow-uploads
docker volume create shipnow-logs

docker run -d \
  --init \
  --name shipnow-api \
  --publish 127.0.0.1:4000:4000 \
  --env-file .env \
  --env NODE_ENV=production \
  --env PORT=4000 \
  --env UPLOADS_DIR=/app/uploads \
  --env LOGS_DIR=/app/logs \
  --env LOG_LEVEL=info \
  --env SWAGGER_ENABLED=true \
  --mount type=volume,source=shipnow-uploads,target=/app/uploads \
  --mount type=volume,source=shipnow-logs,target=/app/logs \
  shipnow:1.0.0
```

Swagger se habilita explicitamente en este ejemplo para facilitar la evaluacion de la entrega.

La URI no debe utilizar localhost para referirse a una base de datos ubicada fuera del contenedor.

### Ejecucion completa con MongoDB en Docker

Esta alternativa crea un entorno local de evaluacion aislado, sin necesidad de MongoDB Atlas.

Utilizar nombres y volumenes exclusivos de prueba.

Los comandos presuponen que no existen contenedores, redes ni volumenes con los nombres indicados y que el puerto 4000 se encuentra disponible.

Si el puerto esta ocupado, puede utilizarse otro puerto del host, por ejemplo 14000, modificando tambien las URLs de verificacion.

Las comprobaciones de disponibilidad realizan hasta 60 intentos. Si alguna falla, no continuar con el siguiente bloque hasta resolver el problema.

```bash
docker network create --internal shipnow-eval-network
docker network create shipnow-eval-frontend

docker volume create shipnow-eval-db
docker volume create shipnow-eval-uploads
docker volume create shipnow-eval-logs

docker run -d \
  --name shipnow-eval-mongo \
  --network shipnow-eval-network \
  --network-alias mongo \
  --mount type=volume,source=shipnow-eval-db,target=/data/db \
  mongo:8.0 \
  --replSet rs0 \
  --bind_ip_all
```

Esperar a que MongoDB acepte conexiones:

```bash
(
set -e

for ATTEMPT in $(seq 1 60)
do
  if docker exec shipnow-eval-mongo mongosh 'mongodb://127.0.0.1:27017/admin?directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000' --quiet \
    --eval 'quit(db.adminCommand({ping:1}).ok === 1 ? 0 : 1)' \
    >/dev/null 2>&1
  then
    echo "MongoDB disponible"
    exit 0
  fi

  sleep 2
done

echo "ERROR: MongoDB no disponible"
exit 1
)
```

Inicializar el replica set:

```bash
docker exec shipnow-eval-mongo mongosh 'mongodb://127.0.0.1:27017/admin?directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000' --quiet \
  --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"mongo:27017"}]})'
```

Esperar a que el nodo sea primario:

```bash
(
set -e

for ATTEMPT in $(seq 1 60)
do
  if docker exec shipnow-eval-mongo mongosh 'mongodb://127.0.0.1:27017/admin?directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000' --quiet \
    --eval 'quit(db.hello().isWritablePrimary === true ? 0 : 1)' \
    >/dev/null 2>&1
  then
    echo "Replica set PRIMARY"
    exit 0
  fi

  sleep 2
done

echo "ERROR: replica set sin nodo primario"
exit 1
)
```

Crear la API con un secreto temporal:

```bash
(
set -e

export JWT_SECRET="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(48).toString("hex"))')"

docker create \
  --init \
  --name shipnow-eval-api \
  --network shipnow-eval-frontend \
  --publish 127.0.0.1:4000:4000 \
  --env NODE_ENV=production \
  --env PORT=4000 \
  --env MONGODB_URI='mongodb://mongo:27017/shipnow_eval?replicaSet=rs0' \
  --env JWT_SECRET \
  --env JWT_EXPIRES_IN=1h \
  --env MAIL_ENABLED=false \
  --env LOG_LEVEL=info \
  --env SWAGGER_ENABLED=true \
  --mount type=volume,source=shipnow-eval-uploads,target=/app/uploads \
  --mount type=volume,source=shipnow-eval-logs,target=/app/logs \
  shipnow:1.0.0

docker network connect --gw-priority -1 shipnow-eval-network shipnow-eval-api

docker start shipnow-eval-api
)
```

La red interna evita publicar MongoDB directamente al host. La API utiliza una segunda red para publicar su puerto exclusivamente en localhost.

Esta configuracion es para evaluacion local. MongoDB no tiene autenticacion propia en este ejemplo y no debe exponerse a Internet.

### Verificacion

Esperar a que el contenedor se encuentre healthy:

```bash
docker ps

docker inspect --format '{{.State.Health.Status}}' shipnow-eval-api
```

Consultar los endpoints:

```bash
curl -i http://127.0.0.1:4000/api/health

curl "http://127.0.0.1:4000/api/products?page=1&limit=10"

curl "http://127.0.0.1:4000/api/orders?page=1&limit=10"

curl -i http://127.0.0.1:4000/api/docs/

curl -i http://127.0.0.1:4000/api/mocks/users

curl -i http://127.0.0.1:4000/api/logger/test
```

Resultados esperados:

- Health Check: HTTP 200.
- Productos y pedidos: HTTP 200.
- Swagger habilitado: HTTP 200.
- Mocks y logger interno: HTTP 404.

Consultar logs:

```bash
docker logs shipnow-eval-api
```

### Persistencia

| Volumen | Directorio |
| --- | --- |
| shipnow-eval-db | /data/db |
| shipnow-eval-uploads | /app/uploads |
| shipnow-eval-logs | /app/logs |

Los volumenes permiten conservar datos y archivos fuera de la capa escribible del contenedor.

Reiniciar la API:

```bash
docker restart shipnow-eval-api
```

### Detener el entorno

```bash
docker stop shipnow-eval-api shipnow-eval-mongo
```

Volver a iniciarlo:

```bash
(
set -e
docker start shipnow-eval-mongo

READY=0
for ATTEMPT in $(seq 1 60)
do
  if docker exec shipnow-eval-mongo mongosh 'mongodb://127.0.0.1:27017/admin?directConnection=true&serverSelectionTimeoutMS=2000&connectTimeoutMS=2000' --quiet --eval 'quit(db.hello().isWritablePrimary ? 0 : 1)' >/dev/null 2>&1
  then
    READY=1
    break
  fi
  sleep 2
done

test "$READY" = "1" || { echo "MongoDB no disponible"; exit 1; }

docker start shipnow-eval-api
)
```

### Limpieza

Eliminar los contenedores y redes de evaluacion:

```bash
docker rm -f -v shipnow-eval-api shipnow-eval-mongo

docker network rm shipnow-eval-frontend shipnow-eval-network
```

Los volumenes nombrados se conservan.

Solo si se desea eliminar definitivamente los datos ficticios de evaluacion:

```bash
docker volume rm \
  shipnow-eval-db \
  shipnow-eval-uploads \
  shipnow-eval-logs
```

La eliminacion de volumenes es irreversible.

No utilizar comandos globales de limpieza si existen otros proyectos o datos que deban conservarse.

### Archivos excluidos de Docker

El archivo .dockerignore evita incorporar:

- node_modules locales.
- Archivos .env y configuraciones privadas.
- Cookies y archivos de credenciales.
- Historial de Git.
- Logs y uploads locales.
- Tests y scripts de testing.
- Cobertura.
- Archivos temporales y configuraciones de editores.

La imagen contiene el codigo de la aplicacion y las dependencias necesarias para ejecutarla.

### Ejecucion con Docker Compose

El archivo docker-compose.yml automatiza la construccion y ejecucion
de un entorno local de evaluacion en modo production.

No requiere una cuenta de MongoDB Atlas ni un servidor SMTP.

| Servicio | Responsabilidad |
| --- | --- |
| mongo | MongoDB 8.0 con replica set rs0 |
| mongo-init | Inicializacion del replica set y espera del estado PRIMARY |
| api | Aplicacion ShipNow construida desde Dockerfile |

MongoDB dispone de un Health Check propio. El servicio mongo-init
espera la disponibilidad de MongoDB e inicializa el replica set
solo cuando es necesario.

La API inicia cuando MongoDB esta healthy y mongo-init finaliza
correctamente. El Health Check de la API se hereda del Dockerfile.

#### Configuracion y arranque

Desde la raiz del repositorio, en una terminal Bash o Zsh:

```bash
export COMPOSE_PROJECT_NAME=shipnow-compose
export JWT_SECRET="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(48).toString("hex"))')"
export SHIPNOW_HOST_PORT=14000
export SWAGGER_ENABLED=false

docker compose --env-file /dev/null config --quiet
docker compose --env-file /dev/null up -d --build --wait --wait-timeout 240
docker compose --env-file /dev/null ps -a
```

El secreto generado es temporal y no debe versionarse ni imprimirse.
Conservar las variables en la misma sesion de terminal para ejecutar
los siguientes comandos. Si se necesita mantener sesiones JWT entre
distintas ejecuciones, conservar el secreto mediante un mecanismo privado.

El uso de --env-file /dev/null evita cargar accidentalmente
la configuracion privada del entorno de desarrollo.

| Variable | Comportamiento |
| --- | --- |
| JWT_SECRET | Obligatoria; minimo 32 bytes en produccion |
| SHIPNOW_HOST_PORT | Puerto local; 14000 por defecto |
| SWAGGER_ENABLED | false por defecto |
| COMPOSE_PROJECT_NAME | Identificador del proyecto Compose |

La API utiliza internamente el puerto 4000 y la base shipnow_compose.
El correo permanece deshabilitado y los logs utilizan nivel info.

#### Verificacion de servicios

```bash
curl -i http://127.0.0.1:14000/api/health
curl -i 'http://127.0.0.1:14000/api/products?page=1&limit=10'
curl -i 'http://127.0.0.1:14000/api/orders?page=1&limit=10'
curl -i http://127.0.0.1:14000/api/mocks/users
curl -i http://127.0.0.1:14000/api/logger/test
curl -i http://127.0.0.1:14000/api/docs/
```

Health Check, productos y pedidos deben responder HTTP 200.
Mocks, logger interno y Swagger deshabilitado deben responder HTTP 404.

Consultar logs:

```bash
docker compose --env-file /dev/null logs --tail=100 api
docker compose --env-file /dev/null logs --tail=100 mongo-init
```

#### Volumenes persistentes

| Volumen Compose | Directorio |
| --- | --- |
| mongo_data | /data/db |
| uploads_data | /app/uploads |
| logs_data | /app/logs |

Docker Compose asigna a los volumenes el prefijo del proyecto.
Los datos permanecen fuera de la capa escribible del contenedor.

Para eliminar y recrear los contenedores conservando los datos:

```bash
docker compose --env-file /dev/null down
docker compose --env-file /dev/null up -d --no-build --wait --wait-timeout 240
```

No utilizar --volumes cuando se necesite conservar los datos.

Para eliminar definitivamente un entorno exclusivamente de prueba:

```bash
docker compose --env-file /dev/null down --volumes --remove-orphans
```

Advertencia: este ultimo comando elimina los volumenes del proyecto
y sus datos. Verificar el nombre del proyecto antes de ejecutarlo.

#### Seguridad y alcance de Compose

- API ejecutada como usuario no root.
- Codigo fuente protegido contra escritura.
- Puerto de la API publicado exclusivamente en localhost.
- MongoDB sin puertos publicados al host.
- Red de base de datos interna.
- Swagger deshabilitado por defecto.
- Mocks y logger de prueba deshabilitados en produccion.
- Secreto JWT proporcionado mediante variables externas.

Esta configuracion corresponde a evaluacion local.
MongoDB no utiliza autenticacion propia en este Compose.
Un replica set de un solo nodo permite transacciones, pero no
proporciona alta disponibilidad ni redundancia.

No utilizar esta configuracion como despliegue publico sin aplicar
las medidas adicionales indicadas en la seccion 19.

## 18. Resultados de validacion del Modulo 8

> Evidencias historicas de versiones anteriores del proyecto.
> Los resultados vigentes de la entrega final se encuentran
> en la seccion 16 de testing automatizado.


Fecha de validacion: 25 de noviembre de 2026.

Entorno evaluado: macOS ARM64, Node.js 22.19.0, npm 10.9.3 y Docker Engine 29.9.3.

| Validacion | Resultado |
| --- | --- |
| Pruebas automatizadas | 368/368 |
| Indices incorporados | 22 |
| Benchmarks de consultas | 4/4 |
| Reduccion de documentos examinados | 99% en los escenarios evaluados |
| Verificaciones HTTP Docker | 72/72 |
| Carga y persistencia Docker | 55/55 |
| Seguridad Docker | 104/104 |
| Auditoria HTTP final | 30/30 |
| Integridad de codigo mediante SHA-256 | 85/85 |
| Integridad de archivos persistidos | 3/3 |
| Vulnerabilidades npm detectadas | 0 |

La imagen final se valido en Linux ARM64 mediante Docker Desktop.

La API se ejecuto en modo production, con MongoDB aislado, usuario no root y volumenes persistentes.

Se verifico la conservacion de archivos, metadatos y registros despues de reiniciar el contenedor.

Se verifico el rechazo de archivos superiores a 5 MiB y la aceptacion del limite exacto.

Se comprobaron los permisos ADMIN y USER, JWT invalidos, alterados y expirados, exclusion de contrasenas en respuestas y ausencia de los secretos y marcadores evaluados en los logs.

Las verificaciones manuales y automatizadas pueden evaluar controles coincidentes y no deben interpretarse como pruebas independientes de cobertura.


### Validacion definitiva de autenticacion y produccion

La revision final detecto y corrigio un problema en el login:
la consulta general de usuarios excluia el hash de la contrasena,
necesario para la autenticacion con bcrypt.

Se incorporo una consulta exclusiva para autenticacion,
manteniendo la exclusion de contrasenas en las consultas generales
y las respuestas publicas.

La suite automatizada incluye 16 pruebas de autenticacion y
sesiones y 30 pruebas adicionales de operaciones funcionales
de productos, carritos, eventos y tickets.

| Suite | Pruebas aprobadas |
| --- | ---: |
| Configuracion | 58 |
| Funcionales | 261 |
| Swagger | 25 |
| Seguridad | 24 |
| Total | 368 |

Respecto de las 53 pruebas existentes al finalizar el modulo 7,
se incorporaron 315 pruebas adicionales.

La imagen Docker fue reconstruida despues de la correccion
y se verifico la coincidencia SHA256 de 85 archivos.

La validacion final en ambiente production se realizo con
MongoDB 8.0, replica set, redes aisladas y volumenes temporales.

| Grupo de comprobaciones | Resultado |
| --- | ---: |
| Validacion inicial | 3/3 |
| Infraestructura aislada | 3/3 |
| API en produccion | 4/4 |
| Autenticacion real | 14/14 |
| Endpoints y politica de produccion | 9/9 |
| Reinicio y persistencia | 8/8 |
| Limpieza y validacion final | 3/3 |
| Total | 44/44 |

Se verificaron el registro, login, current, logout,
las cookies HttpOnly, Secure y SameSite Lax,
las restricciones de permisos y la persistencia
de usuarios despues del reinicio de MongoDB y la API.

La imagen definitiva conserva las etiquetas
shipnow:1.0.0, shipnow:latest y shipnow:module8.

Las pruebas se realizaron con datos ficticios,
sin utilizar la base de datos real ni credenciales privadas.
Los contenedores, redes y volumenes temporales fueron eliminados.

Estos resultados corresponden al entorno evaluado y no
constituyen una certificacion integral de seguridad,
cobertura total de codigo ni una prueba de carga concurrente.

### Validacion posterior a la devolucion

Fecha: 28 de noviembre de 2026.

Se realizo una nueva validacion para comprobar la instalacion
de dependencias de desarrollo, la ejecucion reproducible del
testing y la infraestructura contenerizada.

Entorno: macOS ARM64, Node.js 22.19.0, npm 10.9.3,
Docker Engine 29.9.3 y Docker Compose 5.7.1.

| Validacion | Resultado |
| --- | --- |
| Instalacion limpia con devDependencies | Aprobada |
| Pruebas de configuracion | 58/58 |
| Pruebas funcionales | 261/261 |
| Pruebas Swagger | 25/25 |
| Pruebas de seguridad | 24/24 |
| Total de pruebas automatizadas | 368/368 |
| Vulnerabilidades npm reportadas | 0 |
| Configuracion local del workflow CI | 16/16 |
| Configuracion local de Docker Compose | 17/17 |
| Construccion y arranque de Compose | Aprobados |
| Validacion HTTP y seguridad | 40/40 |
| Preparacion de evidencias de persistencia | 22/22 |
| Recreacion y recuperacion de contenedores | 39/39 |
| Auditoria final y limpieza | 32/32 |
| Total de comprobaciones numeradas de infraestructura | 133/133 |

Las comprobaciones de infraestructura incluyen verificaciones
de servicios, datos, seguridad, integridad y limpieza.
No representan pruebas automatizadas adicionales ni cobertura de codigo.

#### Persistencia tras recreacion

Se eliminaron y recrearon los tres contenedores de Compose
sin eliminar sus volumenes nombrados.

Se verificaron identificadores nuevos para los tres contenedores,
la recuperacion del replica set PRIMARY y el Health Check de
produccion con la base de datos conectada.

El producto sintetico creado mediante la API con HTTP 201
conservo su identificador, precio, categoria y aromas.

Dos archivos sinteticos escritos directamente en los volumenes
conservaron sus hashes SHA-256 originales.
Esta comprobacion valida almacenamiento persistente y no constituye
una nueva prueba de carga HTTP mediante Multer.

Tambien se recuperaron el registro HTTP 404 original y el
manifiesto de evidencias, sin modificaciones.

Los tres volumenes conservaron su identidad y fecha de creacion.
La API recupero el estado healthy durante el arranque en 12.4 segundos
en el entorno evaluado.

La auditoria final ejecuto nuevamente npm test y ambas auditorias npm.
Los contenedores, redes y volumenes nombrados de validacion fueron
eliminados, conservando la imagen shipnow:compose.

No se modificaron los archivos originales de la aplicacion
ni se utilizaron credenciales privadas o bases de datos reales.

La ejecucion remota fue aprobada: [GitHub Actions #1](https://github.com/Kevingamarra/shipnow-backend3/actions/runs/46168959880).

#### Evidencia oficial de GitHub Actions

El 28/11/2026 se verifico la primera ejecucion remota
del workflow ShipNow CI mediante la API de GitHub.

| Indicador | Resultado |
| --- | --- |
| Workflow | ShipNow CI |
| Ejecucion | #1 |
| Run ID | 46168959880 |
| Rama | main |
| Evento | push |
| Commit validado | `17285d9206d716bad17f6fce9a46d889c5b96456` |
| Entorno configurado | Ubuntu 24.04 / Node.js 22 |
| Estado | completed |
| Resultado | success |
| Pasos principales | 13/13 aprobados |
| Inicio UTC | 2026-11-28T17:09:23Z |
| Actualizacion UTC | 2026-11-28T17:09:53Z |

Ejecucion oficial: [46168959880](https://github.com/Kevingamarra/shipnow-backend3/actions/runs/46168959880).

Resultados confirmados por la API de GitHub:

- Instalacion y verificacion de dependencias aprobadas.
- Validacion de sintaxis JavaScript aprobada.
- Suite de configuracion aprobada.
- Suite funcional aprobada.
- Suite Swagger aprobada.
- Suite de seguridad aprobada.
- Auditoria completa de dependencias aprobada.
- Auditoria de dependencias de produccion aprobada.
- Integridad del repositorio aprobada.

Las 368 pruebas individuales corresponden al recuento
verificado localmente. La API de GitHub confirma el
resultado exitoso de las cuatro suites remotas.
La descarga de logs sin autenticacion devolvio HTTP 403,
por lo que no se verificaron sus recuentos individuales
ni los recuentos exactos de las auditorias remotas.

La evidencia corresponde al commit indicado y puede
consultarse en el historial oficial de GitHub Actions.

## 19. Consideraciones para un despliegue real

El proyecto incorpora una base de preparacion para despliegue, pero no constituye una certificacion integral de seguridad.

Antes de publicar el servicio en Internet se recomienda:

- Revisar autenticacion y autorizacion de las operaciones comerciales publicas.
- Configurar HTTPS y un proxy inverso.
- Configurar y verificar los origenes autorizados mediante CORS_ORIGINS.
- Verificar y reforzar los limites de solicitudes y los controles contra abuso segun el entorno de despliegue.
- Utilizar MongoDB con autenticacion y credenciales de acceso restringido.
- Gestionar secretos mediante mecanismos seguros de infraestructura.
- Definir backups y politicas de retencion de documentos.
- Incorporar analisis antivirus para archivos.
- Evaluar concurrencia en reservas y operaciones criticas.
- Realizar pruebas de carga con volumenes representativos.
- Auditar vulnerabilidades del sistema operativo de la imagen.
- Validar otras arquitecturas si el despliegue lo requiere.
- Verificar el servicio SMTP real cuando se habilite.
- Configurar autenticacion de MongoDB antes de utilizar Compose en produccion real.
- Evaluar redundancia, alta disponibilidad y recuperacion ante desastres.
- Fijar versiones o digests de imagenes para despliegues reproducibles.

Los resultados de rendimiento corresponden a escenarios controlados de testing.


### Persistencia y retencion de archivos

En desarrollo, los directorios locales de uploads y logs
pueden estar dentro del directorio del proyecto, pero quedan
excluidos del repositorio Git y del contexto de construccion Docker.

En Docker se utilizan volumenes independientes del codigo fuente.
Para un despliegue real se debe definir una politica de retencion,
copias de seguridad, control de acceso y eliminacion de archivos.

La aplicacion no implementa una politica automatica de expiracion
de documentos ni un servicio antivirus.
La validacion de firmas de archivo no sustituye un analisis
integral de contenido malicioso.

## 20. Repositorio

https://github.com/Kevingamarra/shipnow-backend3

Backend III - Testing y Escalabilidad.

Entrega final de Backend III: Testing, performance y escalabilidad.

---

<!-- SHIPNOW-FINAL-TECHNICAL-START -->

## Anexo técnico — Estado consolidado de la entrega

Este anexo registra el estado técnico actualizado del proyecto.
Los resultados anteriores se conservan como evidencia histórica.

### Identificación del proyecto

- Proyecto: ShipNow Backend III.
- Paquete: `shipnow-backend3`.
- Versión: `1.0.0`.
- Arquitectura: API REST organizada por capas.
- Runtime de referencia: Node.js 22.
- Persistencia: MongoDB mediante Mongoose.

### Arquitectura y responsabilidades

| Directorio | Responsabilidad |
|---|---|
| `src/config` | Configuración de entorno, MongoDB, Passport, Swagger y uploads. |
| `src/routes` | Definición de rutas HTTP y middlewares. |
| `src/controllers` | Coordinación de solicitudes y respuestas. |
| `src/services` | Reglas de negocio y autorización de dominio. |
| `src/repositories` | Acceso a datos y operaciones de persistencia. |
| `src/models` | Esquemas, referencias, validaciones e índices. |
| `src/middlewares` | Autenticación, autorización, seguridad, logging y errores. |
| `src/dto` | Transformación de respuestas. |
| `src/constants` | Roles, estados y transiciones del dominio. |
| `src/utils` | Validaciones y utilidades compartidas. |
| `src/docs` | Contratos OpenAPI. |
| `tests` | Pruebas automatizadas. |
| `scripts` | Ejecución funcional y validación de infraestructura. |

### Configuración de entorno

| Variable | Descripción |
|---|---|
| `NODE_ENV` | development, test o production. |
| `PORT` | Puerto entero entre 1 y 65535. |
| `MONGODB_URI` | URI de conexión MongoDB. |
| `JWT_SECRET` | Secreto obligatorio; mínimo 32 bytes en producción. |
| `JWT_EXPIRES_IN` | Duración positiva con unidad s, m, h, d o w; máximo 30 días. |
| `CORS_ORIGINS` | Orígenes HTTP/HTTPS exactos separados por comas; HTTPS en producción. |
| `UPLOADS_DIR` | Directorio de almacenamiento de archivos. |
| `LOGS_DIR` | Directorio de registros. |
| `LOG_LEVEL` | Nivel mínimo de logging. |
| `MAIL_ENABLED` | Habilitación del servicio de correo. |
| `MAIL_SECURE` | Configuración de transporte SMTP seguro. |
| `MAIL_HOST` | Servidor SMTP. |
| `MAIL_PORT` | Puerto SMTP. |
| `MAIL_USER` | Usuario SMTP. |
| `MAIL_PASS` | Credencial SMTP. |
| `MAIL_FROM` | Remitente de correo. |
| `SWAGGER_ENABLED` | Habilitación explícita de Swagger. |

Utilizar `.env.example` como referencia y no versionar credenciales reales.

### Autenticación y seguridad HTTP

- Passport Local para registro e inicio de sesión.
- Passport JWT con algoritmo HS256 exclusivo.
- Cookie HttpOnly denominada `currentUser`.
- Duración de cookie sincronizada con `JWT_EXPIRES_IN`.
- Validación centralizada de variables de entorno.
- CORS mediante orígenes permitidos.
- Protección del origen de solicitudes.
- Cabeceras HTTP de seguridad.
- Deshabilitación de la cabecera X-Powered-By.
- Cuerpo JSON limitado a 100 KB.
- Manejo centralizado de errores.

Roles disponibles: `ADMIN`, `ORGANIZER`, `USER` y `DRIVER`.

La autorización depende de cada recurso. No todas las rutas heredadas
de productos, carritos y pedidos requieren autenticación.

### Sesiones

| Método | Endpoint |
|---|---|
| POST | `/api/sessions/register` |
| POST | `/api/sessions/login` |
| GET | `/api/sessions/current` |
| POST | `/api/sessions/logout` |

### Documentación OpenAPI

- Especificación OpenAPI 3.0.3.
- Interfaz Swagger: `/api/docs`.
- Contrato JSON: `/api/docs/openapi.json`.
- Autenticación documentada mediante cookieAuth.
- Swagger deshabilitado por defecto en producción.
- Si se habilita en producción, excluye rutas internas de mocks y logger.

### Endpoints internos

- `/api/mocks/*`: generación de datos ficticios y seed.
- `/api/logger/test`: validación del sistema de logging.
- Ambos grupos están deshabilitados en producción.
- `/api/health`: comprobación de disponibilidad.

### Testing automatizado

| Comando | Suite | Pruebas aprobadas en la validación registrada |
|---|---|---:|
| `npm run test:config` | Configuración | 75 |
| `npm run test:functional` | Mocha, Chai y Supertest | 662 |
| `npm run test:swagger` | Contratos OpenAPI | 48 |
| `npm run test:security` | Políticas de seguridad | 24 |
| `npm run test:architecture` | Arquitectura | 15 |
| `npm run test:delivery` | Dominio y persistencia de entregas | 445 |
| `npm test` | Total de las seis suites | 1269 |

Las validaciones de infraestructura se contabilizan por separado.

### Infraestructura Docker

- Dockerfile multi-stage basado en node:22-bookworm-slim.
- Instalación exclusiva de dependencias de producción en la imagen.
- Usuario de ejecución no root.
- Código fuente y dependencias protegidos contra escritura.
- Healthcheck HTTP integrado.
- Exclusión de archivos sensibles mediante .dockerignore.

### Docker Compose

- Archivo: `docker-compose.yml`.
- MongoDB 8.0 con Replica Set rs0.
- Servicio mongo-init para inicialización del Replica Set.
- Inicio de la API condicionado a la disponibilidad de MongoDB.
- Filesystem de la API de solo lectura.
- Eliminación de capacidades Linux y no-new-privileges.
- Directorio temporal mediante tmpfs.
- Red interna de base de datos.
- MongoDB sin publicación de puertos.
- API publicada en loopback; puerto predeterminado 14000.
- Volúmenes persistentes para MongoDB, uploads y logs.
- Rotación de logs del contenedor.

Para iniciar el entorno, configurar un JWT_SECRET válido y ejecutar:

```bash
docker compose up -d --build
docker compose ps
```

La infraestructura incluida utiliza un Replica Set de un solo nodo.
No constituye por sí sola una instalación de alta disponibilidad.

### Integración continua

El workflow `.github/workflows/ci.yml` contiene dos jobs:

- Testing automatizado.
- Validación de infraestructura de producción.

La infraestructura se valida mediante `npm run test:infra`.
La ejecución remota del workflow actualizado fue aprobada:
[GitHub Actions #4](https://github.com/Kevingamarra/shipnow-backend3/actions/runs/46956399417),
sobre el commit `8095a57` de la rama `main`,
con 2/2 jobs aprobados.

La corrección del entorno CI fue validada previamente
mediante las 1269 pruebas automatizadas locales,
sin modificar el código fuente, las pruebas ni las dependencias.
La validación de infraestructura remota también fue exitosa.

### Evidencias de validación

| Control | Resultado registrado |
|---|---|
| Testing automatizado | 1269/1269 |
| Pruebas fallidas | 0 |
| Infraestructura | 17/17 |
| Sintaxis JavaScript | 150/150 |
| Vulnerabilidades de dependencias completas | 0 |
| Vulnerabilidades de producción | 0 |

Los resultados corresponden a las validaciones locales registradas.
No representan una nueva ejecución ni una certificación de seguridad.

<!-- SHIPNOW-FINAL-TECHNICAL-END -->
