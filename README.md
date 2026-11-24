# ShipNow - Backend III

## Pre-entrega Módulo 1 — Estructura profesional de ShipNow

API REST desarrollada con Node.js, Express y MongoDB, refactorizada mediante una arquitectura profesional por capas.
---

# Descripción

API REST desarrollada con **Node.js**, **Express** y **MongoDB Atlas**, organizada mediante una arquitectura por capas.

El proyecto implementa autenticación con **Passport.js**, **JWT** y **cookies HttpOnly**, además de un sistema de autorización basado en roles (`USER` y `ADMIN`).

La autorización se realiza mediante middlewares reutilizables que diferencian correctamente usuarios no autenticados (**401 Unauthorized**) de usuarios autenticados sin permisos (**403 Forbidden**).

La aplicación quedó preparada para incorporar nuevas estrategias de autenticación (Google, GitHub u otros providers) sin modificar la configuración principal.

---

# Repositorio

GitHub:

https://github.com/Kevingamarra/shipnow-backend3

---

# Tecnologías utilizadas

- Node.js
- Express
- MongoDB Atlas
- Mongoose
- Passport.js
- Passport Local
- Passport JWT
- Sistema de autorización por roles
- Bcrypt
- JSON Web Token (JWT)
- Cookie Parser
- Dotenv
- CORS

---

# Instalación

## Clonar el repositorio

```bash
git clone https://github.com/Kevingamarra/shipnow-backend3.git
```

## Ingresar al proyecto

```bash
cd shipnow-backend3
```

## Instalar dependencias

```bash
npm install
```

## Configurar variables de entorno

Crear un archivo `.env` tomando como referencia el archivo `.env.example`.

## Ejecutar el proyecto

```bash
npm start
```

## Modo desarrollo

```bash
npm run dev
```

---

# Variables de entorno

El proyecto utiliza las siguientes variables:

- **PORT**: puerto donde se ejecuta el servidor.
- **NODE_ENV**: entorno de ejecución.
- **MONGODB_URI**: cadena de conexión a MongoDB Atlas.
- **JWT_SECRET**: clave utilizada para firmar los tokens JWT.
- **JWT_EXPIRES_IN**: tiempo de expiración del token.
- **MAIL_HOST**: servidor SMTP.
- **MAIL_PORT**: puerto SMTP.
- **MAIL_USER**: usuario del correo.
- **MAIL_PASS**: contraseña de aplicación.
- **MAIL_FROM**: remitente de los emails.

Ejemplo del archivo `.env.example`:

```env
PORT=4000
NODE_ENV=development
MONGODB_URI=
JWT_SECRET=
JWT_EXPIRES_IN=1h

MAIL_HOST=
MAIL_PORT=
MAIL_USER=
MAIL_PASS=
MAIL_FROM=
```

---

# Estructura del proyecto

```text
shipnow-backend3/
│
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   │   ├── db.js
│   │   ├── env.config.js
│   │   └── passport.config.js
│   ├── constants/
│   │   └── index.js
│   ├── controllers/
│   ├── dao/
│   ├── middlewares/
│   ├── models/
│   ├── repositories/
│   ├── routes/
│   ├── services/
│   └── utils/
│
├── .env.example
├── package.json
└── README.md
```

---

# Arquitectura

El proyecto está organizado siguiendo una arquitectura por capas para separar responsabilidades y facilitar el mantenimiento del código.

- **Routes:** definen los endpoints de la API.
- **Controllers:** reciben las peticiones HTTP y generan las respuestas.
- **Repositories:** única capa encargada del acceso a la persistencia y comunicación con MongoDB/Mongoose.
- **DAO:** encapsula operaciones de acceso a datos utilizadas por los repositories.
- **Models:** definen los esquemas de MongoDB.
- **Config:** contiene la configuración de la base de datos y Passport.
- **Middlewares:** centralizan validaciones y autenticación.
- **Utils:** funciones auxiliares utilizadas por el proyecto.

---

# Autenticación

La autenticación está completamente centralizada mediante **Passport.js**.

Se implementaron tres estrategias:

### Register

La estrategia **register** verifica que el correo electrónico no exista previamente, encripta la contraseña utilizando **bcrypt** y crea el usuario con el rol `USER`.

### Login

La estrategia **login** valida las credenciales del usuario mediante Passport.

Una vez autenticado correctamente, el controlador genera un **JWT** y lo almacena dentro de una cookie **HttpOnly** llamada `currentUser`.

