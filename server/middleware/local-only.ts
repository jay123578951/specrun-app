import { isAllowedRequest } from '../utils/local-request'

export default defineEventHandler((event) => {
  if (!isAllowedRequest(getHeader(event, 'host'), getHeader(event, 'origin')))
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
})
