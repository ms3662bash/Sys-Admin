// Address of the Express backend VM (Tailscale). Change it only here.
const API_BASE = "http://100.121.74.104:3000";

const DEFAULT_TOKEN_KEY = "token";

if (typeof window !== "undefined") {
  const existingConfig =
    typeof APP_CONFIG !== "undefined" && APP_CONFIG && typeof APP_CONFIG === "object"
      ? APP_CONFIG
      : window.APP_CONFIG && typeof window.APP_CONFIG === "object"
        ? window.APP_CONFIG
        : {};

  const resolvedBaseUrl =
    existingConfig.API_BASE_URL || existingConfig.apiBaseUrl || API_BASE;

  existingConfig.API_BASE_URL = resolvedBaseUrl;
  existingConfig.apiBaseUrl = resolvedBaseUrl;
  existingConfig.TOKEN_KEY =
    existingConfig.TOKEN_KEY || existingConfig.tokenKey || DEFAULT_TOKEN_KEY;
  existingConfig.tokenKey = existingConfig.tokenKey || existingConfig.TOKEN_KEY;

  window.APP_CONFIG = existingConfig;
}