### Current

La estrategia **current** utiliza **Passport JWT** para validar automáticamente el token almacenado en la cookie.

Si el token es válido, el usuario autenticado queda disponible en `req.user`.

Esta arquitectura permite incorporar fácilmente nuevas estrategias de autenticación (Google, GitHub u otros providers) sin modificar la configuración principal de la aplicación.

---

# Endpoints

## Health

### GET /api/health

Verifica que el servidor se encuentre funcionando correctamente.

---
## Products

Endpoints disponibles:

- GET /api/products
- GET /api/products/:pid
- POST /api/products
- DELETE /api/products/:pid

Implementados mediante:

Controller → Service → Repository

---

## Carts

- GET /api/carts
- GET /api/carts/:cid
- POST /api/carts
- POST /api/carts/:cid/products/:pid
- PUT /api/carts/:cid
- PUT /api/carts/:cid/products/:pid
- DELETE /api/carts/:cid/products/:pid
- DELETE /api/carts/:cid

---

## Sessions

- POST /api/sessions/register
- POST /api/sessions/login
- GET /api/sessions/current
- POST /api/sessions/logout

---

## Users

- GET /api/users

---

# Ejemplos de uso

## Registro de usuario

### POST /api/sessions/register

Body:

```json
{
  "first_name": "Kevin",
  "last_name": "Gamarra",
  "email": "kevin@mail.com",
  "password": "123456"
}
```

Respuesta:

```json
{
  "status": "success",
  "payload": {
    "_id": "...",
    "first_name": "Kevin",
    "last_name": "Gamarra",
    "email": "kevin@mail.com",
    "role": "USER"
  }
}
```

---

## Inicio de sesión

### POST /api/sessions/login

Body:

```json
{
  "email": "kevin@mail.com",
  "password": "123456"
}
```

Respuesta:

```json
{
  "status": "success",
  "message": "Login correcto"
}
```

Además, el servidor genera un JWT y lo almacena en una cookie **HttpOnly** llamada `currentUser`.

---

## Usuario autenticado

### GET /api/sessions/current

```json
{
  "status": "success",
  "payload": {
    "id": "...",
    "first_name": "Kevin",
    "last_name": "Gamarra",
    "email": "kevin@mail.com",
    "role": "USER"
  }
}
```
---

## Cierre de sesión

### POST /api/sessions/logout

Respuesta:

```json
{
  "status": "success",
  "message": "Sesión cerrada"
}
```

---

# Roles

El sistema utiliza roles centralizados mediante constantes del dominio.

Roles disponibles:

- **ADMIN**: permisos administrativos.
- **USER**: usuario estándar del sistema.

Los valores de dominio se encuentran definidos en:

`src/constants/index.js`

utilizando objetos inmutables con Object.freeze().

# Matriz de permisos

| Acción | USER | ADMIN |
|--------|:----:|:-----:|
| Consultar productos | Sí | Sí |
| Crear productos | No | Sí |
| Eliminar productos | No | Sí |
| Consultar usuarios | No | Sí |

# Rutas protegidas

- **GET /api/sessions/current** → Requiere autenticación mediante JWT.
- **GET /api/users** → Requiere permisos de administrador.
- **POST /api/products** → Requiere permisos administrativos.
- **DELETE /api/products/:pid** → Requiere permisos administrativos.

# Autenticación y autorización

La API diferencia correctamente los errores de autenticación y autorización.

**401 Unauthorized**

Se devuelve cuando el usuario no posee una sesión válida o el JWT es inexistente o inválido.

**403 Forbidden**

Se devuelve cuando el usuario está autenticado correctamente, pero no posee permisos para ejecutar la acción solicitada.

---

# Funcionalidades implementadas

- Arquitectura profesional Controller → Service → Repository.
- Separación de responsabilidades por capas.
- Configuración centralizada mediante env.config.js.
- Validación de variables de entorno obligatorias al iniciar la aplicación.
- Uso de constantes del dominio mediante Object.freeze().
- Refactorización de Products con Repository.
- Refactorización de Users con Repository.
- Acceso a MongoDB encapsulado dentro de la capa Repository.
- Controllers sin acceso directo a modelos Mongoose.
- Services destinados a contener la lógica de negocio.
- Paginación, filtros y ordenamiento de productos.
- Protección de datos sensibles mediante selección de campos.
- Autenticación mediante JWT y Passport.js.
- Variables de entorno documentadas mediante .env.example.
- Sistema de mocking para generación de datos de prueba.
- Seed controlado de usuarios, repartidores, pedidos y entregas en MongoDB.
- Relaciones entre usuarios, pedidos y entregas mediante referencias ObjectId.
- Uso de constantes del dominio para roles, estados y prioridades.


