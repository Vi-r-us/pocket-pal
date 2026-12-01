// Isolate unit tests from local .env and any production credentials before Sequelize loads dotenv.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "postgres://test:test@127.0.0.1:5432/pocketpal_unit_test?sslmode=disable";
process.env.ACCESS_TOKEN_SECRET = "isolated_unit_test_access_secret";
process.env.REFRESH_TOKEN_SECRET = "isolated_unit_test_refresh_secret";
process.env.LOG_LEVEL = "silent";
