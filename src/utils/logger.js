import path from "node:path";
import winston from "winston";
import DailyRotateFile from "winston-daily-rotate-file";
import env from "../config/env.config.js";

const levels = {
  fatal: 0,
  error: 1,
  warning: 2,
  info: 3,
  http: 4,
  debug: 5
};

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
    const details = Object.keys(meta).length
      ? ` ${JSON.stringify(meta)}`
      : "";

    const safeMessage = String(message)
      .replace(/[\r\n\u001b]/g, " ");

    return `${timestamp} [${level}] ${safeMessage}${details}`;
  })
);

const logsDirectory = path.resolve(process.cwd(), env.LOGS_DIR);
const logLevel = env.LOG_LEVEL;

const logger = winston.createLogger({
  levels,
  level: logLevel,
  format: logFormat,
  transports: [
    ...(env.NODE_ENV === "development"
      ? [new winston.transports.Console({
          level: logLevel,
          format: logFormat
        })]
      : []),
    new DailyRotateFile({
      dirname: logsDirectory,
      filename: "combined-%DATE%.log",
      createSymlink: true,
      symlinkName: "combined.log",
      datePattern: "YYYY-MM-DD",
      maxSize: "20m",
      maxFiles: "14d",
      level: logLevel
    }),
    new DailyRotateFile({
      dirname: logsDirectory,
      filename: "error-%DATE%.log",
      createSymlink: true,
      symlinkName: "error.log",
      datePattern: "YYYY-MM-DD",
      maxSize: "20m",
      maxFiles: "14d",
      level: "error"
    })
  ],
  exitOnError: false
});

export default logger;
