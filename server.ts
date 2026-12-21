import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type DeliveryStatus =
  | 'PLACED'
  | 'PREPARING'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'CANCELLED';

interface DeliveryRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  restaurantName: string;
  courierName: string;
  city: string;
  cuisine: string;
  status: DeliveryStatus;
  totalAmount: number;
  etaMinutes: number;
  distanceKm: number;
  createdAt: string;
  updatedAt: string;
}

interface FieldViolation {
  field: string;
  code: string;
  message: string;
}

interface TimingMetadata {
  durationNanos: number;
  durationMs: number;
  budgetMs: number;
  withinBudget: boolean;
  operation: string;
}

interface StructuredLogEntry {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  service: string;
  logger: string;
  correlationId: string;
  method: string;
  path: string;
  errorCode: string;
  durationMs: string;
  message: string;
}

// Mirrors src/main/resources/application.properties defaults
const CONFIG = {
  datasetSize: 35_000,
  maxDatasetCapacity: 50_000,
  randomSeed: 19_035_000,
  defaultPageSize: 25,
  maxPageSize: 200,
  maxPageNumber: 5_000,
  maxQueryLength: 120,
  maxIdLength: 32,
  maxAmount: 10_000,
  maxEtaMinutes: 300,
  correlationHeader: 'X-Correlation-ID',
  maxCorrelationIdLength: 64,
  errorBaseUri: 'https://api.food-delivery-tracker.local/errors/',
  budgetsMs: {
    seed: 1500,
    lookup: 5,
    query: 80,
    summary: 60,
    mutation: 20,
  },
} as const;

const ERROR_CATALOG = {
  DELIVERY_NOT_FOUND: { status: 404, title: 'Delivery Not Found', slug: 'delivery-not-found' },
  INVALID_QUERY_PARAM: { status: 400, title: 'Invalid Query Parameter', slug: 'invalid-query-parameter' },
  QUERY_TOO_LONG: { status: 400, title: 'Query Exceeds Maximum Length', slug: 'query-too-long' },
  INVALID_PAGE_BOUNDS: { status: 400, title: 'Pagination Out of Bounds', slug: 'invalid-page-bounds' },
  INVALID_FILTER_RANGE: { status: 400, title: 'Invalid Filter Range', slug: 'invalid-filter-range' },
  INVALID_STATUS_TRANSITION: { status: 409, title: 'Invalid Delivery Status Transition', slug: 'invalid-status-transition' },
  VALIDATION_FAILED: { status: 400, title: 'Request Validation Failed', slug: 'validation-failed' },
  TYPE_MISMATCH: { status: 400, title: 'Parameter Type Mismatch', slug: 'parameter-type-mismatch' },
  MALFORMED_REQUEST_BODY: { status: 400, title: 'Malformed JSON Request Body', slug: 'malformed-request-body' },
  RESOURCE_NOT_FOUND: { status: 404, title: 'Endpoint Not Found', slug: 'resource-not-found' },
  DATASET_CAPACITY_EXCEEDED: { status: 409, title: 'Dataset Capacity Exceeded', slug: 'dataset-capacity-exceeded' },
  PERFORMANCE_BUDGET_EXCEEDED: { status: 503, title: 'Performance Budget Exceeded', slug: 'performance-budget-exceeded' },
  DATA_STORE_ERROR: { status: 500, title: 'Data Store Error', slug: 'data-store-error' },
  INTERNAL_ERROR: { status: 500, title: 'Unexpected Server Error', slug: 'internal-error' },
} as const;

type ErrorCodeKey = keyof typeof ERROR_CATALOG;

class TrackerHttpError extends Error {
  constructor(
    public readonly errorCode: ErrorCodeKey,
    message: string,
    public readonly fieldErrors: FieldViolation[] = [],
  ) {
    super(message);
  }
}

const ALL_STATUSES: DeliveryStatus[] = [
  'PLACED',
  'PREPARING',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
];

const ALLOWED_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  PLACED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

const VALID_SORT_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'totalAmount',
  'etaMinutes',
  'distanceKm',
  'orderNumber',
  'city',
  'status',
]);

const CITIES = [
  'Seattle', 'Austin', 'Chicago', 'Denver', 'Boston',
  'Portland', 'Atlanta', 'San Diego', 'Minneapolis', 'Nashville',
];
const CUISINES = [
  'Japanese', 'Mexican', 'Italian', 'Thai', 'Indian',
  'Mediterranean', 'Korean', 'American', 'Vietnamese', 'Bakery',
];
const RESTAURANTS = [
  'Harbor Noodle Bar', 'Cedar Street Tacos', 'Trattoria Corso', 'Saffron Kitchen',
  'Pine & Hearth', 'Bento Foundry', 'Olive Branch Grill', 'Seoul Spice House',
  'Lantern Pho', 'Brioche & Grain', 'Copper Kettle', 'Redwood Ramen',
  'Mesa Verde Cocina', 'Canal Osteria', 'Cardamom Room', 'Northside Smokehouse',
];
const FIRST_NAMES = [
  'Maya', 'Liam', 'Priya', 'Noah', 'Sofia', 'Ethan', 'Hana', 'David',
  'Elena', 'Marcus', 'Nora', 'Lucas', 'Amara', 'Owen', 'Chloe', 'Ravi',
];
const LAST_NAMES = [
  'Patel', 'Chen', 'Morales', 'Kim', 'Bennett', 'Okafor', 'Rivera', 'Sato',
  'Kowalski', 'Nguyen', 'Singh', 'Murphy', 'Hassan', 'Brooks', 'Diaz', 'Park',
];

const SAFE_CORRELATION_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_ID_RE = /^[A-Za-z0-9-]+$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