# Mocking y carga de datos de prueba

El proyecto incorpora un módulo de mocking para generar datos de prueba de ShipNow API, respetando la arquitectura por capas.

La implementación se organiza mediante:

- Routes
- Controllers
- Services
- Repositories
- Models

Los generadores utilizan las constantes del dominio definidas en `src/constants/index.js`. Los endpoints GET devuelven datos simulados sin persistirlos en MongoDB.

## Endpoints de mocking

Todos los endpoints aceptan el parámetro `qty`, que debe ser un entero entre 1 y 100. Si se omite, se utiliza 1.

### GET /api/mocks/users?qty=5

Genera usuarios simulados con el rol `USER). No devuelve contraseñas ni guarda los usuarios en MongoDB.

### GET /api/mocks/drivers?qty=5

Genera repartidores simulados con el rol `DRIVER`. No devuelve contraseñas ni guarda los registros en MongoDB.

### GET /api/mocks/orders?qty=5

Genera pedidos simulados con usuario referenciado, productos vacíos, estado `PENDING`, prioridad `MEDIUM` y total de prueba.

Los identificadores de usuario son ficticios y no implican que esos usuarios existan en la base de datos.

### GET /api/mocks/deliveries?qty=5

Genera entregas simuladas con referencias ficticias a pedidos y repartidores. No guarda documentos en MongoDB.

### POST /api/mocks/seed?qty=10

Inserta datos de prueba en MongoDB. Para cada cantidad solicitada, el proceso crea:

- Usuarios con rol `USER`.
- Repartidores con rol `DRIVER`.
- Pedidos relacionados con los usuarios insertados.
- Entregas relacionadas con los pedidos y los repartidores insertados.

Las contraseñas se almacenan mediante el hash utilizado por el sistema de autenticación. Para las cuentas de prueba generadas, la contraseña original es `123456`.

La respuesta informa la cantidad de registros creados:

```json
{
  "status": "success",
  "usuarios": 10,
  "repartidores": 10,
  "pedidos": 10,
  "entregas": 10
}
```

**Importante:** cada ejecución de este endpoint inserta nuevos registros. Utilizarlo únicamente en una base de datos de desarrollo o pruebas.

## Cómo probar los endpoints

Consultar datos simulados sin guardarlos:

```bash
curl -i "http://localhost:4000/api/mocks/users?qty=2"
curl -i "http://localhost:4000/api/mocks/drivers?qty=2"
curl -i "http://localhost:4000/api/mocks/orders?qty=2"
curl -i "http://localhost:4000/api/mocks/deliveries?qty=2"
```

Insertar registros de prueba:

```bash
curl -i -X POST "http://localhost:4000/api/mocks/seed?qty=2"
```

Validar el parámetro de cantidad:

```bash
curl -i "http://localhost:4000/api/mocks/users?qty=0"
```

La última petición debe responder con HTTP 400. Para ejecutar las pruebas, iniciar el servidor mediante `npm run dev) y configurar la conexión a MongoDB en las variables de entorno requeridas por el proyecto.

---

# Autor

**Kevin Gamarra**

Proyecto desarrollado como entrega para la materia **Programación Backend III – Testing y Escalabilidad** de Coderhouse.


---


## Justificación de la arquitectura por capas

El proyecto separa las responsabilidades entre Controllers, Services y
Repositories para mantener el código organizado, facilitar su mantenimiento
y permitir probar cada parte de forma independiente.

- **Controller:** recibe las solicitudes HTTP, obtiene los parámetros y datos
  de entrada, invoca al servicio correspondiente y construye la respuesta.
  Los errores se delegan al middleware centralizado cuando corresponde.
- **Service:** contiene la lógica de negocio y las validaciones propias de cada
  operación. Coordina las acciones necesarias sin ejecutar directamente las
  consultas a MongoDB.
- **Repository:** encapsula el acceso a los modelos de Mongoose y las
  operaciones de persistencia, como búsquedas, altas, modificaciones y bajas.
  De esta manera, el servicio no depende directamente de los detalles de
  almacenamiento.

