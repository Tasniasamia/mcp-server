import { google } from 'googleapis';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
process.chdir(__dirname);

const TOKEN_PATH = path.join(__dirname, 'token.json');
const CREDENTIALS_PATH = path.join(__dirname, 'credentials.json');
const SOURCE_NAME = 'Golang Journey';
const NEW_TITLE = 'Golang Journey - Summary (MCP)';

function getOAuth2Client() {
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH));
  const { client_secret, client_id, redirect_uris } = credentials.installed;
  return new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
}

function buildSummary(sourceName, rawContent) {
  const date = new Date().toISOString().slice(0, 10);
  const lines = [
    `Based on: ${sourceName} (Google Drive)`,
    `Generated: ${date}`,
    'Account: sharintasnia1@gmail.com',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
    'SUMMARY',
    'This document organizes notes from your Golang Journey doc.',
    'Tabs in original: own, linkedin',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
    'FULL SOURCE (exported text)',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    rawContent.trim() || '(source doc was empty or could not be exported)',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
    'QUICK REFERENCE',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
    '1) Unused variables',
    '• Go rejects unused locals at compile time.',
    '• Fix: use the variable, or assign to _.',
    '',
    '2) Array vs Slice',
    '• Array: fixed length, value type — var a [3]int',
    '• Slice: dynamic, reference type — s := []int{1,2,3}; append(s, 4)',
    '• len = elements; cap = capacity before reallocation',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    'Created via MCP server (createGoogleDoc / create-golang-summary.js)',
  ];
  return lines.join('\n');
}

async function main() {
  if (!fs.existsSync(TOKEN_PATH)) {
    console.error(JSON.stringify({ error: 'NO_TOKEN', hint: 'Run: node get-token.js' }));
    process.exit(1);
  }

  const auth = getOAuth2Client();
  auth.setCredentials(JSON.parse(fs.readFileSync(TOKEN_PATH)));
  const drive = google.drive({ version: 'v3', auth });
  const docs = google.docs({ version: 'v1', auth });

  const searchRes = await drive.files.list({
    q: `name contains '${SOURCE_NAME}' and mimeType='application/vnd.google-apps.document' and trashed=false`,
    pageSize: 1,
    fields: 'files(id, name)',
    orderBy: 'modifiedTime desc',
  });

  const source = searchRes.data.files?.[0];
  if (!source) {
    console.error(JSON.stringify({ error: `Doc not found: ${SOURCE_NAME}` }));
    process.exit(1);
  }

  const exportRes = await drive.files.export(
    { fileId: source.id, mimeType: 'text/plain' },
    { responseType: 'text' },
  );
  const rawContent = exportRes.data?.toString() || '';

  const content = buildSummary(source.name, rawContent);

  const doc = await docs.documents.create({ requestBody: { title: NEW_TITLE } });
  const docId = doc.data.documentId;

  await docs.documents.batchUpdate({
    documentId: docId,
    requestBody: {
      requests: [{ insertText: { location: { index: 1 }, text: content } }],
    },
  });

  console.log(
    JSON.stringify({
      success: true,
      docId,
      title: NEW_TITLE,
      link: `https://docs.google.com/document/d/${docId}`,
      sourceDocName: source.name,
      sourceDocId: source.id,
    }),
  );
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err.message }));
  process.exit(1);
});
