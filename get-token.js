import { google } from 'googleapis';
import * as fs from 'fs';
import * as http from 'http';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
process.chdir(__dirname);

const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/calendar.readonly',
];

const credentials = JSON.parse(fs.readFileSync('credentials.json'));
const { client_secret, client_id } = credentials.installed;
const oauth2Client = new google.auth.OAuth2(
  client_id,
  client_secret,
  'http://localhost:3333/oauth2callback',
);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: SCOPES,
  prompt: 'consent',
});

const server = http.createServer(async (req, res) => {
  if (!req.url?.startsWith('/oauth2callback')) return;
  const code = new URL(req.url, 'http://localhost:3333').searchParams.get('code');
  if (!code) {
    res.end('No code. Close this tab.');
    return;
  }
  try {
    const { tokens } = await oauth2Client.getToken(code);
    fs.writeFileSync('token.json', JSON.stringify(tokens, null, 2));
    res.end('Success! token.json saved. Close this tab and restart Cursor MCP (my-server).');
    server.close();
    process.exit(0);
  } catch (e) {
    res.end(`Error: ${e.message}`);
    server.close();
    process.exit(1);
  }
});

server.listen(3333, () => {
  console.log('\nOpen this URL in your browser and sign in as sharintasnia1@gmail.com:\n');
  console.log(authUrl);
  console.log('\nWaiting for callback on http://localhost:3333 ...\n');
});