Esta separación permite modificar las consultas a la base de datos sin
trasladar esa responsabilidad a los controladores y mantener las reglas de
negocio fuera de la capa de persistencia.

La persistencia de los módulos migrados se centraliza en `src/repositories/`,
evitando mantener una capa DAO duplicada.

---

# Pre-entrega Módulo 3 — Manejo profesional de errores

## Manejo centralizado de errores

ShipNow incorpora una capa común para gestionar errores mediante:

- `src/errors/CustomError.js`: clase de error personalizado.
- `src/errors/errorDictionary.js`: diccionario de códigos, mensajes y estados HTTP.
- `src/utils/httpError.js`: utilidad para crear errores del dominio.
- `src/middlewares/errorHandler.js`: middleware global que transforma los errores en respuestas HTTP uniformes.

Los services detectan los errores del dominio y los propagan mediante errores personalizados. Los controllers delegan los errores al middleware global utilizando `next(error)`.

El middleware también contempla errores de validación de Mongoose, identificadores con formato incorrecto y conflictos por claves duplicadas.

## Estructura de las respuestas de error

Todas las respuestas gestionadas por el middleware siguen esta estructura:

```json
{
  "status": "error",
  "code": "PRODUCT_NOT_FOUND",
  "message": "Producto no encontrado"
}
```

- `status`: indica que ocurrió un error.
- `code`: identifica el tipo de error.
- `message`: describe el problema.

Los errores de validación suelen responder con HTTP 400, los recursos inexistentes con HTTP 404, los conflictos con HTTP 409 y los errores internos con HTTP 500.

Los errores internos no exponen detalles técnicos de la base de datos al cliente.

## Pruebas del manejo de errores

Iniciar el servidor con las variables de entorno configuradas:

```bash
npm run dev
```

### 1. Cantidad negativa en mocks

```bash
curl -i "http://localhost:4000/api/mocks/users?qty=-1"
```

Resultado esperado: HTTP 400 y código `INVALID_MOCK_QTY`.

### 2. Cantidad igual a cero

```bash
curl -i "http://localhost:4000/api/mocks/drivers?qty=0"
```

Resultado esperado: HTTP 400 y código `INVALID_MOCK_QTY`.

### 3. Cantidad decimal

```bash
curl -i "http://localhost:4000/api/mocks/orders?qty=1.5"
```

Resultado esperado: HTTP 400 y código `INVALID_MOCK_QTY`.

### 4. Cantidad superior al límite

```bash
curl -i "http://localhost:4000/api/mocks/deliveries?qty=101"
```

Resultado esperado: HTTP 400 y código `INVALID_MOCK_QTY`.

El módulo de mocks admite cantidades enteras entre 1 y 100.

### 5. Producto inexistente

```bash
curl -i "http://localhost:4000/api/products/000000000000000000000000"
```

Resultado esperado: HTTP 404 y código `PRODUCT_NOT_FOUND`, siempre que ese identificador no exista en la base de datos.

### 6. Identificador con formato inválido

```bash
curl -i "http://localhost:4000/api/products/id-invalido"
```

Resultado esperado: HTTP 400 y código `BAD_REQUEST`.

### 7. Generación válida de mocks

```bash
curl -i "http://localhost:4000/api/mocks/users?qty=2"
```

Resultado esperado: HTTP 200 y dos usuarios simulados, sin exponer sus contraseñas.

### 8. Seed válido

```bash
curl -i -X POST \
  "http://localhost:4000/api/mocks/seed?qty=2"
```

Resultado esperado: HTTP 201 y confirmación de dos usuarios, dos repartidores, dos pedidos y dos entregas.

### 9. Manejo de fallas durante el seed

El servicio ejecuta las inserciones dentro de una transacción de MongoDB. Si la operación falla, se espera que la transacción revierta sus cambios y que el cliente reciba HTTP 500 con código `MOCK_SEED_FAILED`.

Para verificar este comportamiento, utilizar una base de pruebas compatible con transacciones, provocar un fallo controlado durante la inserción y consultar las colecciones antes y después. No utilizar una base de datos con información importante para esta prueba.

## Logging y monitoreo

ShipNow utiliza Winston para centralizar los registros de la aplicación y
`winston-daily-rotate-file` para la rotación de archivos.

### Niveles disponibles

