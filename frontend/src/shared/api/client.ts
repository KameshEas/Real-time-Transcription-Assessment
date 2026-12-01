import createClient from "openapi-fetch";

import { API_URL } from "@/shared/config/env";

import type { components, paths } from "./schema";

/** Typed REST client generated from the backend's OpenAPI 3.1 spec (`npm run gen:api`). */
export const api = createClient<paths>({ baseUrl: API_URL });

export type Schemas = components["schemas"];

/** RFC 9457 Problem Details, as returned by the backend for every error. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  code?: string;
  errors?: { field: string; message: string }[];
}

export class ApiError extends Error {
  constructor(public readonly problem: ProblemDetails) {
    super(problem.detail ?? problem.title);
  }

  get code(): string | undefined {
    return this.problem.code;
  }

  get status(): number {
    return this.problem.status;
  }

  /** The message for a specific field, if the server reported one. */
  fieldError(field: string): string | undefined {
    return this.problem.errors?.find((e) => e.field === field)?.message;
  }
}

function toProblem(error: unknown, response: Response): ProblemDetails {
  if (error && typeof error === "object" && "status" in error && "title" in error) {
    return error as ProblemDetails;
  }
  return { type: "about:blank", title: response.statusText || "Request failed", status: response.status };
}

/** Turns an openapi-fetch result into data, or throws `ApiError` with the server's Problem Details. */
export async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<{ data: T; response: Response }> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await request;
  } catch {
    throw new ApiError({
      type: "about:blank",
      title: "Network error",
      status: 0,
      detail: "Can't reach the server. Check your connection and try again.",
    });
  }
  const { data, error, response } = result;
  if (!response.ok || error !== undefined) throw new ApiError(toProblem(error, response));
  return { data: data as T, response };
}

/** Untyped GET for endpoints whose shape isn't in the OpenAPI schema (health). */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({
      type: "about:blank",
      title: res.statusText,
      status: res.status,
    }))) as ProblemDetails;
    throw new ApiError(problem);
  }
  return (await res.json()) as T;
}
