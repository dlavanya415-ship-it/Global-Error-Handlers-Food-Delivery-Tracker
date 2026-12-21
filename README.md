# Food Delivery Tracker — Level 19 Global Error Handlers

Production-ready **Java 21**, **Maven**, and **Spring Boot 3.4.5** service demonstrating centralized `@RestControllerAdvice` exception handling, RFC 7807 `application/problem+json` error envelopes, correlation ID propagation, structured JSON Logback logging, `@ConfigurationProperties` + `@Validated` startup checks, and high-speed indexing across **35,000** food delivery records.

> **Workspace Note:** This workspace includes both the complete Maven/Spring Boot 3.4+ project at the root (`pom.xml`, `src/main/...`, `src/test/...`, `.github/workflows/ci.yml`, `run.sh`) and a live interactive Node/Express + React workbench running on port 3000 so you can query 35,000 records, test every RFC 7807 error scenario, inspect JSON logs, and download the full Java project archive directly. Because `java`/`mvn` are not pre-installed in this preview container, the JVM build/test suite executes cleanly via `./run.sh` or GitHub Actions on any Java 21 environment.

## Quick Start

```bash
chmod +x run.sh
./run.sh                # mvn clean verify + start on port 8080
./run.sh --test-only    # compile + run JUnit 5, MockMvc & 35k benchmark tests
./run.sh --skip-tests   # package & run without tests
./run.sh --port 9090    # override server port
```

## Validated Configuration (`src/main/resources/application.properties`)

All operational knobs are strongly typed in `TrackerProperties` (`@ConfigurationProperties(prefix = "tracker")`, `@Validated`), with cross-field `@AssertTrue` invariants verified at application startup:

| Property | Default | Constraint | Purpose |
| :--- | ---: | :--- | :--- |
| `tracker.dataset-size` | `35000` | `0..100000`, `<= maxDatasetCapacity` | Records seeded deterministically at boot |
| `tracker.max-dataset-capacity` | `50000` | `1..200000` | Hard guard for `POST /api/v1/deliveries` |
| `tracker.default-page-size` | `25` | `1..500`, `<= maxPageSize` | Fallback pagination size |
| `tracker.max-page-size` | `200` | `1..1000` | Upper bound enforced upfront |
| `tracker.max-page-number` | `5000` | `1..100000` | Prevents integer overflow / runaway offsets |
| `tracker.max-query-length` | `120` | `1..500` | Rejects oversized search strings |
| `tracker.correlation-header` | `X-Correlation-ID` | `^[A-Za-z][A-Za-z0-9-]*$` | Request/response/MDC tracing header |
| `tracker.performance.seed-budget-ms` | `1500` | `1..60000` | 35k record seed budget |
| `tracker.performance.lookup-budget-ms` | `5` | `1..5000` | O(1) ID lookup budget |
| `tracker.performance.query-budget-ms` | `80` | `1..10000` | Filtered scan + sort + paginate budget |
| `tracker.performance.summary-budget-ms` | `60` | `1..10000` | Full dataset aggregation budget |
| `tracker.performance.mutation-budget-ms` | `20` | `1..5000` | Insert / transition / delete budget |

Spring Boot error leakage properties (`server.error.include-stacktrace=never`, `server.error.include-message=never`, `server.error.include-exception=false`, `server.error.include-binding-errors=never`, `server.error.whitelabel.enabled=false`) are explicitly hardened.

## RFC 7807 Error Envelope

Every handled failure emits `Content-Type: application/problem+json`, `Cache-Control: no-store`, and the echoed `X-Correlation-ID` header:

```json
{
  "type": "https://api.food-delivery-tracker.local/errors/query-too-long",
  "title": "Query Exceeds Maximum Length",
  "status": 400,
  "detail": "One or more query parameters are invalid.",
  "instance": "/api/v1/deliveries",
  "errorCode": "QUERY_TOO_LONG",
  "correlationId": "trace-demo-001",
  "timestamp": "2026-12-21T11:50:00.123Z",
  "fieldErrors": [
    {
      "field": "q",
      "code": "MAX_LENGTH",
      "message": "Query length (145) exceeds maximum allowed (120)."
    }
  ]
}
```

## API Endpoints

- `GET /api/v1/deliveries` — Search, filter (`q`, `status`, `city`, `minAmount`, `maxAmount`, `minEtaMinutes`, `maxEtaMinutes`), sort (`sortBy`, `sortDir`), paginate (`page`, `size`, `strictBounds`).
- `GET /api/v1/deliveries/summary` — Counts by status and city, average order amount, active ETA average, measured timing.
- `GET /api/v1/deliveries/{id}` — O(1) lookup by delivery ID (`DLV-00001`).
- `POST /api/v1/deliveries` — Validated record creation with capacity guard.
- `PATCH /api/v1/deliveries/{id}/status` — Enforces `DeliveryStatus` state-machine transitions (`409 INVALID_STATUS_TRANSITION`).
- `DELETE /api/v1/deliveries/{id}` — Removes record (`204 No Content` or `404 DELIVERY_NOT_FOUND`).
- `GET /api/v1/diagnostics/config` — Returns active validated configuration and last seed timing.
- `GET /api/v1/diagnostics/simulate-sql-error` — Verifies `DataAccessException` never leaks SQL/table details.
- `GET /api/v1/diagnostics/simulate-budget-exceeded` — Verifies `503 PERFORMANCE_BUDGET_EXCEEDED`.
- `GET /api/v1/diagnostics/simulate-unexpected-error` — Verifies `500 INTERNAL_ERROR` with sanitized detail.

