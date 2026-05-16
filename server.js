import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { google } from 'googleapis';
import * as z from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
process.chdir(__dirname);

// ─── OAuth2 Setup ────────────────────────────────────────────────────────────
// Google Cloud Console থেকে OAuth2 credentials নামাও (credentials.json)
// https://console.cloud.google.com → APIs & Services → Credentials → OAuth 2.0

const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/calendar.readonly',
];

const TOKEN_PATH = path.join(__dirname, 'token.json');
const CREDENTIALS_PATH = path.join(__dirname, 'credentials.json');
 
function getOAuth2Client() {
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH));
  const { client_secret, client_id, redirect_uris } = credentials.installed;
  return new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
}
 
const server = new McpServer({ name: 'custom mcp server', version: '1.0.0' });

server.registerTool(
  'greet',
  {
    description: 'Greet someone by name',
    inputSchema: z.object({ name: z.string() }),
  },
  async ({ name }) => ({
    content: [{ type: 'text', text: `Hello, ${name}!` }],
  }),
);

async function getMyCalendarDataByDate(date) {
  const auth = await getAuthenticatedClient();
  const calendar = google.calendar({ version: 'v3', auth });

  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);

  try {
    const res = await calendar.events.list({
      calendarId: process.env.CALENDAR_ID,
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      maxResults: 10,
      singleEvents: true,
      orderBy: 'startTime',
    });

    const events = res.data.items || [];
    const meetings = events.map((event) => {
      const start = event.start.dateTime || event.start.date;
      return `${event.summary} at ${start}`;
    });

    return { meetings };
  } catch (err) {
    return { error: err.message };
  }
}

server.registerTool(
  'getMyCalendarDataByDate',
  {
    description: 'Get calendar events for a specific date',
    inputSchema: z.object({
      date: z.string().refine((val) => !isNaN(Date.parse(val)), {
        message: 'Invalid date format. Please provide a valid date string.',
      }),
    }),
  },
  async ({ date }) => ({
    content: [
      {
        type: 'text',
        text: JSON.stringify(await getMyCalendarDataByDate(date)),
      },
    ],
  }),
);

async function getAuthenticatedClient() {
  const auth = getOAuth2Client();

  if (!fs.existsSync(TOKEN_PATH)) {
    throw new Error(
      'NO_TOKEN: Run "node get-token.js" in Desktop/mcp-server, sign in, then restart MCP (my-server).',
    );
  }

  const token = JSON.parse(fs.readFileSync(TOKEN_PATH));
  auth.setCredentials(token);
  return auth;
}

server.registerTool(
  'listGoogleDocs',
  {
    description: 'Google Drive-এর সব Google Docs list করো',
    inputSchema: z.object({
      maxResults: z.number().optional().default(20),
    }),
  },
  async ({ maxResults }) => {
    try {
      const auth = await getAuthenticatedClient();
      const drive = google.drive({ version: 'v3', auth });
 
      const res = await drive.files.list({
        q: "mimeType='application/vnd.google-apps.document' and trashed=false",
        pageSize: maxResults,
        fields: 'files(id, name, modifiedTime, webViewLink)',
        orderBy: 'modifiedTime desc',
      });
 
      const files = res.data.files || [];
      const result = files.map((f) => ({
        id: f.id,
        name: f.name,
        lastModified: f.modifiedTime,
        link: f.webViewLink,
      }));
 
      return {
        content: [{ type: 'text', text: JSON.stringify({ docs: result, total: result.length }) }],
      };
    } catch (err) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }] };
    }
  },
);
 
// Tool 4: নির্দিষ্ট Doc-এর content পড়ো
server.registerTool(
  'readGoogleDoc',
  {
    description: 'একটি নির্দিষ্ট Google Doc-এর content পড়ো (id অথবা name দিয়ে)',
    inputSchema: z.object({
      docId: z.string().optional().describe('Google Doc-এর ID'),
      docName: z.string().optional().describe('Google Doc-এর নাম দিয়ে খোঁজো'),
    }),
  },
  async ({ docId, docName }) => {
    try {
      const auth = await getAuthenticatedClient();
      const drive = google.drive({ version: 'v3', auth });
 
      // নাম দিয়ে খুঁজলে আগে ID বের করো
      if (!docId && docName) {
        const searchRes = await drive.files.list({
          q: `name contains '${docName}' and mimeType='application/vnd.google-apps.document' and trashed=false`,
          pageSize: 1,
          fields: 'files(id, name)',
        });
 
        const found = searchRes.data.files?.[0];
        if (!found) {
          return { content: [{ type: 'text', text: `"${docName}" নামে কোনো Doc পাওয়া যায়নি।` }] };
        }
        docId = found.id;
      }
 
      if (!docId) {
        return { content: [{ type: 'text', text: 'docId অথবা docName দাও।' }] };
      }
 
      // Doc-এর content export করো (plain text হিসেবে)
      const exportRes = await drive.files.export(
        { fileId: docId, mimeType: 'text/plain' },
        { responseType: 'text' }
      );
 
      const content = exportRes.data?.toString() || '';
 
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              docId,
              content: content.slice(0, 5000), // প্রথম 5000 character
              truncated: content.length > 5000,
            }),
          },
        ],
      };
    } catch (err) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }] };
    }
  },
);
 
// Tool 5: Doc-এ keyword দিয়ে search করো
server.registerTool(
  'searchGoogleDocs',
  {
    description: 'Google Drive-এ keyword দিয়ে Docs search করো',
    inputSchema: z.object({
      keyword: z.string().describe('যা খুঁজতে চাও'),
    }),
  },
  async ({ keyword }) => {
    try {
      const auth = await getAuthenticatedClient();
      const drive = google.drive({ version: 'v3', auth });
 
      const res = await drive.files.list({
        q: `fullText contains '${keyword}' and mimeType='application/vnd.google-apps.document' and trashed=false`,
        pageSize: 10,
        fields: 'files(id, name, modifiedTime, webViewLink)',
      });
 
      const files = res.data.files || [];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              keyword,
              found: files.length,
              docs: files.map((f) => ({ id: f.id, name: f.name, link: f.webViewLink })),
            }),
          },
        ],
      };
    } catch (err) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }] };
    }
  },
);

server.registerTool(
  'createGoogleDoc',
  {
    description: 'নতুন একটা Google Doc তৈরি করো এবং content লিখো ',
    inputSchema: z.object({
      title: z.string().describe('Doc-এর নাম'),
      content: z.string().describe('Doc-এ যা লিখবে'),
    }),
  },
  async ({ title, content }) => {
    try {
      const auth = await getAuthenticatedClient();
      const docs = google.docs({ version: 'v1', auth });
      const drive = google.drive({ version: 'v3', auth });

      // নতুন doc তৈরি করো
      const doc = await docs.documents.create({
        requestBody: { title },
      });

      const docId = doc.data.documentId;

      // content লিখো
      await docs.documents.batchUpdate({
        documentId: docId,
        requestBody: {
          requests: [{
            insertText: {
              location: { index: 1 },
              text: content,
            },
          }],
        },
      });

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            docId,
            title,
            link: `https://docs.google.com/document/d/${docId}`,
          }),
        }],
      };
    } catch (err) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }] };
    }
  },
);




async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
    console.log("connecting");

}

main();