/** @type {import('jest').Config} */
const config = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/__tests__/**/*.test.ts"],
  moduleNameMapper: {
    "^@entropi/shared$": "<rootDir>/../../packages/shared/src/index.ts",
  },
  collectCoverageFrom: [
    "src/domain/**/*.ts",
    "src/infrastructure/**/*.ts",
    "!src/**/*.d.ts",
    "!src/server.ts",
    "!src/app.ts",
  ],
  coverageThreshold: {
    global: {
      branches: 50,
      functions: 60,
      lines: 60,
      statements: 60,
    },
  },
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        tsconfig: {
          strict: true,
          esModuleInterop: true,
          paths: {
            "@entropi/shared": ["../../packages/shared/src/index.ts"],
          },
        },
      },
    ],
  },
  testTimeout: 30000,
  // maxWorkers: 1 ensures test files run sequentially so they don't
  // race each other on the shared test database (TRUNCATE safety)
  maxWorkers: 1,
};

module.exports = config;
