export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  csrfToken?: string;
}

async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { csrfToken, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);
  const hasBody = fetchOptions.body !== undefined;
  if (hasBody) headers.set("content-type", "application/json");
  if (options.csrfToken) headers.set("x-csrf-token", options.csrfToken);

  const response = await fetch(path, {
    credentials: "same-origin",
    ...fetchOptions,
    headers,
    body: hasBody ? JSON.stringify(fetchOptions.body) : undefined,
  });

  if (response.status === 204) return undefined as T;
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const error =
      payload && typeof payload === "object" ? (payload as { error?: unknown }).error : undefined;
    const record = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
    throw new ApiError(
      response.status,
      typeof record.code === "string" ? record.code : "REQUEST_FAILED",
      typeof record.message === "string" ? record.message : `Request failed (${response.status}).`,
      record.details,
    );
  }

  return payload as T;
}

export const api = {
  get<T>(path: string): Promise<T> {
    return request<T>(path);
  },
  post<T>(path: string, body?: unknown, csrfToken?: string): Promise<T> {
    return request<T>(path, { method: "POST", body, csrfToken });
  },
  put<T>(path: string, body?: unknown, csrfToken?: string): Promise<T> {
    return request<T>(path, { method: "PUT", body, csrfToken });
  },
  patch<T>(path: string, body?: unknown, csrfToken?: string): Promise<T> {
    return request<T>(path, { method: "PATCH", body, csrfToken });
  },
  delete<T>(path: string, csrfToken?: string): Promise<T> {
    return request<T>(path, { method: "DELETE", csrfToken });
  },
};