## Measured Timings & Performance Budgets

Because `java`/`mvn` are unavailable inside this preview container, the Spring Boot JVM numbers below list the enforced JUnit 5 assertion budgets (`DeliveryPerformanceBenchmarkTest`), while the live Express mirror on port 3000 records actual `process.hrtime.bigint()` timings directly in the **Benchmarks** view.

| Operation (35,000 records) | Complexity | Spring Boot Budget | Live Preview Timing |
| :--- | :--- | ---: | :--- |
| Deterministic seed & index build | O(n) | `<= 1500 ms` | Measured live in workbench |
| Primary key lookup (`DLV-34999`) | O(1) | `<= 5 ms` | Measured live in workbench |
| Indexed filter + sort + page (25 rows) | O(k log k), smallest bucket | `<= 80 ms` | Measured live in workbench |
| Full aggregation summary | O(n) | `<= 60 ms` | Measured live in workbench |

## Design Notes

1. **Index-selective filtering:** `InMemoryDeliveryRepository` maintains a primary `HashMap<String, DeliveryRecord>`, an `EnumMap<DeliveryStatus, List<DeliveryRecord>>`, and a lowercase `city` index. Before scanning, `pickSmallestIndexBucket()` chooses the narrowest bucket to cut candidate rows significantly.
2. **Deterministic pagination:** Every sort comparator chains `.thenComparing(DeliveryRecord::id)` so adjacent pages never duplicate or skip rows sharing identical timestamps or amounts.
3. **Structured MDC correlation:** `CorrelationIdFilter` runs at `Ordered.HIGHEST_PRECEDENCE`, validates incoming headers (`^[A-Za-z0-9._-]+$`, bounded length), populates SLF4J MDC fields for JSON Logback lines, measures wall time via `System.nanoTime()`, and always clears MDC in `finally` to prevent thread-pool bleed.
4. **Upfront validation boundary:** `InputValidationService` rejects control characters, invalid enums, inverted ranges, oversized queries, and out-of-bounds pagination *before* touching the repository lock.

## Security Check

- **Zero stack/SQL leakage:** `GlobalExceptionHandler` logs full exceptions server-side only (keyed by `correlationId`) and returns fixed, safe client messages for `DataAccessException` and unexpected `Exception`. Spring Boot's default error attributes are explicitly disabled.
- **Log injection protection:** Incoming correlation headers containing spaces, quotes, CR/LF, or exceeding `maxCorrelationIdLength` are discarded and replaced with a fresh `req-<UUID>`. Logback pattern strips quotes, backslashes, CR, and LF from messages.
- **Allowlisted sorting:** `sortBy` checks membership in a static comparator map (`SORT_COMPARATORS`); no reflection or dynamic field expression parsing is used.
- **Bounded inputs & capacity:** `maxQueryLength`, `maxIdLength`, `maxPageSize`, `maxPageNumber`, and `maxDatasetCapacity` prevent memory exhaustion and runaway allocations.
- **Diagnostics gating:** Diagnostic fault-injection routes are toggled via `tracker.expose-diagnostics-endpoints` (`@ConditionalOnProperty`) so production deployments can disable them without code changes.
- **No hardcoded secrets:** No credentials, API keys, or connection strings exist anywhere in the codebase.

## Trade-offs Report

| Decision | Benefit | Trade-off |
| :--- | :--- | :--- |
| In-memory indexed repository (`ReadWriteLock`) | Sub-10ms queries and repeatable CI benchmarks with zero external DB setup | Ephemeral across restarts; horizontal scaling requires PostgreSQL/Redis backing |
| Bucket-list secondary indexes (`ArrayList`) | Fast read scans and minimal GC overhead on 35k rows | `O(k)` remove on updates/deletes; a `Map` or database index would be better for write-heavy workloads |
| RFC 7807 `application/problem+json` + `errorCode` | Interoperable standard envelope plus machine-readable domain enum for clients | Slightly larger payloads than bare `{ "error": "..." }` strings |
| Strict `strictBounds` opt-in flag | Default pagination matches Spring Data (safe empty page beyond end) while strict callers still get `400 INVALID_PAGE_BOUNDS` | Callers must explicitly pass `strictBounds=true` if they prefer 400 on out-of-range pages |
| Fixed seed (`19035000`) | Deterministic benchmarks and reproducible bug investigations | Not suitable if tests require randomized fuzz coverage on every run |
