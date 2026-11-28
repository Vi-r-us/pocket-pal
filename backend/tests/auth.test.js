import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import jwt from "jsonwebtoken";
import { verifyJWT } from "../src/middlewares/auth.middleware.js";
import { Log, User } from "../src/models/index.js";
import { loginUser } from "../src/services/user.service.js";
import {
  validateLogin,
  validateRegister,
  validateUpdatePassword,
  validateUserIdParam,
} from "../src/validators/user.validation.js";

const runMiddleware = (middleware, req) =>
  new Promise((resolve, reject) => {
    middleware(req, {}, (err) => {
      if (err) reject(err);
      else resolve(req);
    });
  });

describe("authentication validators, verifyJWT middleware, and loginUser", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("validates registration, login, password update, and :id=me rules", () => {
    const reg = validateRegister({
      email: "  USER@Example.com ",
      fullname: "Test User",
      password: "password123",
    });
    assert.equal(reg.error, undefined);
    assert.equal(reg.value.email, "user@example.com");

    assert.ok(validateLogin({ password: "password123" }).error);
    assert.equal(validateLogin({ username: "test_user", password: "password123" }).error, undefined);

    assert.ok(validateUpdatePassword({ currentPassword: "old", newPassword: "short" }).error);
    assert.equal(validateUserIdParam({ id: "me" }).error, undefined);
    assert.ok(validateUserIdParam({ id: "123" }).error);
  });

  it("rejects missing, invalid, and orphaned JWT tokens in verifyJWT", async () => {
    await assert.rejects(() => runMiddleware(verifyJWT, { cookies: {}, header: () => undefined }), {
      statusCode: 401,
      message: "Unauthorized request",
    });

    await assert.rejects(
      () => runMiddleware(verifyJWT, { cookies: { accessToken: "not-a-jwt" }, header: () => undefined }),
      { statusCode: 401, message: "Invalid access token" }
    );

    const validToken = jwt.sign({ id: 42 }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: "5m" });
    mock.method(User, "findByPk", async () => null);
    await assert.rejects(
      () => runMiddleware(verifyJWT, { cookies: {}, header: () => `Bearer ${validToken}` }),
      { statusCode: 401, message: "Invalid access token" }
    );
  });

  it("attaches sanitized user object on valid JWT without password or refreshToken", async () => {
    const validToken = jwt.sign({ id: 42 }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: "5m" });
    mock.method(User, "findByPk", async () => ({
      get: () => ({
        user_id: 42,
        public_id: "pub-42",
        email: "user@example.com",
        password: "hashed-secret",
        refreshToken: "refresh-secret",
      }),
    }));

    const req = await runMiddleware(verifyJWT, { cookies: { accessToken: validToken }, header: () => undefined });
    assert.equal(req.user.user_id, 42);
    assert.equal(req.user.public_id, "pub-42");
    assert.equal("password" in req.user, false);
    assert.equal("refreshToken" in req.user, false);
  });

  it("rejects unknown user or wrong password and strips secrets on login", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(User, "scope", () => ({
      findOne: async () => null,
    }));

    await assert.rejects(() => loginUser({ email: "nobody@example.com", password: "password123" }), {
      statusCode: 401,
      message: "Invalid credentials",
    });

    mock.restoreAll();
    mock.method(Log, "create", async () => ({}));
    const userRecord = {
      user_id: 7,
      public_id: "pub-7",
      email: "user@example.com",
      refreshToken: null,
      async isPasswordCorrect(pw) {
        return pw === "correct-password";
      },
      generateAccessToken: () => "access-jwt",
      generateRefreshToken: () => "refresh-jwt",
      async save() {},
      get: () => ({
        user_id: 7,
        public_id: "pub-7",
        email: "user@example.com",
        password: "hashed-password",
        refreshToken: "refresh-jwt",
      }),
    };
    mock.method(User, "scope", () => ({
      findOne: async () => userRecord,
    }));
    mock.method(User, "findByPk", async () => userRecord);

    await assert.rejects(() => loginUser({ email: "user@example.com", password: "wrong" }), {
      statusCode: 401,
      message: "Invalid credentials",
    });

    const result = await loginUser({ email: "user@example.com", password: "correct-password" });
    assert.equal(result.accessToken, "access-jwt");
    assert.equal(result.refreshToken, "refresh-jwt");
    assert.equal(result.user.public_id, "pub-7");
    assert.equal("user_id" in result.user, false);
    assert.equal("password" in result.user, false);
    assert.equal("refreshToken" in result.user, false);
  });
});