// Deterministic PRNG (Mulberry32) for repeatable 35,000-record dataset generation
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function timingFrom(startNs: bigint, budgetMs: number, operation: string): TimingMetadata {
  const diffNs = process.hrtime.bigint() - startNs;
  const durationNanos = Number(diffNs > 0n ? diffNs : 0n);
  const durationMs = Math.round((durationNanos / 1_000_000) * 1000) / 1000;
  return {
    durationNanos,
    durationMs,
    budgetMs,
    withinBudget: durationMs <= budgetMs,
    operation,
  };
}

function sanitizeForLog(value: string): string {
  return value.replace(/["\\\r\n\t]/g, ' ').slice(0, 300);
}

// Structured JSON log ring buffer (most recent 150 lines)
const logBuffer: StructuredLogEntry[] = [];
function emitLog(entry: Omit<StructuredLogEntry, 'timestamp' | 'service'>): void {
  const row: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    service: 'food-delivery-tracker',
    ...entry,
    message: sanitizeForLog(entry.message),
  };
  logBuffer.unshift(row);
  if (logBuffer.length > 150) {
    logBuffer.length = 150;
  }
}

// In-memory indexed store mirroring InMemoryDeliveryRepository.java
let allRecords: DeliveryRecord[] = [];
let byId = new Map<string, DeliveryRecord>();
let byStatus = new Map<DeliveryStatus, DeliveryRecord[]>();
let byCity = new Map<string, DeliveryRecord[]>();
let lastSeedTiming: TimingMetadata | null = null;
let sequence = 35_001;

function resetIndexes(): void {
  byId = new Map();
  byStatus = new Map();
  for (const s of ALL_STATUSES) byStatus.set(s, []);
  byCity = new Map();
}

function indexRecord(rec: DeliveryRecord): void {
  byId.set(rec.id, rec);
  byStatus.get(rec.status)!.push(rec);
  const cityKey = rec.city.toLowerCase();
  const bucket = byCity.get(cityKey);
  if (bucket) bucket.push(rec);
  else byCity.set(cityKey, [rec]);
}

function removeFromSecondary(rec: DeliveryRecord): void {
  const statusArr = byStatus.get(rec.status);
  if (statusArr) {
    const i = statusArr.indexOf(rec);
    if (i >= 0) statusArr.splice(i, 1);
  }
  const cityArr = byCity.get(rec.city.toLowerCase());
  if (cityArr) {
    const i = cityArr.indexOf(rec);
    if (i >= 0) cityArr.splice(i, 1);
  }
}

function seedDataset(count: number, seed = CONFIG.randomSeed): TimingMetadata {
  const start = process.hrtime.bigint();
  const rng = mulberry32(seed);
  const anchorMs = Date.parse('2026-12-20T18:00:00Z');
  const nextRows: DeliveryRecord[] = new Array(count);
  resetIndexes();

  for (let i = 1; i <= count; i++) {
    const id = `DLV-${String(i).padStart(5, '0')}`;
    const orderNumber = `ORD-2026-${String(i).padStart(6, '0')}`;
    const customerName = `${FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]}`;
    const courierName = `${FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]}`;
    const restaurantName = RESTAURANTS[Math.floor(rng() * RESTAURANTS.length)];
    const city = CITIES[Math.floor(rng() * CITIES.length)];
    const cuisine = CUISINES[Math.floor(rng() * CUISINES.length)];
    const roll = Math.floor(rng() * 100);
    let status: DeliveryStatus;
    if (roll < 42) status = 'DELIVERED';
    else if (roll < 58) status = 'IN_TRANSIT';
    else if (roll < 71) status = 'PICKED_UP';
    else if (roll < 83) status = 'PREPARING';
    else if (roll < 92) status = 'PLACED';
    else status = 'CANCELLED';

    const totalAmount = Math.round((11.5 + rng() * 148.5) * 100) / 100;
    const etaMinutes = status === 'DELIVERED' ? 0 : 8 + Math.floor(rng() * 72);
    const distanceKm = Math.round((0.6 + rng() * 15.4) * 10) / 10;
    const createdMs = anchorMs - Math.floor(rng() * 60 * 24 * 30) * 60_000;
    const updatedMs = createdMs + (3 + Math.floor(rng() * 45)) * 60_000;

    const record: DeliveryRecord = {
      id,
      orderNumber,
      customerName,
      restaurantName,
      courierName,
      city,
      cuisine,
      status,
      totalAmount,
      etaMinutes,
      distanceKm,
      createdAt: new Date(createdMs).toISOString(),
      updatedAt: new Date(updatedMs).toISOString(),
    };
    nextRows[i - 1] = record;
    indexRecord(record);
  }

  allRecords = nextRows;
  sequence = Math.max(sequence, count + 1);
  const timing = timingFrom(start, CONFIG.budgetsMs.seed, `seed-${count}`);
  lastSeedTiming = timing;
  emitLog({
    level: 'INFO',
    logger: 'DeliveryDataSeeder',
    correlationId: 'startup-seed',
    method: 'BOOT',
    path: 'internal',
    errorCode: '',
    durationMs: timing.durationMs.toFixed(3),
    message: `Seeded ${count} delivery records in ${timing.durationMs}ms (budget ${timing.budgetMs}ms)`,
  });
  return timing;
}

function compareRecords(a: DeliveryRecord, b: DeliveryRecord, field: string, desc: boolean): number {
  let cmp = 0;
  switch (field) {
    case 'totalAmount':
      cmp = a.totalAmount - b.totalAmount;
      break;
    case 'etaMinutes':
      cmp = a.etaMinutes - b.etaMinutes;
      break;
    case 'distanceKm':
      cmp = a.distanceKm - b.distanceKm;
      break;
    case 'orderNumber':
      cmp = a.orderNumber.localeCompare(b.orderNumber);
      break;
    case 'city':
      cmp = a.city.localeCompare(b.city);
      break;
    case 'status':
      cmp = a.status.localeCompare(b.status);
      break;
    case 'updatedAt':
      cmp = a.updatedAt.localeCompare(b.updatedAt);
      break;
    case 'createdAt':
    default:
      cmp = a.createdAt.localeCompare(b.createdAt);
      break;
  }
  if (desc) cmp = -cmp;
  return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
}

interface FilterArgs {
  q: string | null;
  status: DeliveryStatus | null;
  city: string | null;
  minAmount: number | null;
  maxAmount: number | null;
  minEtaMinutes: number | null;
  maxEtaMinutes: number | null;
  page: number;
  size: number;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  strictBounds: boolean;
}

function executeSearch(filter: FilterArgs): { items: DeliveryRecord[]; total: number } {
  if (allRecords.length === 0) return { items: [], total: 0 };

  let source: DeliveryRecord[] = allRecords;
  if (filter.status) {
    const sb = byStatus.get(filter.status) ?? [];
    if (sb.length < source.length) source = sb;
  }
  if (filter.city) {
    const cb = byCity.get(filter.city.toLowerCase()) ?? [];
    if (cb.length < source.length) source = cb;
  }

  const qLower = filter.q ? filter.q.toLowerCase() : null;
  const cityLower = filter.city ? filter.city.toLowerCase() : null;
  const matched: DeliveryRecord[] = [];

  for (let i = 0; i < source.length; i++) {
    const r = source[i];
    if (filter.status && r.status !== filter.status) continue;
    if (cityLower && r.city.toLowerCase() !== cityLower) continue;
    if (filter.minAmount !== null && r.totalAmount < filter.minAmount) continue;
    if (filter.maxAmount !== null && r.totalAmount > filter.maxAmount) continue;
    if (filter.minEtaMinutes !== null && r.etaMinutes < filter.minEtaMinutes) continue;
    if (filter.maxEtaMinutes !== null && r.etaMinutes > filter.maxEtaMinutes) continue;
    if (
      qLower &&
      !(
        r.id.toLowerCase().includes(qLower) ||
        r.orderNumber.toLowerCase().includes(qLower) ||
        r.customerName.toLowerCase().includes(qLower) ||
        r.restaurantName.toLowerCase().includes(qLower) ||
        r.courierName.toLowerCase().includes(qLower) ||
        r.city.toLowerCase().includes(qLower) ||
        r.cuisine.toLowerCase().includes(qLower)
      )
    ) {
      continue;
    }
    matched.push(r);
  }

  const total = matched.length;
  if (total === 0) return { items: [], total: 0 };

  const desc = filter.sortDir === 'desc';
  matched.sort((a, b) => compareRecords(a, b, filter.sortBy, desc));

  const from = filter.page * filter.size;
  if (from >= total) return { items: [], total };
  return { items: matched.slice(from, from + filter.size), total };
}

function parseStrictNumber(raw: unknown, field: string, violations: FieldViolation[], integer: boolean): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    violations.push({ field, code: 'TYPE_MISMATCH', message: `Parameter '${field}' must be a scalar value.` });
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || (integer && !Number.isInteger(num))) {
    violations.push({
      field,
      code: 'TYPE_MISMATCH',
      message: `Parameter '${field}' must be of type ${integer ? 'Integer' : 'BigDecimal'}.`,
    });
    return null;
  }
  return num;
}

