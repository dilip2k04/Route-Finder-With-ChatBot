// src/config/env.js
const required = (key) => {
  const value = process.env[key];

  if (!value) {
    throw new Error(`❌ Missing required environment variable: ${key}`);
  }

  return value;
};

const env = {
  PORT: process.env.PORT || 5000,
  MONGO_URI: required("MONGO_URI"),
  JWT_SECRET: required("JWT_SECRET"),
  NODE_ENV: process.env.NODE_ENV || "development",
};

export default env;
