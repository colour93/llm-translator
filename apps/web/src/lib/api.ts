export const apiFetcher = async <T>(path: string): Promise<T> => {
  const response = await fetch(path);
  if (!response.ok) throw await apiError(response);
  return (await response.json()) as T;
};

export async function apiMutation<T>(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw await apiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function apiError(response: Response): Promise<Error> {
  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return new Error(payload?.error?.message ?? `Request failed with HTTP ${response.status}`);
}
