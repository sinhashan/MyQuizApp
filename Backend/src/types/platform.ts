export interface SqlResult<T = Record<string, unknown>> {
  success: boolean;
  results: T[];
  meta: { changes: number };
}
export interface PreparedStatement {
  bind(...values: (string | number | null)[]): PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<SqlResult<T>>;
  run(): Promise<SqlResult>;
}
export interface D1Database {
  prepare(sql: string): PreparedStatement;
  batch<T = Record<string, unknown>>(statements: PreparedStatement[]): Promise<SqlResult<T>[]>;
}
export interface BucketMetadata {
  key: string;
  etag: string;
  version: string;
  size: number;
  httpMetadata?: { contentType?: string; contentEncoding?: string };
}
export interface BucketObject extends BucketMetadata {
  body: ReadableStream<Uint8Array>;
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface PrivateBucket {
  get(key: string): Promise<BucketObject | null>;
  get(key: string, options: { range: { offset: number; length: number } }): Promise<BucketObject | null>;
  head(key: string): Promise<BucketMetadata | null>;
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | Blob | ReadableStream<Uint8Array> | string,
    options?: { httpMetadata?: { contentType?: string; contentEncoding?: string } },
  ): Promise<BucketMetadata>;
  delete(key: string): Promise<void>;
  list(options: {
    prefix: string;
    limit: number;
    cursor?: string;
  }): Promise<{
    objects: BucketMetadata[];
    truncated: boolean;
    cursor?: string;
  }>;
}
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
