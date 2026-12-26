/**
 * Gives a request to the Worker unchanged. It checks who is asking, and it is
 * the only one that may answer the attendance device: any other answer could
 * make the device forget punches that were never saved.
 */
export const onRequest = ({
  request,
  env,
}: {
  request: Request
  env: { APP: Fetcher }
}) => env.APP.fetch(request)
