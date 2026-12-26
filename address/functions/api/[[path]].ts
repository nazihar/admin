/** The Worker checks who is asking. This only passes the request on. */
export const onRequest = ({
  request,
  env,
}: {
  request: Request
  env: { APP: Fetcher }
}) => env.APP.fetch(request)
