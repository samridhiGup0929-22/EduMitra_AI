# EduMitra API

Initial modular Express API for student authentication. MongoDB stores student
accounts; passwords are hashed with bcrypt and successful authentication returns
a signed JWT.

## Requirements

- Node.js 20 or newer
- npm
- MongoDB running locally or an accessible MongoDB connection string

## Setup

From this directory:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` and set:

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | HTTP port; defaults to `5000` |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Random secret of at least 32 UTF-8 bytes |
| `JWT_EXPIRES_IN` | No | JWT lifetime accepted by `jsonwebtoken`; defaults to `1h` |

Generate a secret rather than using the example placeholder. For example, in
PowerShell:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Do not commit `.env`.

## Run

```powershell
npm run dev
```

For production-style startup:

```powershell
npm start
```

The API connects to MongoDB before listening. `GET /api/health` returns HTTP
503 while MongoDB is disconnected and HTTP 200 when it is connected.

## API

All request bodies must be JSON. Passwords must be at least 8 characters and
no more than 72 UTF-8 bytes.

### Register a student

`POST /api/auth/register`

```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "a-strong-password"
}
```

Returns HTTP 201 with a JWT and public user details. Duplicate email addresses
return HTTP 409.

### Log in

`POST /api/auth/login`

```json
{
  "email": "aarav@example.com",
  "password": "a-strong-password"
}
```

Returns HTTP 200 with a JWT and public user details. Invalid credentials return
HTTP 401 with a generic message.

### Current authenticated student

`GET /api/auth/me`

Send the token in the `Authorization` header:

```text
Authorization: Bearer <token>
```

### Health

`GET /api/health`

Returns service and MongoDB connectivity status.

## Error responses

Errors use a JSON object with an `error` message. Validation failures return
HTTP 400, duplicate email returns HTTP 409, missing/invalid authentication
returns HTTP 401, and unknown routes return HTTP 404. Unexpected server errors
return a generic HTTP 500 response; details are logged on the server only.
