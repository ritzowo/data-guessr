export const USER_ID_HEADER = "DG-User-Id";

type Forwardable = { fetch(request: Request): Promise<Response> };

export const forwardWithUser = (target: Forwardable, request: Request, userId: string) => {
  const headers = new Headers(request.headers);
  headers.delete("Cookie");
  headers.delete("Authorization");
  headers.set(USER_ID_HEADER, userId);
  return target.fetch(new Request(request, { headers }));
};