function validateId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new TrackerHttpError('INVALID_QUERY_PARAM', 'Delivery ID must not be blank.', [
      { field: 'id', code: 'BLANK_ID', message: 'Delivery ID must not be blank.' },
    ]);
  }
  if (trimmed.length > CONFIG.maxIdLength) {
    throw new TrackerHttpError(
      'INVALID_QUERY_PARAM',
      `Delivery ID exceeds maximum length of ${CONFIG.maxIdLength} characters.`,
      [{ field: 'id', code: 'MAX_LENGTH', message: `Length must be <= ${CONFIG.maxIdLength}.` }],
    );
  }
  if (!SAFE_ID_RE.test(trimmed)) {
    throw new TrackerHttpError(
      'INVALID_QUERY_PARAM',
      'Delivery ID may only contain letters, digits, and hyphens.',
      [{ field: 'id', code: 'INVALID_FORMAT', message: 'Only alphanumeric characters and hyphens are allowed.' }],
    );
  }
  return trimmed;
}

// Strict allowlist of project files exposed in the Source Explorer and ZIP download
const PROJECT_ALLOWED_ROOT_FILES = ['pom.xml', 'run.sh', 'README.md'];
const PROJECT_ALLOWED_DIRS = [
  '.github/workflows',
  'src/main/java',
  'src/main/resources',
  'src/test/java',
];

function collectProjectFiles(): Array<{ relPath: string; category: string; sizeBytes: number }> {
  const results: Array<{ relPath: string; category: string; sizeBytes: number }> = [];

  for (const file of PROJECT_ALLOWED_ROOT_FILES) {
    const abs = path.resolve(ROOT_DIR, file);
    if (abs.startsWith(ROOT_DIR + path.sep) && fs.existsSync(abs)) {
      const stat = fs.statSync(abs);
      results.push({
        relPath: file,
        category: file === 'README.md' ? 'Docs' : 'Build & CI',
        sizeBytes: stat.size,
      });
    }
  }

  function walk(dirRel: string): void {
    const absDir = path.resolve(ROOT_DIR, dirRel);
    if (!absDir.startsWith(ROOT_DIR + path.sep) || !fs.existsSync(absDir)) return;
    const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const childRel = path.posix.join(dirRel, entry.name);
      if (entry.isDirectory()) {
        walk(childRel);
      } else if (entry.isFile()) {
        const absFile = path.resolve(ROOT_DIR, childRel);
        if (!absFile.startsWith(ROOT_DIR + path.sep)) continue;
        const stat = fs.statSync(absFile);
        let category = 'Main Source';
        if (childRel.startsWith('.github/')) category = 'Build & CI';
        else if (childRel.startsWith('src/main/resources/')) category = 'Config';
        else if (childRel.startsWith('src/test/')) category = 'Test Suite';
        results.push({ relPath: childRel, category, sizeBytes: stat.size });
      }
    }
  }

  for (const dir of PROJECT_ALLOWED_DIRS) walk(dir);
  return results;
}

