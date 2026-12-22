import { describe, expect, it } from 'vitest'
import request from 'supertest'
import pino from 'pino'
import { apiErrorSchema, healthResponseSchema } from '@collabdraw/shared'
import { createApp } from './app.js'
import { loadEnv } from './env.js'

const allowedOrigin = 'http://localhost:5173'
const logger = pino({ level: 'silent' })

function app(isReady = () => true) {
  return createApp({ allowedOrigins: [allowedOrigin], isReady, logger })
}

describe('server health', () => {
  it('returns a shared liveness response and correlates requests', async () => {
    const res = await request(app()).get('/api/health').expect(200)
    const body = healthResponseSchema.parse(res.body)
    expect(res.headers['x-request-id']).toBe(body.requestId)
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['cache-control']).toBe('no-store')
  })

  it('returns 503 while draining and keeps liveness distinct', async () => {
    let ready = true
    const server = request(app(() => ready))
    await server.get('/api/ready').expect(200)
    ready = false
    const res = await server.get('/api/ready').expect(503)
    expect(apiErrorSchema.parse(res.body).error.code).toBe(
      'SERVICE_UNAVAILABLE',
    )
    await server.get('/api/health').expect(200)
  })

  it('only authorizes configured browser origins', async () => {
    const server = request(app())
    await server
      .get('/api/health')
      .set('Origin', allowedOrigin)
      .expect('Access-Control-Allow-Origin', allowedOrigin)
    const denied = await server
      .get('/api/health')
      .set('Origin', 'https://example.test')
    expect(denied.headers).not.toHaveProperty('access-control-allow-origin')
  })

  it('uses the error contract for unknown routes and unexpected errors', async () => {
    const unhandled = await request(app()).get('/missing').expect(404)
    expect(apiErrorSchema.parse(unhandled.body).error.code).toBe('NOT_FOUND')
    const broken = await request(
      app(() => {
        throw new Error('internal details')
      }),
    )
      .get('/api/ready')
      .expect(500)
    expect(apiErrorSchema.parse(broken.body).error.code).toBe('INTERNAL_ERROR')
    expect(broken.text).not.toContain('internal details')
  })
})

describe('server environment', () => {
  it('normalizes the origin list', () => {
    expect(
      loadEnv({ CORS_ORIGINS: ' ' + allowedOrigin + ', ' }).CORS_ORIGINS,
    ).toEqual([allowedOrigin])
  })

  it('rejects invalid ports and origins', () => {
    expect(() =>
      loadEnv({ PORT: '70000', CORS_ORIGINS: 'https://example.test/path' }),
    ).toThrow(/PORT.*CORS_ORIGINS/)
  })
})
describe('authentication configuration', () => {
  it('rejects missing credentials and reports an unconfigured identity service', async () => {
    const server = request(app())
    await server
      .get('/api/v1/users/me')
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer')
    const response = await server
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer x')
      .expect(503)
    expect(apiErrorSchema.parse(response.body).error.code).toBe(
      'AUTH_UNCONFIGURED',
    )
  })

  it('rejects emulator configuration for deployed or non-demo projects', () => {
    const config = {
      DATABASE_URL: 'postgresql://localhost/collabdraw',
      FIREBASE_PROJECT_ID: 'demo-collabdraw',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    }
    expect(() => loadEnv({ ...config, NODE_ENV: 'production' })).toThrow(
      /FIREBASE_AUTH_EMULATOR_HOST/,
    )
    expect(() =>
      loadEnv({ ...config, FIREBASE_PROJECT_ID: 'hosted-collabdraw' }),
    ).toThrow(/FIREBASE_AUTH_EMULATOR_HOST/)
    expect(loadEnv(config).FIREBASE_PROJECT_ID).toBe('demo-collabdraw')
  })
})