- `debug`: información detallada para desarrollo.
- `http`: eventos relacionados con solicitudes HTTP.
- `info`: eventos informativos, como el inicio del servidor.
- `warning`: advertencias y solicitudes rechazadas.
- `error`: errores de la aplicación.
- `fatal`: fallas críticas, como problemas de conexión al iniciar.

### Configuración por entorno

El comportamiento se configura mediante `NODE_ENV`.

- `development`: la consola y el archivo general registran desde `debug`.
- `production`: la consola y el archivo general registran desde `info`.
- El archivo de errores registra desde `error`, incluidos los errores críticos `fatal`.

En producción, los niveles `debug` y `http` quedan excluidos de la consola y del archivo general.

### Archivos de logs

Los archivos se generan dentro de `logs/`, en la raíz del proyecto.

- `combined-YYYY-MM-DD.log`: registro general.
- `error-YYYY-MM-DD.log`: errores y fallas críticas, incluidos los niveles
  `error` y `fatal`.

Ambos archivos utilizan `winston-daily-rotate-file`, con rotación diaria,
un tamaño máximo de 20 MB por archivo y una retención de 14 días.

En desarrollo, la consola y el archivo general muestran desde `debug`.
En producción, ambos registran desde `info`, por lo que `debug` y `http`
no se guardan en esos destinos. El archivo de errores conserva los niveles
`error` y `fatal`.

La carpeta `logs/` está excluida de Git mediante `.gitignore`.

### Registro de solicitudes HTTP

El middleware `src/middlewares/httpLogger.js` registra automáticamente
cada solicitud HTTP cuando finaliza su respuesta.

Cada registro incluye:

- Método HTTP.
- Ruta solicitada.
- Código de estado HTTP.
- Duración de procesamiento en milisegundos.

El middleware `injectLogger` agrega el logger a `req.logger`, permitiendo
utilizarlo desde otros middlewares y controladores. El middleware
`httpLogger` registra las solicitudes con el nivel `http`.

### Probar el logger

Iniciar el servidor:

    npm run dev

Consultar el endpoint de prueba:

    curl -i http://localhost:4000/api/logger/test

La respuesta debe ser HTTP 200 y confirmar la ejecución de los seis niveles.
Se pueden revisar los registros en los archivos de la carpeta `logs/`.

Este endpoint es una herramienta de diagnóstico y no una operación de negocio.

## Documentación de API con Swagger - Módulo 5

ShipNow utiliza Swagger UI y OpenAPI 3.0.3 para documentar y probar los endpoints de la API REST.

### Iniciar el proyecto

Instalar las dependencias con npm install y configurar las variables de entorno según las instrucciones generales del README. Iniciar el servidor con npm run dev.

### Acceder a Swagger UI

Con el servidor funcionando en el puerto 4000, abrir http://localhost:4000/api/docs/ en el navegador.

### Módulos documentados

- Users: consulta de usuarios registrados y generación de usuarios ficticios.
- Orders: generación de pedidos ficticios.
- Deliveries: generación de entregas ficticias.
- Mocks: generación de usuarios, repartidores, pedidos y entregas; inserción de datos de prueba.
- Logger: endpoint de diagnóstico para verificar los niveles de Winston.

### Endpoints documentados

- GET /api/users
- GET /api/mocks/users
- GET /api/mocks/drivers
- GET /api/mocks/orders
- GET /api/mocks/deliveries
- POST /api/mocks/seed
- GET /api/logger/test
- POST /api/sessions/register
- POST /api/sessions/login
- GET /api/sessions/current
- POST /api/sessions/logout

### Probar los endpoints

Desde Swagger UI, desplegar un endpoint, seleccionar Try it out, completar los parámetros y ejecutar la solicitud.

Los endpoints de mocks utilizan el parámetro opcional qty, que acepta números enteros entre 1 y 100. El valor predeterminado es 1.

GET /api/users requiere una cookie JWT válida y permisos de administrador. Sin autenticación devuelve HTTP 401 y sin permisos devuelve HTTP 403.

POST /api/mocks/seed inserta datos reales de prueba en MongoDB mediante una transacción. Utilizarlo únicamente cuando se desee cargar registros.

Los endpoints GET de mocks generan datos ficticios sin guardarlos en la base de datos.

### Autenticación desde Swagger

POST /api/sessions/register recibe first_name, last_name, email y password mediante un body JSON. La contraseña debe tener al menos 6 caracteres.