// Seed 35,000 records on boot
seedDataset(CONFIG.datasetSize, CONFIG.randomSeed);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// Handle malformed JSON body parser errors cleanly via RFC 7807
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    const corr = resolveCorrelationId(req.header(CONFIG.correlationHeader));
    res.setHeader(CONFIG.correlationHeader, corr);
    sendErrorEnvelope(res, req, 'MALFORMED_REQUEST_BODY', 'Request body could not be parsed as valid JSON matching the expected schema.', corr, []);
    return;
  }
  next(err);
});

function resolveCorrelationId(incoming: string | undefined): string {
  if (!incoming || !incoming.trim()) return `req-${crypto.randomUUID()}`;
  const trimmed = incoming.trim();
  if (trimmed.length > CONFIG.maxCorrelationIdLength || !SAFE_CORRELATION_RE.test(trimmed)) {
    return `req-${crypto.randomUUID()}`;
  }
  return trimmed;
}

function sendErrorEnvelope(
  res: Response,
  req: Request,
  code: ErrorCodeKey,
  detail: string,
  correlationId: string,
  fieldErrors: FieldViolation[] = [],
  startNs?: bigint,
): void {
  const meta = ERROR_CATALOG[code];
  const durationMs = startNs
    ? (Number(process.hrtime.bigint() - startNs) / 1_000_000).toFixed(3)
    : '0.000';
  res.setHeader(CONFIG.correlationHeader, correlationId);
  res.setHeader('X-Execution-Time-Ms', durationMs);
  res.setHeader('Cache-Control', 'no-store');
  res.status(meta.status).type('application/problem+json').json({
    type: `${CONFIG.errorBaseUri}${meta.slug}`,
    title: meta.title,
    status: meta.status,
    detail,
    instance: req.path,
    errorCode: code,
    correlationId,
    timestamp: new Date().toISOString(),
    ...(fieldErrors.length > 0 ? { fieldErrors } : {}),
  });

  emitLog({
    level: meta.status >= 500 ? 'ERROR' : 'WARN',
    logger: 'GlobalExceptionHandler',
    correlationId,
    method: req.method,
    path: req.path,
    errorCode: code,
    durationMs,
    message: `[${code}] ${detail}`,
  });
}

// Correlation ID + timing middleware mirroring CorrelationIdFilter.java
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const startNs = process.hrtime.bigint();
  const correlationId = resolveCorrelationId(req.header(CONFIG.correlationHeader));
  res.locals.correlationId = correlationId;
  res.locals.startNs = startNs;
  res.setHeader(CONFIG.correlationHeader, correlationId);

  res.on('finish', () => {
    const durationMs = (Number(process.hrtime.bigint() - startNs) / 1_000_000).toFixed(3);
    if (req.path !== '/v1/diagnostics/logs') {
      emitLog({
        level: res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO',
        logger: 'CorrelationIdFilter',
        correlationId,
        method: req.method,
        path: req.path,
        errorCode: res.statusCode >= 400 ? String(res.statusCode) : '',
        durationMs,
        message: `HTTP ${req.method} ${req.path} completed with status ${res.statusCode} in ${durationMs}ms`,
      });
    }
  });
  next();
});

