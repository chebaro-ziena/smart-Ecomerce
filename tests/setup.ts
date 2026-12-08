// Deterministic test configuration. Never real credentials.
process.env.PAYMENT_WEBHOOK_SECRET = "test_webhook_secret_that_is_long_enough_000";
process.env.EMAIL_PROVIDER = "console";
process.env.LOG_LEVEL = "error";

// Integration tests run only against an explicit, disposable database.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
