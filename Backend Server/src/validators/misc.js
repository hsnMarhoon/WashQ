import { z } from 'zod'
import { paginationQuery } from './common.js'

export const notificationListQuery = paginationQuery.extend({
  unread: z.enum(['true', 'false']).optional(),
  kind: z.string().trim().min(1).max(40).optional(),
}).strict()