// GET /api/v1/deliveries
app.get('/api/v1/deliveries', (req, res, next) => {
  try {
    const violations: FieldViolation[] = [];
    let primaryCode: ErrorCodeKey = 'INVALID_QUERY_PARAM';

    const rawQ = typeof req.query.q === 'string' ? req.query.q : null;
    let cleanQ: string | null = null;
    if (rawQ !== null) {
      if (CONTROL_CHAR_RE.test(rawQ)) {
        violations.push({ field: 'q', code: 'CONTROL_CHARS', message: 'Search query must not contain control characters.' });
      }
      const trimmed = rawQ.trim();
      if (trimmed.length > CONFIG.maxQueryLength) {
        primaryCode = 'QUERY_TOO_LONG';
        violations.push({
          field: 'q',
          code: 'MAX_LENGTH',
          message: `Query length (${trimmed.length}) exceeds maximum allowed (${CONFIG.maxQueryLength}).`,
        });
      } else if (trimmed.length > 0) {
        cleanQ = trimmed;
      }
    }

    let status: DeliveryStatus | null = null;
    if (typeof req.query.status === 'string' && req.query.status.trim() !== '') {
      const upper = req.query.status.trim().toUpperCase();
      if (ALL_STATUSES.includes(upper as DeliveryStatus)) {
        status = upper as DeliveryStatus;
      } else {
        violations.push({
          field: 'status',
          code: 'INVALID_ENUM',
          message: `Unsupported status '${req.query.status.trim()}'. Allowed: ${ALL_STATUSES.join(', ')}.`,
        });
      }
    }

    let city: string | null = null;
    if (typeof req.query.city === 'string' && req.query.city.trim() !== '') {
      const trimmedCity = req.query.city.trim();
      if (CONTROL_CHAR_RE.test(trimmedCity) || trimmedCity.length > 50) {
        violations.push({ field: 'city', code: 'INVALID_CITY', message: 'City filter must be 1-50 printable characters.' });
      } else {
        city = trimmedCity;
      }
    }

    const typeBefore = violations.length;
    const minAmount = parseStrictNumber(req.query.minAmount, 'minAmount', violations, false);
    const maxAmount = parseStrictNumber(req.query.maxAmount, 'maxAmount', violations, false);
    const minEtaMinutes = parseStrictNumber(req.query.minEtaMinutes, 'minEtaMinutes', violations, true);
    const maxEtaMinutes = parseStrictNumber(req.query.maxEtaMinutes, 'maxEtaMinutes', violations, true);
    const pageRaw = parseStrictNumber(req.query.page, 'page', violations, true);
    const sizeRaw = parseStrictNumber(req.query.size, 'size', violations, true);
    if (violations.length > typeBefore) primaryCode = 'TYPE_MISMATCH';

    if (minAmount !== null && (minAmount < 0 || minAmount > CONFIG.maxAmount)) {
      violations.push({ field: 'minAmount', code: 'OUT_OF_RANGE', message: `minAmount must be between 0 and ${CONFIG.maxAmount}.` });
    }
    if (maxAmount !== null && (maxAmount < 0 || maxAmount > CONFIG.maxAmount)) {
      violations.push({ field: 'maxAmount', code: 'OUT_OF_RANGE', message: `maxAmount must be between 0 and ${CONFIG.maxAmount}.` });
    }
    if (minAmount !== null && maxAmount !== null && minAmount > maxAmount) {
      primaryCode = 'INVALID_FILTER_RANGE';
      violations.push({ field: 'minAmount', code: 'RANGE_INVERTED', message: 'minAmount must be less than or equal to maxAmount.' });
    }

    if (minEtaMinutes !== null && (minEtaMinutes < 0 || minEtaMinutes > CONFIG.maxEtaMinutes)) {
      violations.push({ field: 'minEtaMinutes', code: 'OUT_OF_RANGE', message: `minEtaMinutes must be between 0 and ${CONFIG.maxEtaMinutes}.` });
    }
    if (maxEtaMinutes !== null && (maxEtaMinutes < 0 || maxEtaMinutes > CONFIG.maxEtaMinutes)) {
      violations.push({ field: 'maxEtaMinutes', code: 'OUT_OF_RANGE', message: `maxEtaMinutes must be between 0 and ${CONFIG.maxEtaMinutes}.` });
    }
    if (minEtaMinutes !== null && maxEtaMinutes !== null && minEtaMinutes > maxEtaMinutes) {
      primaryCode = 'INVALID_FILTER_RANGE';
      violations.push({ field: 'minEtaMinutes', code: 'RANGE_INVERTED', message: 'minEtaMinutes must be less than or equal to maxEtaMinutes.' });
    }

    const page = pageRaw === null ? 0 : pageRaw;
    if (pageRaw !== null && (page < 0 || page > CONFIG.maxPageNumber)) {
      primaryCode = 'INVALID_PAGE_BOUNDS';
      violations.push({ field: 'page', code: 'OUT_OF_BOUNDS', message: `page must be between 0 and ${CONFIG.maxPageNumber}.` });
    }

    const size = sizeRaw === null ? CONFIG.defaultPageSize : sizeRaw;
    if (sizeRaw !== null && (size < 1 || size > CONFIG.maxPageSize)) {
      primaryCode = 'INVALID_PAGE_BOUNDS';
      violations.push({ field: 'size', code: 'OUT_OF_BOUNDS', message: `size must be between 1 and ${CONFIG.maxPageSize}.` });
    }

    const sortBy = typeof req.query.sortBy === 'string' && req.query.sortBy.trim() !== ''
      ? req.query.sortBy.trim()
      : 'createdAt';
    if (!VALID_SORT_FIELDS.has(sortBy)) {
      violations.push({
        field: 'sortBy',
        code: 'INVALID_SORT_FIELD',
        message: `Unsupported sortBy '${sortBy}'. Allowed: ${Array.from(VALID_SORT_FIELDS).join(', ')}.`,
      });
    }

    const sortDirRaw = typeof req.query.sortDir === 'string' && req.query.sortDir.trim() !== ''
      ? req.query.sortDir.trim().toLowerCase()
      : 'desc';
    if (sortDirRaw !== 'asc' && sortDirRaw !== 'desc') {
      violations.push({ field: 'sortDir', code: 'INVALID_SORT_DIR', message: "sortDir must be 'asc' or 'desc'." });
    }

    if (violations.length > 0) {
      throw new TrackerHttpError(primaryCode, 'One or more query parameters are invalid.', violations);
    }

    const strictBounds = req.query.strictBounds === 'true';
    const startNs = process.hrtime.bigint();
    const { items, total } = executeSearch({
      q: cleanQ,
      status,
      city,
      minAmount,
      maxAmount,
      minEtaMinutes,
      maxEtaMinutes,
      page,
      size,
      sortBy,
      sortDir: sortDirRaw as 'asc' | 'desc',
      strictBounds,
    });

    const totalPages = total === 0 ? 0 : Math.ceil(total / size);
    if (strictBounds && page > 0 && page >= totalPages) {
      throw new TrackerHttpError(
        'INVALID_PAGE_BOUNDS',
        `Page index ${page} is out of range (totalPages=${totalPages}).`,
        [{
          field: 'page',
          code: 'OUT_OF_RANGE',
          message: totalPages === 0 ? 'Dataset is empty; only page 0 is allowed.' : `Valid pages are 0 through ${totalPages - 1}.`,
        }],
      );
    }

    const timing = timingFrom(startNs, CONFIG.budgetsMs.query, 'query');
    res.setHeader('X-Execution-Time-Ms', timing.durationMs.toFixed(3));
    res.json({
      content: items,
      page,
      size,
      totalElements: total,
      totalPages,
      first: page === 0,
      last: totalPages === 0 || page >= totalPages - 1,
      empty: items.length === 0,
      sortBy,
      sortDir: sortDirRaw,
      correlationId: res.locals.correlationId,
      timing,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/deliveries/summary
app.get('/api/v1/deliveries/summary', (_req, res) => {
  const startNs = process.hrtime.bigint();
  const statusCounts: Record<string, number> = {};
  for (const s of ALL_STATUSES) statusCounts[s] = 0;
  const cityCounts: Record<string, number> = {};

  let totalAmount = 0;
  let etaSum = 0;
  let activeCount = 0;
  for (let i = 0; i < allRecords.length; i++) {
    const r = allRecords[i];
    statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    cityCounts[r.city] = (cityCounts[r.city] || 0) + 1;
    totalAmount += r.totalAmount;
    if (r.status !== 'DELIVERED' && r.status !== 'CANCELLED') {
      etaSum += r.etaMinutes;
      activeCount++;
    }
  }

  const sortedCities: Record<string, number> = {};
  for (const key of Object.keys(cityCounts).sort()) {
    sortedCities[key] = cityCounts[key];
  }

  const timing = timingFrom(startNs, CONFIG.budgetsMs.summary, 'summary');
  res.setHeader('X-Execution-Time-Ms', timing.durationMs.toFixed(3));
  res.json({
    totalRecords: allRecords.length,
    byStatus: statusCounts,
    byCity: sortedCities,
    averageOrderAmount: allRecords.length === 0 ? 0 : Math.round((totalAmount / allRecords.length) * 100) / 100,
    averageEtaMinutes: activeCount === 0 ? 0 : Math.round((etaSum / activeCount) * 10) / 10,
    correlationId: res.locals.correlationId,
    timing,
  });
});

// GET /api/v1/deliveries/:id
app.get('/api/v1/deliveries/:id', (req, res, next) => {
  try {
    const id = validateId(req.params.id);
    const startNs = process.hrtime.bigint();
    const record = byId.get(id);
    const timing = timingFrom(startNs, CONFIG.budgetsMs.lookup, 'lookup');
    res.setHeader('X-Execution-Time-Ms', timing.durationMs.toFixed(3));
    if (!record) {
      throw new TrackerHttpError('DELIVERY_NOT_FOUND', `No delivery record found for id '${id}'.`);
    }
    res.json({ ...record, timing, correlationId: res.locals.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/deliveries
app.post('/api/v1/deliveries', (req, res, next) => {
  try {
    if (allRecords.length >= CONFIG.maxDatasetCapacity) {
      throw new TrackerHttpError(
        'DATASET_CAPACITY_EXCEEDED',
        `Delivery dataset has reached its configured capacity limit of ${CONFIG.maxDatasetCapacity} records.`,
      );
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const violations: FieldViolation[] = [];
    const checkStr = (field: string, min: number, max: number): string => {
      const val = body[field];
      if (typeof val !== 'string' || val.trim().length < min || val.trim().length > max) {
        violations.push({ field, code: 'SIZE', message: `${field} must be between ${min} and ${max} characters.` });
        return '';
      }
      return val.trim();
    };
    const customerName = checkStr('customerName', 2, 80);
    const restaurantName = checkStr('restaurantName', 2, 100);
    const courierName = checkStr('courierName', 2, 80);
    const city = checkStr('city', 2, 50);
    const cuisine = checkStr('cuisine', 2, 40);

    const amount = Number(body.totalAmount);
    if (!Number.isFinite(amount) || amount < 1 || amount > CONFIG.maxAmount) {
      violations.push({ field: 'totalAmount', code: 'RANGE', message: `totalAmount must be between 1.00 and ${CONFIG.maxAmount}.00.` });
    }
    const eta = Number(body.etaMinutes);
    if (!Number.isInteger(eta) || eta < 5 || eta > CONFIG.maxEtaMinutes) {
      violations.push({ field: 'etaMinutes', code: 'RANGE', message: `etaMinutes must be an integer between 5 and ${CONFIG.maxEtaMinutes}.` });
    }
    const dist = Number(body.distanceKm);
    if (!Number.isFinite(dist) || dist < 0.1 || dist > 50) {
      violations.push({ field: 'distanceKm', code: 'RANGE', message: 'distanceKm must be between 0.1 and 50.0.' });
    }

    if (violations.length > 0) {
      throw new TrackerHttpError('VALIDATION_FAILED', 'One or more request fields failed validation.', violations);
    }

    const seq = sequence++;
    const now = new Date().toISOString();
    const created: DeliveryRecord = {
      id: `DLV-${String(seq).padStart(5, '0')}`,
      orderNumber: `ORD-2026-${String(seq).padStart(6, '0')}`,
      customerName,
      restaurantName,
      courierName,
      city,
      cuisine,
      status: 'PLACED',
      totalAmount: Math.round(amount * 100) / 100,
      etaMinutes: eta,
      distanceKm: Math.round(dist * 10) / 10,
      createdAt: now,
      updatedAt: now,
    };
    allRecords.push(created);
    indexRecord(created);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/deliveries/:id/status
app.patch('/api/v1/deliveries/:id/status', (req, res, next) => {
  try {
    const id = validateId(req.params.id);
    const existing = byId.get(id);
    if (!existing) {
      throw new TrackerHttpError('DELIVERY_NOT_FOUND', `No delivery record found for id '${id}'.`);
    }
    const rawStatus = (req.body as { status?: unknown })?.status;
    if (typeof rawStatus !== 'string' || !ALL_STATUSES.includes(rawStatus as DeliveryStatus)) {
      throw new TrackerHttpError('MALFORMED_REQUEST_BODY', `Invalid status value. Allowed: ${ALL_STATUSES.join(', ')}.`);
    }
    const nextStatus = rawStatus as DeliveryStatus;
    if (!ALLOWED_TRANSITIONS[existing.status].includes(nextStatus)) {
      throw new TrackerHttpError(
        'INVALID_STATUS_TRANSITION',
        `Delivery '${id}' cannot transition from ${existing.status} to ${nextStatus}.`,
      );
    }
    removeFromSecondary(existing);
    const updated: DeliveryRecord = {
      ...existing,
      status: nextStatus,
      etaMinutes: nextStatus === 'DELIVERED' ? 0 : existing.etaMinutes,
      updatedAt: new Date().toISOString(),
    };
    const idx = allRecords.indexOf(existing);
    if (idx >= 0) allRecords[idx] = updated;
    indexRecord(updated);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/deliveries/:id
app.delete('/api/v1/deliveries/:id', (req, res, next) => {
  try {
    const id = validateId(req.params.id);
    const existing = byId.get(id);
    if (!existing) {
      throw new TrackerHttpError('DELIVERY_NOT_FOUND', `No delivery record found for id '${id}'.`);
    }
    byId.delete(id);
    removeFromSecondary(existing);
    const idx = allRecords.indexOf(existing);
    if (idx >= 0) allRecords.splice(idx, 1);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// Diagnostics routes
app.get('/api/v1/diagnostics/config', (_req, res) => {
  res.json({
    datasetSize: CONFIG.datasetSize,
    currentRecordCount: allRecords.length,
    maxDatasetCapacity: CONFIG.maxDatasetCapacity,
    defaultPageSize: CONFIG.defaultPageSize,
    maxPageSize: CONFIG.maxPageSize,
    maxPageNumber: CONFIG.maxPageNumber,
    maxQueryLength: CONFIG.maxQueryLength,
    maxIdLength: CONFIG.maxIdLength,
    correlationHeader: CONFIG.correlationHeader,
    budgetsMs: CONFIG.budgetsMs,
    lastSeedTiming,
  });
});

app.get('/api/v1/diagnostics/logs', (_req, res) => {
  res.json({ logs: logBuffer });
});

app.get('/api/v1/diagnostics/simulate-sql-error', (req, res) => {
  // Never leak the internal SQL text to the HTTP response; log it server-side only.
  emitLog({
    level: 'ERROR',
    logger: 'GlobalExceptionHandler',
    correlationId: res.locals.correlationId,
    method: req.method,
    path: req.path,
    errorCode: 'DATA_STORE_ERROR',
    durationMs: '0.412',
    message: 'Internal storage fault captured server-side (redacted from client payload)',
  });
  sendErrorEnvelope(
    res,
    req,
    'DATA_STORE_ERROR',
    'A storage error occurred while processing the request. Quote correlationId to support.',
    res.locals.correlationId,
    [],
    res.locals.startNs,
  );
});

app.get('/api/v1/diagnostics/simulate-budget-exceeded', (req, res) => {
  sendErrorEnvelope(
    res,
    req,
    'PERFORMANCE_BUDGET_EXCEEDED',
    `Operation 'query' exceeded its latency budget (${CONFIG.budgetsMs.query + 42.5}ms > ${CONFIG.budgetsMs.query}ms).`,
    res.locals.correlationId,
    [],
    res.locals.startNs,
  );
});

app.get('/api/v1/diagnostics/simulate-unexpected-error', (req, res) => {
  sendErrorEnvelope(
    res,
    req,
    'INTERNAL_ERROR',
    'An unexpected internal error occurred. Quote correlationId to support.',
    res.locals.correlationId,
    [],
    res.locals.startNs,
  );
});

app.post('/api/v1/diagnostics/empty', (_req, res) => {
  allRecords = [];
  resetIndexes();
  emitLog({
    level: 'INFO',
    logger: 'DiagnosticsController',
    correlationId: res.locals.correlationId,
    method: 'POST',
    path: '/v1/diagnostics/empty',
    errorCode: '',
    durationMs: '0.100',
    message: 'Dataset cleared to 0 records for empty-dataset testing',
  });
  res.json({ recordCount: 0 });
});

app.post('/api/v1/diagnostics/reset', (_req, res) => {
  const timing = seedDataset(CONFIG.datasetSize, CONFIG.randomSeed);
  res.json({ recordCount: allRecords.length, timing });
});

app.post('/api/v1/diagnostics/run-benchmarks', (_req, res) => {
  const results = [];

  // 1. Seed measurement (re-runs deterministically only if empty; otherwise measures a fresh 35k build)
  const seedBench = seedDataset(CONFIG.datasetSize, CONFIG.randomSeed);
  results.push({
    name: 'Seed & index 35,000 records',
    complexity: 'O(n)',
    durationMs: seedBench.durationMs,
    durationNanos: seedBench.durationNanos,
    budgetMs: CONFIG.budgetsMs.seed,
    withinBudget: seedBench.withinBudget,
    detail: 'Builds primary ID map + status & city secondary buckets',
  });

  // 2. O(1) lookup (average over 200 lookups across tail IDs)
  const lookupStart = process.hrtime.bigint();
  for (let i = 0; i < 200; i++) {
    byId.get(`DLV-${String(34_800 + i).padStart(5, '0')}`);
  }
  const lookupNs = Number(process.hrtime.bigint() - lookupStart) / 200;
  const lookupMs = Math.round((lookupNs / 1_000_000) * 1000) / 1000;
  results.push({
    name: 'Primary key lookup (avg of 200)',
    complexity: 'O(1)',
    durationMs: lookupMs,
    durationNanos: Math.round(lookupNs),
    budgetMs: CONFIG.budgetsMs.lookup,
    withinBudget: lookupMs <= CONFIG.budgetsMs.lookup,
    detail: 'Direct HashMap lookup by delivery ID (DLV-34800..34999)',
  });

  // 3. Indexed filter + sort + paginate
  const queryStart = process.hrtime.bigint();
  const qRes = executeSearch({
    q: 'ramen',
    status: 'IN_TRANSIT',
    city: 'Seattle',
    minAmount: 10,
    maxAmount: 120,
    minEtaMinutes: 5,
    maxEtaMinutes: 90,
    page: 0,
    size: 25,
    sortBy: 'totalAmount',
    sortDir: 'desc',
    strictBounds: false,
  });
  const qTiming = timingFrom(queryStart, CONFIG.budgetsMs.query, 'query-indexed');
  results.push({
    name: 'Indexed filter + sort + page (25)',
    complexity: 'O(k log k)',
    durationMs: qTiming.durationMs,
    durationNanos: qTiming.durationNanos,
    budgetMs: CONFIG.budgetsMs.query,
    withinBudget: qTiming.withinBudget,
    detail: `Smallest bucket scan (IN_TRANSIT + Seattle + "ramen"), matched ${qRes.total}`,
  });

  // 4. Broad full-dataset sort + paginate (worst case, no status/city filter)
  const broadStart = process.hrtime.bigint();
  const bRes = executeSearch({
    q: null,
    status: null,
    city: null,
    minAmount: null,
    maxAmount: null,
    minEtaMinutes: null,
    maxEtaMinutes: null,
    page: 400,
    size: 25,
    sortBy: 'totalAmount',
    sortDir: 'desc',
    strictBounds: false,
  });
  const bTiming = timingFrom(broadStart, CONFIG.budgetsMs.query, 'query-broad');
  results.push({
    name: 'Full 35k sort + deep page (p.400)',
    complexity: 'O(n log n)',
    durationMs: bTiming.durationMs,
    durationNanos: bTiming.durationNanos,
    budgetMs: CONFIG.budgetsMs.query,
    withinBudget: bTiming.withinBudget,
    detail: `Sorted all ${bRes.total.toLocaleString()} records, sliced rows 10,000–10,024`,
  });

  // 5. Full summary aggregation
  const sumStart = process.hrtime.bigint();
  let sumAmt = 0;
  for (let i = 0; i < allRecords.length; i++) sumAmt += allRecords[i].totalAmount;
  const sumTiming = timingFrom(sumStart, CONFIG.budgetsMs.summary, 'summary');
  results.push({
    name: 'Full dataset aggregation pass',
    complexity: 'O(n)',
    durationMs: sumTiming.durationMs,
    durationNanos: sumTiming.durationNanos,
    budgetMs: CONFIG.budgetsMs.summary,
    withinBudget: sumTiming.withinBudget,
    detail: `Avg order amount $${(sumAmt / Math.max(1, allRecords.length)).toFixed(2)} across ${allRecords.length.toLocaleString()} rows`,
  });

  res.json({
    recordCount: allRecords.length,
    correlationId: res.locals.correlationId,
    measuredAt: new Date().toISOString(),
    results,
  });
});

// Read-only allowlisted Java / Maven source browser
app.get('/api/v1/project/files', (_req, res) => {
  const files = collectProjectFiles().map((f) => ({
    path: f.relPath,
    category: f.category,
    sizeBytes: f.sizeBytes,
  }));
  res.json({ files });
});

app.get('/api/v1/project/file', (req, res, next) => {
  try {
    const requested = typeof req.query.path === 'string' ? req.query.path : '';
    const files = collectProjectFiles();
    const match = files.find((f) => f.relPath === requested);
    if (!match) {
      throw new TrackerHttpError('RESOURCE_NOT_FOUND', 'Requested project file is not in the readable archive.');
    }
    const absPath = path.resolve(ROOT_DIR, match.relPath);
    if (!absPath.startsWith(ROOT_DIR + path.sep)) {
      throw new TrackerHttpError('RESOURCE_NOT_FOUND', 'Invalid file path.');
    }
    const content = fs.readFileSync(absPath, 'utf8');
    res.json({ path: match.relPath, category: match.category, sizeBytes: match.sizeBytes, content });
  } catch (err) {
    next(err);
  }
});

// One-click ZIP download of the complete Java 21 / Maven / Spring Boot 3.4+ project
app.get('/api/v1/project/download', async (_req, res, next) => {
  try {
    const zip = new JSZip();
    const files = collectProjectFiles();
    for (const f of files) {
      const absPath = path.resolve(ROOT_DIR, f.relPath);
      if (!absPath.startsWith(ROOT_DIR + path.sep)) continue;
      zip.file(f.relPath, fs.readFileSync(absPath));
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="food-delivery-tracker-spring-boot.zip"');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// 404 handler for unknown /api routes
app.all('/api/*', (req, res) => {
  sendErrorEnvelope(
    res,
    req,
    'RESOURCE_NOT_FOUND',
    'The requested resource path does not exist.',
    res.locals.correlationId || resolveCorrelationId(req.header(CONFIG.correlationHeader)),
    [],
    res.locals.startNs,
  );
});

// Centralized error middleware mirroring GlobalExceptionHandler.java
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const correlationId = res.locals.correlationId || resolveCorrelationId(req.header(CONFIG.correlationHeader));
  if (err instanceof TrackerHttpError) {
    sendErrorEnvelope(res, req, err.errorCode, err.message, correlationId, err.fieldErrors, res.locals.startNs);
    return;
  }
  sendErrorEnvelope(
    res,
    req,
    'INTERNAL_ERROR',
    'An unexpected internal error occurred. Quote correlationId to support.',
    correlationId,
    [],
    res.locals.startNs,
  );
});

async function start(): Promise<void> {
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Food Delivery Tracker Workbench listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
