export default () => ({
  port: parseInt(process.env.PORT, 10) || 3000,
  database: {
    url: process.env.DATABASE_URL,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiration: process.env.JWT_EXPIRATION,
    refreshSecret: process.env.REFRESH_TOKEN_SECRET,
    refreshExpiration: process.env.REFRESH_TOKEN_EXPIRATION,
  },
  cors: {
    origin: process.env.FRONTEND_URL,
  },
  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL) || 60000,
    limit: parseInt(process.env.THROTTLE_LIMIT) || 100,
  },
});