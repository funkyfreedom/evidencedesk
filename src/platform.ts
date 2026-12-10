// What Evidence Desk needs from whatever hosts it. Four things, and nothing else:
// a database, a place for files, a way to run jobs in the background, and a way to know who is signed in.
//
// The rest of the code is written against these contracts only. A host supplies them:
// src/cloudflare.ts does it with D1, R2, Queues and Access. A run-it-yourself edition would do it
// with a SQLite file, a folder, a worker loop and its own sign-in. See PORTING.md.

// --- Database: SQLite, spoken through prepared statements ---
export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = any>(column?: string): Promise<T | null>;
  all<T = any>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface Database {
  prepare(sql: string): Statement;
  // All statements succeed together or none of them does.
  batch(statements: Statement[]): Promise<unknown[]>;
}

// --- Files: the uploaded sources and the text read out of them, by key ---
export interface FileInfo { size: number; httpMetadata?: { contentType?: string } }
export interface StoredFile extends FileInfo {
  body: ReadableStream;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface FileStore {
  get(key: string): Promise<StoredFile | null>;
  head(key: string): Promise<FileInfo | null>;
  put(key: string, data: ArrayBuffer | ArrayBufferView | string | ReadableStream, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { cursor?: string; limit?: number }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
}

// --- Jobs: the host hands each job back to app.job(), and tries again up to 3 times when told 'retry' ---
export interface JobQueue { send(job: any): Promise<unknown> }

// --- Sign-in: the email of the person behind a request, or null to refuse it ---
export type SignIn = (req: Request, env: any) => Promise<string | null>;

// --- Pre-check (optional): how likely it is, from 0 to 1, that a text tries to give orders to an AI ---
// Null when the check could not run. The question it answers is PRECHECK_QUESTION in precheck.ts.
export type Scan = (text: string) => Promise<{ p: number; model: string } | null>;

export interface Host {
  DB: Database;
  FILES: FileStore;
  JOBS?: JobQueue;
  SIGN_IN?: SignIn;
  SCAN?: Scan;
}
