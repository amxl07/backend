import { Router } from 'express'
import { productRoutes } from './productRoutes'
import { pageRoutes } from './pageRoutes'
import { pipelineRoutes } from './pipelineRoutes'

export const routes = Router()

routes.use('/products', productRoutes)
routes.use('/pages', pageRoutes)
routes.use('/pipeline', pipelineRoutes)
