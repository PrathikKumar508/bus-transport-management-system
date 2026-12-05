# Shared API and Data Contract

This document is the integration contract for all three team members. Keep field names, role names, and response shapes consistent across modules.

## Local services

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5002`
- MongoDB database: `college_transport`

## Authentication

Protected requests must send:

```http
Authorization: Bearer <jwt-token>
```

Available roles are exactly:

```text
admin
student
driver
```

Admin management endpoints must use both authentication and Admin authorization. Students and drivers must only receive records relevant to their own account or assignments.

## Common response conventions

Successful collection responses use a named array:

```json
{ "buses": [] }
```

Successful single-record responses use a named object:

```json
{ "bus": {} }
```

Errors use:

```json
{ "message": "Human-readable error message" }
```

## Existing Member 1 models

### User

```text
_id
name: string
email: string, unique, lowercase
password: hashed string, never return to clients
role: admin | student | driver
isActive: boolean
```

### Bus

```text
_id
busNumber: string, unique, uppercase
registrationNumber: string, unique, uppercase
capacity: positive integer
status: available | active | maintenance
```

### Driver

```text
_id
name: string
licenseNumber: string, unique, uppercase
phone: string
email: string, lowercase
status: available | assigned | inactive
```

## Existing endpoints

### Authentication

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Register student or driver |
| POST | `/api/auth/login` | Public | Return JWT and public user |
| GET | `/api/auth/me` | Authenticated | Return current user |

### Buses

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/buses` | Admin | List buses |
| GET | `/api/buses/:id` | Admin | Get one bus |
| POST | `/api/buses` | Admin | Create bus |
| PUT | `/api/buses/:id` | Admin | Update bus |
| DELETE | `/api/buses/:id` | Admin | Delete bus |

### Drivers

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/drivers` | Admin | List drivers |
| GET | `/api/drivers/:id` | Admin | Get one driver |
| POST | `/api/drivers` | Admin | Create driver |
| PUT | `/api/drivers/:id` | Admin | Update driver |
| DELETE | `/api/drivers/:id` | Admin | Delete driver |

`PUT /api/drivers/:id` accepts an optional `password`. When it is empty, the linked Driver User password is preserved. When an existing Driver has no `userId`, the normalized email is matched against an existing `driver` User and linked safely; if no matching User exists, an initial password is required to create one. An email already used by another role returns `409`, and a missing initial password returns `400`. Passwords are bcrypt-hashed and are never included in responses.

### Routes — admin only

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/routes` | Admin | List routes |
| GET | `/api/routes/:id` | Admin | Get one route |
| POST | `/api/routes` | Admin | Create route |
| PUT | `/api/routes/:id` | Admin | Update route |
| DELETE | `/api/routes/:id` | Admin | Delete route when unreferenced |

### Stops — admin only

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/routes/:routeId/stops` | Admin | List stops for a route |
| POST | `/api/routes/:routeId/stops` | Admin | Create stop for a route |
| GET | `/api/stops?routeId=:routeId` | Admin | List stops, optionally filtered by route |
| PUT | `/api/stops/:id` | Admin | Update stop |
| DELETE | `/api/stops/:id` | Admin | Delete stop when unreferenced |

### Schedules — admin only

The implementation uses recurring-weekly fields. `isActive: false` is the supported deactivated state.

```text
_id
busId: ObjectId, required, ref Bus
driverId: ObjectId, required, ref Driver
routeId: ObjectId, required, ref Route
departureTime: string, required, HH:mm
arrivalTime: string, required, HH:mm
daysOfWeek: string[], required, unique values from monday through sunday
isActive: boolean, default true
```

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/schedules` | Admin | List schedules with populated bus, driver and route details |
| GET | `/api/schedules/:id` | Admin | Get one schedule |
| POST | `/api/schedules` | Admin | Create schedule |
| PUT | `/api/schedules/:id` | Admin | Update schedule |
| DELETE | `/api/schedules/:id` | Admin | Deactivate schedule |

Example request:

```json
{
  "busId": "507f1f77bcf86cd799439011",
  "driverId": "507f1f77bcf86cd799439012",
  "routeId": "507f1f77bcf86cd799439013",
  "departureTime": "08:00",
  "arrivalTime": "09:00",
  "daysOfWeek": ["monday", "wednesday", "friday"],
  "isActive": true
}
```

Successful single-schedule responses use `{ "schedule": {} }`; list responses use `{ "schedules": [] }`.

Schedule validation requires all referenced records to exist, buses to be `available` or `active`, drivers to be non-`inactive`, and routes to be active. Arrival must be later than departure, times must use `HH:mm`, and weekdays must be valid and non-duplicated. Active schedules are rejected when the same bus or driver has an overlapping time interval on a shared weekday. Inactive schedules are ignored for conflict checks, and updates exclude the schedule being updated.

## Contracts for Member 2

### Route

```text
_id
name: string
description: string, optional
isActive: boolean
```

### Stop

```text
_id
routeId: ObjectId, required
name: string
sequence: positive integer
pickupTime: string, optional
```

Recommended endpoints:

```text
GET    /api/routes
POST   /api/routes
GET    /api/routes/:id
PUT    /api/routes/:id
DELETE /api/routes/:id
GET    /api/routes/:routeId/stops
POST   /api/routes/:routeId/stops
PUT    /api/stops/:id
DELETE /api/stops/:id
```

### Schedule

