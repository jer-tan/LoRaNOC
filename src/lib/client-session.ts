export function isExpiredSessionResponse(response: Pick<Response, "status">) {
  return response.status === 401;
}
