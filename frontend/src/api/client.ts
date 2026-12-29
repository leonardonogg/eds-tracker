export interface ApiErrorOptions {
  status: number;
  title: string;
  detail: string;
  fieldErrors?: Record<string, string>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly detail: string;
  readonly fieldErrors?: Record<string, string>;

  constructor({ status, title, detail, fieldErrors }: ApiErrorOptions) {
    super(detail || title || `Request failed (${status})`);
    this.name = 'ApiError';
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.fieldErrors = fieldErrors;
  }
}

export type QueryParamValue =
  | string
  | number
  | boolean
  | readonly (string | number)[]
  | null
  | undefined;

export function buildQueryString(
  params?: Record<string, QueryParamValue>,
): string {
  if (!params) {
    return '';
  }

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== '') {
          searchParams.append(key, String(item));
        }
      }
      continue;
    }

    searchParams.append(key, String(value));
  }

  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractFieldErrors(
  rawErrors: unknown,
): Record<string, string> | undefined {
  if (!isPlainRecord(rawErrors)) {
    return undefined;
  }

  const fieldErrors: Record<string, string> = {};
  for (const [field, message] of Object.entries(rawErrors)) {
    if (typeof message === 'string') {
      fieldErrors[field] = message;
    }
  }

  return Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined;
}

async function parseApiError(response: Response): Promise<ApiError> {
  const contentType = response.headers.get('Content-Type') ?? '';
  const rawText = await response.text();
  const trimmedText = rawText.trim();

  let status = response.status;
  let title = response.statusText || 'Request Error';
  let detail = '';
  let fieldErrors: Record<string, string> | undefined;

  if (contentType.toLowerCase().includes('json') && trimmedText.length > 0) {
    try {
      const parsed: unknown = JSON.parse(trimmedText);
      if (isPlainRecord(parsed)) {
        if (typeof parsed.status === 'number') {
          status = parsed.status;
        }
        if (typeof parsed.title === 'string' && parsed.title.length > 0) {
          title = parsed.title;
        }
        if (typeof parsed.detail === 'string' && parsed.detail.length > 0) {
          detail = parsed.detail;
        }
        fieldErrors = extractFieldErrors(parsed.errors);
      }
    } catch {
      // Fall back to raw text or status metadata below.
    }
  }

  if (!detail) {
    if (!contentType.toLowerCase().includes('json') && trimmedText.length > 0) {
      detail = trimmedText;
    } else if (title) {
      detail = title;
    } else {
      detail = `Request failed with status ${response.status}`;
    }
  }

  return new ApiError({ status, title, detail, fieldErrors });
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const hasBody = init.body !== undefined && init.body !== null;
  if (
    hasBody &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, { ...init, headers });

  if (!response.ok) {
    throw await parseApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (text.length === 0) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}
