export type DeliveryStatus =
  | 'PLACED'
  | 'PREPARING'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'CANCELLED';

export interface DeliveryRecord {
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

export interface TimingMetadata {
  durationNanos: number;
  durationMs: number;
  budgetMs: number;
  withinBudget: boolean;
  operation: string;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
  empty: boolean;
  sortBy: string;
  sortDir: string;
  correlationId: string;
  timing: TimingMetadata;
}

export interface DeliverySummaryResponse {
  totalRecords: number;
  byStatus: Record<string, number>;
  byCity: Record<string, number>;
  averageOrderAmount: number;
  averageEtaMinutes: number;
  correlationId: string;
  timing: TimingMetadata;
}

export interface FieldViolation {
  field: string;
  code: string;
  message: string;
}

export interface ErrorEnvelope {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  errorCode: string;
  correlationId: string;
  timestamp: string;
  fieldErrors?: FieldViolation[];
}

export interface StructuredLogEntry {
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

export interface TrackerConfigResponse {
  datasetSize: number;
  currentRecordCount: number;
  maxDatasetCapacity: number;
  defaultPageSize: number;
  maxPageSize: number;
  maxPageNumber: number;
  maxQueryLength: number;
  maxIdLength: number;
  correlationHeader: string;
  budgetsMs: {
    seed: number;
    lookup: number;
    query: number;
    summary: number;
    mutation: number;
  };
  lastSeedTiming: TimingMetadata | null;
}

export interface BenchmarkResultItem {
  name: string;
  complexity: string;
  durationMs: number;
  durationNanos: number;
  budgetMs: number;
  withinBudget: boolean;
  detail: string;
}

export interface BenchmarkSuiteResponse {
  recordCount: number;
  correlationId: string;
  measuredAt: string;
  results: BenchmarkResultItem[];
}

export interface ProjectFileEntry {
  path: string;
  category: 'Build & CI' | 'Config' | 'Main Source' | 'Test Suite' | 'Docs';
  sizeBytes: number;
}