POST /api/sessions/login recibe email y password. Si las credenciales son correctas, el servidor establece la cookie HttpOnly currentUser con un JWT válido durante una hora.

GET /api/sessions/current requiere esa cookie y devuelve los datos del usuario autenticado. POST /api/sessions/logout elimina la cookie y no requiere autenticación previa.

GET /api/users requiere un usuario autenticado con rol ADMIN. Los usuarios registrados normalmente reciben el rol USER, por lo que no pueden acceder a esa operación sin permisos adicionales.

POST /api/mocks/seed recibe qty como parámetro de consulta y no requiere body JSON. Inserta datos en MongoDB; utilizarlo con precaución.

### Schemas reutilizables

La especificación OpenAPI incluye los schemas User, OrderItem, Order, Delivery, ErrorResponse y SuccessResponse.

### Organización de Swagger

La configuración principal se encuentra en src/config/swagger.config.js. Los schemas están en src/docs/schemas y las operaciones documentadas en src/docs/paths.

### Alcance actual

Además de los endpoints de mocks, el módulo Orders dispone de rutas funcionales para listar pedidos, consultar por ID, crear pedidos y actualizar su estado. Las entregas continúan disponibles mediante los endpoints de mocks.
### Tests automatizados de Swagger

El proyecto incluye pruebas automatizadas de la documentación OpenAPI mediante node:test, sin dependencias adicionales.

Para ejecutarlas:

```bash
npm run test:swagger
```

Las pruebas verifican la estructura básica de OpenAPI, los cinco tags, los seis schemas reutilizables, las descripciones y respuestas de las operaciones, y las referencias internas. No requieren iniciar el servidor ni conectarse a MongoDB.

Estas pruebas no sustituyen la validación completa del estándar OpenAPI ni las pruebas funcionales de los endpoints.

---

# Pre-entrega Módulo 6 — Testing funcional de la API

## Objetivo

Implementar pruebas funcionales automatizadas sobre la API REST de ShipNow mediante Mocha, Chai y Supertest, validando respuestas HTTP, persistencia, autenticación, autorización y manejo de errores.

## Herramientas

- Mocha: ejecución y organización de pruebas funcionales.
- Chai: aserciones sobre respuestas y datos.
- Supertest: solicitudes HTTP directamente sobre la aplicación Express.
- mongodb-memory-server: instancia temporal de MongoDB con Replica Set.
- node:test: pruebas independientes de la especificación Swagger.

## Entorno de pruebas

Las pruebas funcionales utilizan una instancia temporal de MongoDB
administrada mediante mongodb-memory-server.

No es necesario disponer de una cuenta de MongoDB Atlas, instalar
MongoDB manualmente ni configurar archivos .env o .env.test para testing.

El script scripts/runFunctionalTests.js inicia automáticamente un
Replica Set de un nodo con soporte para transacciones.

### Configuración automática

| Variable | Valor utilizado durante testing |
| --- | --- |
| NODE_ENV | test |
| PORT | 4001 |
| MONGODB_URI | URI local generada automáticamente |
| JWT_SECRET | Clave aleatoria exclusiva para cada ejecución |
| JWT_EXPIRES_IN | 1h |
| Base de datos | shipnow_test |

Las variables de correo se inicializan vacías en el entorno de testing.

La utilidad tests/helpers/testDatabase.js verifica que:

- NODE_ENV sea test.
- La conexión utilice el protocolo mongodb.
- El servidor de MongoDB sea local (127.0.0.1).
- La base de datos sea exclusivamente shipnow_test.

Mocha establece una conexión compartida mediante
tests/helpers/globalSetup.js y la cierra al finalizar.

Los tests generan sus propios datos y realizan la limpieza correspondiente.
No se utilizan datos cargados manualmente ni se ejecuta dropDatabase().

Al finalizar la suite, el ejecutor detiene la instancia temporal de MongoDB.

## Endpoints funcionales de pedidos

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | /api/orders | Lista los pedidos registrados |
| GET | /api/orders/:id | Consulta un pedido por su ID |
| POST | /api/orders | Crea un pedido |
| PATCH | /api/orders/:id/status | Actualiza el estado de un pedido |

### Ejemplo de creación de pedido

```json
{
  "user": "507f1f77bcf86cd799439011",
  "products": [
    {
      "product": "507f191e810c19729de860ea",
      "quantity": 2
    }
  ],
  "total": 1500,
  "priority": "HIGH"
}
```