```text
_id
busId: ObjectId, required
driverId: ObjectId, required
routeId: ObjectId, required
departureTime: string, HH:mm
arrivalTime: string, HH:mm
daysOfWeek: string[]
isActive: boolean
```

Schedule creation must verify that the referenced bus, driver and route exist and are active/eligible, and that the bus and driver have no overlapping assignment on common weekdays.

### Student Management — admin only

Student registration remains public through `/api/auth/register`. The management endpoints below are protected by authentication and `authorize('admin')`.

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/students` | Admin | List students; accepts optional `?search=` for name or student ID |
| GET | `/api/students/:id` | Admin | Get one student |
| PUT | `/api/students/:id` | Admin | Update student profile details |
| PATCH | `/api/students/:id/status` | Admin | Activate or deactivate the linked User account |

Successful list responses use `{ "students": [] }`; single-record responses use `{ "student": {} }`. Student responses include `studentId`, `name`, `department`, `year`, `phone`, and safe linked-user fields (`id`, `name`, `email`, `role`, `isActive`). Password hashes are never returned.

Student updates validate required profile fields, validate MongoDB IDs, reject duplicate `studentId` values, synchronize the linked User name, and preserve the linked User role. Status updates modify only the linked User `isActive` field and require a boolean `isActive` value.

### Role Dashboards

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/student/dashboard` | Authenticated student only | Return the authenticated student's profile and active allocation, if any |
| GET | `/api/driver/dashboard` | Authenticated driver only | Return the authenticated driver's active schedules, stops and allocated students |

`GET /api/admin/stats` is Admin-only and returns `{ "stats": { "totalBuses": 0, "totalDrivers": 0, "totalStudents": 0, "activeAllocations": 0 } }`. Counts come from the Bus, Driver, Student and active Allocation collections respectively.

Student dashboard identity is derived from the JWT-authenticated User's `_id` and the Student `userId` reference. It never accepts a student ID from the client. A student response uses `{ "student": {}, "allocation": null }` when no active allocation exists; otherwise `allocation` contains safe bus, route, stop, schedule and driver details.

Driver dashboard identity is derived from the JWT-authenticated User's `_id` and the Driver `userId` reference. It returns `{ "driver": {}, "schedules": [] }` for a driver without active schedules. Student data in driver responses is limited to student ID, name, department and allocated pickup stop. Passwords and password hashes are never returned.

## Contracts for Member 3

### Student

```text
_id
userId: ObjectId, required
studentId: string, unique
name: string
department: string
year: string
phone: string, optional
```

### Allocation

```text
_id
studentId: ObjectId, required
scheduleId: ObjectId, required
routeId: ObjectId, required
stopId: ObjectId, required
status: active | cancelled
allocatedAt: date
```

Allocation creation must verify:

1. Student, schedule, route, and stop exist.
2. The student account is active.
3. The schedule, its bus, driver and route are active/eligible.
4. The stop belongs to the selected route.
5. The selected route matches the schedule route.
6. The bus has remaining capacity.
7. The student has no other active allocation.
8. Cancelled allocations do not count toward capacity and permit reallocation.

The bus stores an internal `activeAllocationCount` counter. Allocation creation reserves capacity with an atomic conditional increment, and cancellation releases it with an atomic decrement. A partial unique index on active `studentId` prevents simultaneous active allocations for one student. If allocation creation fails after reservation, the reservation is released.

Recommended endpoints:

```text
GET    /api/allocations
GET    /api/allocations/:id
POST   /api/allocations
PATCH  /api/allocations/:id/cancel
```

Allocation list filters are optional: `studentId`, `scheduleId`, `routeId`, and `status` (`active` or `cancelled`). Successful collection responses use `{ "allocations": [] }`; single-record responses use `{ "allocation": {} }`.

Example request:

```json
{
  "studentId": "507f1f77bcf86cd799439011",
  "scheduleId": "507f1f77bcf86cd799439012",
  "routeId": "507f1f77bcf86cd799439013",
  "stopId": "507f1f77bcf86cd799439014"
}
```

### Bus Service Status & Delay Notifications

`ServiceStatus` tracks the live operational status and optional delay notice for an active schedule (`on_time | delayed | departed | completed | cancelled`), with `delayMinutes` (`1..240` when `delayed`, `0` otherwise) and optional `message` (up to 240 characters).

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/student/service-status` | Authenticated student only | Return live service status for the authenticated student's active allocation |
| GET | `/api/driver/service-statuses` | Authenticated driver only | List live service statuses for the authenticated driver's active schedules |
| PUT | `/api/driver/schedules/:scheduleId/service-status` | Authenticated driver only | Create or update live service status for one of the driver's assigned schedules |
| DELETE | `/api/driver/schedules/:scheduleId/service-status` | Authenticated driver only | Clear the live service status notice for one of the driver's assigned schedules |
| GET | `/api/allocations/service-statuses` | Admin | List all published schedule service statuses |
| PUT | `/api/allocations/service-statuses/:scheduleId` | Admin | Publish or update live service status for an active schedule |
| DELETE | `/api/allocations/service-statuses/:scheduleId` | Admin | Clear the live service status notice for a schedule |

## Integration rules

- Use `ObjectId` references between collections; do not duplicate full records.
- Do not rename the existing fields without discussing it with the team.
- Do not return password hashes in API responses.
- Use the existing error response format.
- Keep Admin-only operations protected with `authorize('admin')`.
- Add new routes in `server/server.js` using the `/api/...` prefix.
- Update this document when a field or endpoint is agreed to change.
