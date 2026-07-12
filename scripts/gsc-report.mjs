#!/usr/bin/env node
// Fetches Google Search Console data for virtualstarparty.org using a service
// account (free, official Search Console API — no third-party dependency).
//
// Auth: reads a service account key from GSC_SERVICE_ACCOUNT_JSON (the raw
// JSON key contents) or GSC_SERVICE_ACCOUNT_KEY_PATH (a path to the key file).
// The service account must be added as a user under Search Console ->
// Settings -> Users and permissions for sc-domain:virtualstarparty.org.
//
// Usage:
//   node scripts/gsc-report.mjs [--days 28] [--out out.json]
//
// Prints a JSON report to stdout (or writes it to --out) containing:
//   - query+page level rows for the requested window
//   - page-level rows for the requested window and the prior window (for
//     trend comparison)
//   - query-level rows for the requested window

import fs from "node:fs";
import crypto from "node:crypto";

const SITE_URL = "sc-domain:virtualstarparty.org";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const API_BASE = "https://www.googleapis.com/webmasters/v3/sites";

function parseArgs(argv) {
  const args = { days: 28, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--days") args.days = Number(argv[++i]);
    else if (argv[i] === "--out") args.out = argv[++i];
  }
  return args;
}

function loadServiceAccount() {
  if (process.env.GSC_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.GSC_SERVICE_ACCOUNT_JSON);
  }
  if (process.env.GSC_SERVICE_ACCOUNT_KEY_PATH) {
    return JSON.parse(fs.readFileSync(process.env.GSC_SERVICE_ACCOUNT_KEY_PATH, "utf8"));
  }
  throw new Error(
    "Set GSC_SERVICE_ACCOUNT_JSON (key contents) or GSC_SERVICE_ACCOUNT_KEY_PATH (path to key file)."
  );
}

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: sa.client_email,
    scope: SCOPE,
    aud: TOKEN_ENDPOINT,
    exp: now + 3600,
    iat: now,
  };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claim))}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), sa.private_key);
  const jwt = `${unsigned}.${base64url(signature)}`;

  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error(`Token request failed: ${res.status} ${await res.text()}`);
  }
  const json = await res.json();
  return json.access_token;
}

async function queryGSC(accessToken, body) {
  const url = `${API_BASE}/${encodeURIComponent(SITE_URL)}/searchAnalytics/query`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`GSC query failed: ${res.status} ${await res.text()}`);
  }
  const json = await res.json();
  return json.rows ?? [];
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

// GSC data typically lags ~2-3 days behind real time.
function dateWindow(daysAgo, length) {
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - daysAgo);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (length - 1));
  return { startDate: isoDate(start), endDate: isoDate(end) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sa = loadServiceAccount();
  const accessToken = await getAccessToken(sa);

  const current = dateWindow(3, args.days);
  const previous = dateWindow(3 + args.days, args.days);

  const [queryPageRows, pageRowsCurrent, pageRowsPrevious, queryRows] = await Promise.all([
    queryGSC(accessToken, { ...current, dimensions: ["query", "page"], rowLimit: 1000 }),
    queryGSC(accessToken, { ...current, dimensions: ["page"], rowLimit: 1000 }),
    queryGSC(accessToken, { ...previous, dimensions: ["page"], rowLimit: 1000 }),
    queryGSC(accessToken, { ...current, dimensions: ["query"], rowLimit: 1000 }),
  ]);

  const report = {
    site: SITE_URL,
    generatedAt: new Date().toISOString(),
    currentWindow: current,
    previousWindow: previous,
    queryPageRows,
    pageRowsCurrent,
    pageRowsPrevious,
    queryRows,
  };

  const text = JSON.stringify(report, null, 2);
  if (args.out) {
    fs.writeFileSync(args.out, text);
    console.error(`Wrote report to ${args.out}`);
  } else {
    console.log(text);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