Los identificadores del ejemplo son ilustrativos. El servicio valida su formato, pero no comprueba actualmente que los usuarios y productos referenciados existan.

Estados permitidos: `PENDING`, `CONFIRMED`, `PREPARING`, `DELIVERED` y `CANCELLED`.

Ejemplo de actualización:

```json
{
  "status": "CONFIRMED"
}
```

**Advertencia:** las rutas de pedidos todavía no cuentan con middleware de autenticación y autorización. No deben exponerse públicamente sin incorporar controles de acceso.

## Casos cubiertos

- Generación de usuarios, repartidores, pedidos y entregas mock.
- Validación de cantidades incorrectas.
- Inserción de datos mediante el endpoint seed.
- Listado, creación y consulta individual de pedidos.
- Actualización del estado de un pedido.
- Rechazo de datos incompletos y cantidades inválidas.
- Rechazo de estados e identificadores incorrectos.
- Respuestas 404 para recursos inexistentes.
- Respuestas 401 y 403 para autenticación y permisos.
- Consulta de usuarios con rol administrador.
- Verificación del endpoint de logging.
- Acceso a Swagger UI y manejo de rutas inexistentes.

## Ejecutar las pruebas

### Requisitos

- Node.js 22.
- npm.
- Conexión a Internet para instalar las dependencias y descargar
  el binario de MongoDB durante la instalación o primera ejecución.

Desde una copia del repositorio:

~~~bash
npm ci
npm test
~~~

No es necesario iniciar el servidor Express manualmente ni configurar
credenciales de MongoDB.

El comando npm test ejecuta las pruebas funcionales con Mocha,
Chai y Supertest, seguidas por las pruebas de Swagger con node:test.

También pueden ejecutarse por separado:

~~~bash
npm run test:functional
npm run test:swagger
~~~

## Resultados de testing

- 44 pruebas funcionales.
- 9 pruebas de Swagger.
- 53 pruebas automatizadas en total.
- Validación de respuestas exitosas y errores HTTP.
- Persistencia de datos y transacciones de MongoDB.
- Autenticación y autorización.
- Carga, validación y limpieza de archivos.
- Entorno temporal independiente de la base de desarrollo.

Para comprobar la repetibilidad:

~~~bash
npm test && npm test
~~~

Cada ejecución inicia su propia instancia temporal de MongoDB.

## Documentación OpenAPI

Los endpoints CRUD de pedidos se encuentran documentados en `src/docs/paths/orders.paths.js` y registrados en la configuración de Swagger.

Con el servidor iniciado, consultar:

http://localhost:4000/api/docs/


---

# Pre-entrega Módulo 7 — Carga de archivos

## Objetivo

Implementar la carga de documentos de usuarios y comprobantes de pedidos mediante Multer, con validaciones, persistencia de metadatos, manejo centralizado de errores y pruebas automatizadas.

## Tecnologías

- Multer para procesar archivos multipart/form-data.
- Express para gestionar las solicitudes HTTP.
- MongoDB y Mongoose para almacenar metadatos.
- Winston para registrar cargas y solicitudes rechazadas.
- Mocha, Chai y Supertest para las pruebas funcionales.
- Swagger y OpenAPI 3.0.3 para documentar los endpoints.

## Configuración y almacenamiento

La configuración de Multer se encuentra en `src/config/multer.config.js`.

- `uploads/users/`: documentos de usuarios.
- `uploads/orders/`: comprobantes de pedidos.

Los archivos reciben nombres únicos y la carpeta `uploads/` está excluida de Git.

### Restricciones

| Característica | Valor |
| --- | --- |
| Tamaño máximo | 5 MB |
| Formatos permitidos | PDF, JPG/JPEG y PNG |
| Campo de archivo | `file` |
| Tipo de solicitud | `multipart/form-data` |

Además del MIME declarado, el servicio verifica la firma inicial del archivo para detectar contenidos incompatibles con su formato.

## Endpoints

### POST /api/users/:id/documents

Carga un documento asociado a un usuario existente. Requiere una cookie JWT válida y permisos de administrador.

Campos obligatorios:

- `file`: archivo PDF, JPG o PNG.
- `documentType`: `DNI`, `LICENSE` u `OTHER`.

Ejemplo:

~~~bash
curl -i -X POST \
  "http://localhost:4000/api/users/ID_USUARIO/documents" \
  -H "Cookie: currentUser=TOKEN_JWT" \
  -F "documentType=DNI" \
  -F "file=@./documento.pdf"
~~~

Reemplazar los identificadores, el token y la ruta del archivo por valores válidos.

Respuesta exitosa: HTTP 201, con el usuario actualizado en `payload`.

### POST /api/orders/:id/proof

Carga un comprobante asociado a un pedido existente.

Campo obligatorio: `file`.

Ejemplo:

~~~bash
curl -i -X POST \
  "http://localhost:4000/api/orders/ID_PEDIDO/proof" \
  -F "file=@./comprobante.pdf"
~~~

Respuesta exitosa: HTTP 201, con el pedido actualizado en `payload`.

**Advertencia de seguridad:** esta ruta todavía no requiere autenticación. Se deben incorporar controles de acceso antes de exponerla públicamente.

## Metadatos

El esquema `src/models/FileMetadata.js` registra:

| Campo | Descripción |
| --- | --- |
| originalName | Nombre original |
| filename | Nombre generado por el servidor |
| path | Ruta del archivo |
| mimeType | Tipo MIME |
| size | Tamaño en bytes |
| documentType | Tipo de documento |
| uploadedAt | Fecha de carga |

Los usuarios almacenan sus archivos en `documents` y los pedidos en `proofs`. Los comprobantes utilizan el tipo `ORDER_PROOF`.

## Validaciones y errores

| Código | HTTP | Motivo |
| --- | --- | --- |
| FILE_REQUIRED | 400 | Falta el archivo |
| INVALID_FILE_TYPE | 400 | Formato o contenido inválido |
| INVALID_DOCUMENT_TYPE | 400 | Tipo de documento inválido |
| INVALID_FILE_FIELD | 400 | Campo incorrecto |
| FILE_TOO_LARGE | 413 | Archivo superior a 5 MB |
| USER_NOT_FOUND | 404 | Usuario inexistente |
| ORDER_NOT_FOUND | 404 | Pedido inexistente |
| UNAUTHORIZED | 401 | Falta autenticación |
| FORBIDDEN | 403 | Permisos insuficientes |
| FILE_SAVE_ERROR | 500 | Error de almacenamiento |

El sistema intenta eliminar los archivos guardados cuando una operación falla, para evitar archivos residuales.

## Swagger

Los endpoints están documentados en `src/docs/paths/uploads.paths.js`.

Con el servidor iniciado, consultar:

http://localhost:4000/api/docs/

La documentación incluye los formularios multipart, tipos de documento,
permisos, respuestas HTTP y ejemplos concretos de solicitudes.

| Endpoint | Archivo de ejemplo | documentType |
| --- | --- | --- |
| POST /api/users/{id}/documents | dni.pdf | DNI |
| POST /api/orders/{id}/proof | comprobante.pdf | No requerido |

Los nombres de archivo son ilustrativos. Desde Swagger UI se debe
seleccionar un archivo real mediante el campo file.

Los ejemplos también se verifican mediante una prueba automatizada
de la especificación OpenAPI.

## Pruebas automatizadas

Las pruebas funcionales se encuentran en tests/functional/uploads.test.js.

El módulo incluye 15 casos funcionales que verifican:

- Carga exitosa de documentos y comprobantes.
- Persistencia de metadatos en MongoDB.
- Validación de MIME y firma binaria.
- Restricción de tamaño máximo de 5 MB.
- Validación de campos y tipos de documento.
- Rechazo de usuarios y pedidos inexistentes.
- Autenticación y autorización.
- Limpieza de archivos ante solicitudes rechazadas.
- Limpieza de archivos ante fallos simulados de persistencia.

### Ejecutar las pruebas funcionales

~~~bash
npm run test:functional
~~~

### Ejecutar las pruebas Swagger

~~~bash
npm run test:swagger
~~~

### Ejecutar la suite completa

~~~bash
npm test
~~~

La suite completa contiene 53 pruebas: 44 funcionales y 9 de Swagger.

El entorno se configura automáticamente mediante mongodb-memory-server,
sin necesidad de credenciales externas ni archivos de entorno para testing.

## Consideraciones para producción

- Incorporar autenticación y autorización a la carga de comprobantes.
- Restringir el acceso a los archivos almacenados.
- Evaluar almacenamiento externo y políticas de retención.
- Incorporar análisis antivirus y controles adicionales.
- Establecer límites de almacenamiento por usuario.
